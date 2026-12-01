import { getNitroServerConfig } from '../utils/runtime'
import { getMysqlPool, mysqlQueryOptions } from '../utils/mysql'
import { skipHeavySchedulerInDev } from '../utils/nitro-jobs/dev-guard'
import { errorMessage } from '../utils/response'
import { syncItAssetUsbControlStatusOnly } from '../utils/it-asset-lvdun-sync'

type SchedulerState = {
  running: boolean
  nextTimer?: ReturnType<typeof setTimeout>
}

type SchedulerGlobal = typeof globalThis & {
  __ctkItAssetUsbSyncScheduler?: SchedulerState
}

const DEFAULT_SYNC_HOUR_SHANGHAI = 6
const DEFAULT_SYNC_MINUTE_SHANGHAI = 30
const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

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

async function isDailyUsbSyncDisabledByConfig(): Promise<boolean> {
  try {
    const [rows] = await getMysqlPool().query<any[]>(
      mysqlQueryOptions('SELECT config_value FROM sys_config WHERE config_key = ? LIMIT 1'),
      ['nitro.job.itAssetUsbSync'],
    )
    if (!rows.length) return false
    const val = String(rows[0]?.config_value ?? '').trim().toLowerCase()
    return ['0', 'false', 'off'].includes(val)
  } catch {
    return false
  }
}

export default defineNitroPlugin((nitroApp) => {
  if (skipHeavySchedulerInDev('ItAssetUsbSync')) return

  const envFlag = String(process.env.NUXT_IT_ASSET_USB_AUTO_SYNC_ENABLED ?? '1').trim().toLowerCase()
  if (['0', 'false', 'off'].includes(envFlag)) {
    console.info('[ItAssetUsbSync] disabled by NUXT_IT_ASSET_USB_AUTO_SYNC_ENABLED')
    return
  }

  const config = getNitroServerConfig()
  if (!config.lvdunSshHost) {
    console.info('[ItAssetUsbSync] skipped because NUXT_LVDUN_SSH_HOST is not configured')
    return
  }

  const globalState = globalThis as SchedulerGlobal
  if (globalState.__ctkItAssetUsbSyncScheduler) return

  const state: SchedulerState = { running: false }
  globalState.__ctkItAssetUsbSyncScheduler = state

  const targetHour = parseClampedInt(process.env.NUXT_IT_ASSET_USB_SYNC_HOUR, DEFAULT_SYNC_HOUR_SHANGHAI, 0, 23)
  const targetMinute = parseClampedInt(process.env.NUXT_IT_ASSET_USB_SYNC_MINUTE, DEFAULT_SYNC_MINUTE_SHANGHAI, 0, 59)

  const runOnce = async () => {
    if (state.running) return
    if (await isDailyUsbSyncDisabledByConfig()) {
      console.info('[ItAssetUsbSync] skipped by sys_config nitro.job.itAssetUsbSync=0')
      return
    }
    state.running = true
    try {
      const summary = await syncItAssetUsbControlStatusOnly({ dryRun: false })
      if (summary.skippedByLock) {
        console.info('[ItAssetUsbSync] skipped because another instance holds the lock')
      } else {
        console.info(
          `[ItAssetUsbSync] completed: total=${summary.total}, updated=${summary.updated}, usb(whitelist=${summary.counts.whitelist},allowed=${summary.counts.allowed},unmanaged=${summary.counts.unmanaged}), print(restricted=${summary.printCounts.restricted},allowed=${summary.printCounts.allowed},unmanaged=${summary.printCounts.unmanaged})`,
        )
      }
    } catch (error) {
      console.error('[ItAssetUsbSync] failed:', errorMessage(error, 'IT资产绿盾USB状态自动同步失败'))
    } finally {
      state.running = false
    }
  }

  const scheduleNext = () => {
    const delayMs = msUntilNextShanghaiTime(targetHour, targetMinute)
    state.nextTimer = setTimeout(() => {
      void runOnce().finally(() => {
        if (globalState.__ctkItAssetUsbSyncScheduler === state) {
          scheduleNext()
        }
      })
    }, delayMs)
  }

  scheduleNext()

  nitroApp.hooks.hook('close', () => {
    if (state.nextTimer) clearTimeout(state.nextTimer)
    if (globalState.__ctkItAssetUsbSyncScheduler === state) delete globalState.__ctkItAssetUsbSyncScheduler
  })
})
