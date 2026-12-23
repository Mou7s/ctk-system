import { getMysqlPool } from '../utils/mysql'
import { skipHeavySchedulerInDev } from '../utils/nitro-jobs/dev-guard'
import { errorMessage } from '../utils/response'
import {
  getShanghaiRecentArchiveRange,
  syncWecomAttendanceArchive,
} from '../utils/wecom-attendance-archive'

type SchedulerState = {
  running: boolean
  nextTimer?: ReturnType<typeof setTimeout>
  intervalTimer?: ReturnType<typeof setInterval>
}

type SchedulerGlobal = typeof globalThis & {
  __ctkWecomAttendanceArchiveScheduler?: SchedulerState
}

const DEFAULT_ARCHIVE_HOUR_SHANGHAI = 10
const DEFAULT_ARCHIVE_MINUTE_SHANGHAI = 0
const DEFAULT_LOOKBACK_DAYS = 5
const MAX_RETRY_ATTEMPTS = 3
const RETRY_DELAYS_MS = [5_000, 15_000]
const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const MIN_INTERVAL_MS = 10 * 60 * 1000

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function parseClampedInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number(raw)
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return fallback
  return parsed
}

function msUntilNextShanghaiTime(hour: number, minute: number, nowMs = Date.now()): number {
  const shanghaiNow = new Date(nowMs + SHANGHAI_OFFSET_MS)
  const targetUtcMs =
    Date.UTC(
      shanghaiNow.getUTCFullYear(),
      shanghaiNow.getUTCMonth(),
      shanghaiNow.getUTCDate(),
      hour,
      minute,
      0,
      0,
    ) - SHANGHAI_OFFSET_MS
  const nextRunMs = targetUtcMs > nowMs + 1000 ? targetUtcMs : targetUtcMs + DAY_MS
  return Math.max(1000, nextRunMs - nowMs)
}

export default defineNitroPlugin((nitroApp) => {
  if (skipHeavySchedulerInDev('WecomAttendanceArchive')) return

  // 默认关闭，显式配置 NUXT_WECOM_ATTENDANCE_ARCHIVE_ENABLED=1 才启用每日归档
  const envFlag = String(process.env.NUXT_WECOM_ATTENDANCE_ARCHIVE_ENABLED ?? '0').trim().toLowerCase()
  if (!['1', 'true', 'on'].includes(envFlag)) {
    console.info('[WecomAttendanceArchive] disabled (set NUXT_WECOM_ATTENDANCE_ARCHIVE_ENABLED=1 to enable)')
    return
  }

  const globalState = globalThis as SchedulerGlobal
  if (globalState.__ctkWecomAttendanceArchiveScheduler) return

  const state: SchedulerState = { running: false }
  globalState.__ctkWecomAttendanceArchiveScheduler = state

  const lookbackDays = parseClampedInt(
    process.env.NUXT_WECOM_ATTENDANCE_ARCHIVE_LOOKBACK_DAYS,
    DEFAULT_LOOKBACK_DAYS,
    1,
    30,
  )

  const runOnce = async () => {
    if (state.running) return
    state.running = true
    try {
      const range = getShanghaiRecentArchiveRange(lookbackDays)
      for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
        try {
          const summary = await syncWecomAttendanceArchive(getMysqlPool(), range)
          console.info(
            `[WecomAttendanceArchive] completed (attempt ${attempt}/${MAX_RETRY_ATTEMPTS}): range=${summary.startDate}~${summary.endDate}, users=${summary.targetUserCount}, daily=${summary.dailySyncedCount}, punches=${summary.punchSyncedCount}`,
          )
          return
        } catch (error) {
          const msg = errorMessage(error, '企微考勤每日归档失败')
          console.error(
            `[WecomAttendanceArchive] attempt ${attempt}/${MAX_RETRY_ATTEMPTS} failed (range=${range.startDate}~${range.endDate}):`,
            msg,
          )
          if (attempt < MAX_RETRY_ATTEMPTS) {
            const delay = RETRY_DELAYS_MS[attempt - 1] ?? 15_000
            await sleep(delay)
          }
        }
      }
    } finally {
      state.running = false
    }
  }

  const customIntervalMs = Number(process.env.NUXT_WECOM_ATTENDANCE_ARCHIVE_INTERVAL_MS || 0)
  if (Number.isFinite(customIntervalMs) && customIntervalMs >= MIN_INTERVAL_MS) {
    const initialDelayMs = parseClampedInt(
      process.env.NUXT_WECOM_ATTENDANCE_ARCHIVE_INITIAL_DELAY_MS,
      60_000,
      1_000,
      3_600_000,
    )
    state.nextTimer = setTimeout(() => {
      void runOnce()
      state.intervalTimer = setInterval(() => { void runOnce() }, customIntervalMs)
    }, initialDelayMs)
  } else {
    const targetHour = parseClampedInt(
      process.env.NUXT_WECOM_ATTENDANCE_ARCHIVE_HOUR,
      DEFAULT_ARCHIVE_HOUR_SHANGHAI,
      0,
      23,
    )
    const targetMinute = parseClampedInt(
      process.env.NUXT_WECOM_ATTENDANCE_ARCHIVE_MINUTE,
      DEFAULT_ARCHIVE_MINUTE_SHANGHAI,
      0,
      59,
    )

    const scheduleNext = () => {
      const delayMs = msUntilNextShanghaiTime(targetHour, targetMinute)
      const hh = String(targetHour).padStart(2, '0')
      const mm = String(targetMinute).padStart(2, '0')
      const nextAt = new Date(Date.now() + delayMs + SHANGHAI_OFFSET_MS)
        .toISOString()
        .replace('T', ' ')
        .slice(0, 19)
      console.info(
        `[WecomAttendanceArchive] scheduled daily at ${hh}:${mm} Asia/Shanghai (lookback=${lookbackDays}d, next=${nextAt} +08:00)`,
      )
      state.nextTimer = setTimeout(() => {
        void runOnce().finally(() => {
          if (globalState.__ctkWecomAttendanceArchiveScheduler === state) {
            scheduleNext()
          }
        })
      }, delayMs)
    }

    scheduleNext()
  }

  nitroApp.hooks.hook('close', () => {
    if (state.nextTimer) clearTimeout(state.nextTimer)
    if (state.intervalTimer) clearInterval(state.intervalTimer)
    if (globalState.__ctkWecomAttendanceArchiveScheduler === state) {
      delete globalState.__ctkWecomAttendanceArchiveScheduler
    }
  })
})
