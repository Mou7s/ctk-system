import type { Pool, RowDataPacket } from 'mysql2/promise'
import { getMysqlPool, mysqlQueryOptions } from './mysql'
import { loadWecomContactConfig } from './wecom-contacts'

export type AttendanceScope = 'all' | 'workshop' | 'office' | 'guard'

export const FINANCE_GROUP_OPTIONS = [
  '时薪',
  '计件',
  '月薪',
  '月薪加班',
  '月薪11小时',
  '月薪9.5小时',
  '保安',
] as const

export type FinanceGroupOption = (typeof FINANCE_GROUP_OPTIONS)[number]
export type CalendarWorkPolicy = 'five_day' | 'six_day' | 'seven_day'
export type CalendarDayKind = 'workday' | 'weekend' | 'holiday'

export type WecomAttendanceQuery = {
  startDate: string // YYYY-MM-DD
  endDate: string // YYYY-MM-DD
  scope?: AttendanceScope
  financeGroup?: string
  keyword?: string
  swapWeekend?: boolean
}

export type WecomAttendanceProfileRecord = {
  userid: string
  employeeCode: string
  employeeName: string
  financeGroup: string
  isExempt: boolean
  remark: string
}

export type EmployeeAttendanceSummary = {
  userid: string
  employeeCode: string
  name: string
  dept: string
  groupid: number
  groupName: string
  financeGroup: string
  rawFinanceGroup: string
  isExempt: boolean
  profileRemark: string
  rawProfileRemark: string
  calcMode: '车间工时' | '企微规则'
  shouldAttendDays: number
  regularDays: number
  weekendOvertimeDays: number
  totalAttendDays: number
  attDays: number
  dayShiftDays: number
  nightShiftDays: number
  midShiftDays: number
  regularHours: number
  weekdayOvertimeHours: number
  weekendOvertimeHours: number
  holidayOvertimeHours: number
  overtimeHours: number
  rawStayHours: number
  nightAllowanceCount: number
  nightAllowanceMissCount: number
  lateCount: number
  lateMinutes: number
  late1to10Count: number
  lateOver10Count: number
  earlyCount: number
  earlyMinutes: number
  early1to10Count: number
  earlyOver10Count: number
  personalLeaveHours: number
  sickLeaveHours: number
  unpaidLeaveSummary: string
  unpaidLeaveHours: number
  paidLeaveSummary: string
  paidLeaveHours: number
  leaveSummary: string
  leaveHours: number
  absentDays: number
  bukaCount: number
  anomalyDays: number
}

export type DailyPunchDetail = {
  time: string
  schTime: string
  checkinType: string
  status: 'normal' | 'missing' | 'late' | 'early' | 'anomaly'
  label: string
  note: string
}

export type DailyAttendanceRow = {
  userid: string
  employeeCode: string
  name: string
  dept: string
  groupid: number
  groupName: string
  financeGroup: string
  calcMode: '车间工时' | '企微规则'
  date: string
  shiftType: string
  punchCount: number
  punchesText: string
  missingSlotsText: string
  allPunches: DailyPunchDetail[]
  rawHours: number
  regularHours: number
  weekdayOvertimeHours: number
  weekendOvertimeHours: number
  holidayOvertimeHours: number
  overtimeHours: number
  lateMinutes: number
  earlyMinutes: number
  absentDays: number
  nightAllowance: number
  nightAllowanceNote: string
  leaveText: string
  status: string
}

export type WecomAttendanceReport = {
  meta: {
    startDate: string
    endDate: string
    scope: AttendanceScope
    generatedAt: string
    totalEmployees: number
  }
  summary: {
    employeeCount: number
    workshopCount: number
    officeCount: number
    totalRegularHours: number
    totalWeekdayOvertimeHours: number
    totalWeekendOvertimeHours: number
    totalHolidayOvertimeHours: number
    totalOvertimeHours: number
    totalNightAllowanceCount: number
    totalNightAllowanceMissCount: number
    totalLeaveCount: number
    totalBukaCount: number
    totalAbsentDays: number
    totalAnomalyDays: number
  }
  employees: EmployeeAttendanceSummary[]
  dailyDetails: DailyAttendanceRow[]
  anomalies: DailyAttendanceRow[]
}

const WORKSHOP_GROUP_IDS = new Set([32, 33])
const GUARD_GROUP_IDS = new Set([31])
const OFFICE_SIX_DAY_GROUP_IDS = new Set([22, 23, 24, 28, 29])
const FOREIGN_TRADE_HALF_SAT_GROUP_ID = 23 // 外贸不加班（周六半天制）
const FOREIGN_TRADE_FREE_GROUP_ID = 25 // 外贸自由上下班（09:30-12:00 / 13:30-18:30，午休 1.5h）
const KITCHEN_GROUP_ID = 26 // 厨房不加班（七天制）：08:00-18:00，每日标准工时 10h
const CANTEEN_SUPPER_GROUP_ID = 27 // 食堂夜宵不加班（七天制）：08:00-18:00 + 22:00-23:30，每日标准工时 11.5h
const LEGACY_SIX_PUNCH_EXEMPT_GROUP_IDS = new Set([22, 23, 28, 29]) // 11-17 切新组前受旧 6 卡(18:00/20:00)误伤的组
const MONTHLY_OT_CAP2_GROUP_ID = 28 // 月薪加班（六天制·上限2h）
const GENERAL_OFFICE_2PUNCH_GROUP_ID = 29 // 总经办不加班（早晚2卡·六天制）
const WORKSHOP_BACKBONE_GROUP_ID = 30 // 车间骨干（08:00-20:00，12h/天）
const DEFAULT_FALLBACK_GROUP_ID = 18
const REQUEST_TIMEOUT_MS = 25_000
const BATCH_USERS = 100
const TZ_OFFSET_MS = 8 * 3600 * 1000 // Asia/Shanghai UTC+8

// 2026–2027 年国家法定 3 倍薪资节假日（含除夕共 13 天/年）
export const STATUTORY_HOLIDAYS = new Set<string>([
  // 2026
  '2026-01-01',
  '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19',
  '2026-04-05',
  '2026-05-01', '2026-05-02',
  '2026-06-19',
  '2026-09-25',
  '2026-10-01', '2026-10-02', '2026-10-03',
  // 2027
  '2027-01-01',
  '2027-02-05', '2027-02-06', '2027-02-07', '2027-02-08',
  '2027-04-05',
  '2027-05-01', '2027-05-02',
  '2027-06-09',
  '2027-09-15',
  '2027-10-01', '2027-10-02', '2027-10-03',
])

// 2026–2027 年国务院调休补班周末
export const MAKEUP_WORKDAYS = new Set<string>([
  '2026-01-04',
  '2026-02-14', '2026-02-28',
  '2026-05-09',
  '2026-09-20', '2026-10-10',
  '2027-01-31', '2027-02-14',
  '2027-05-08',
  '2027-09-26', '2027-10-09',
])

export function defaultFinanceGroupForWecomGroup(groupid: number): FinanceGroupOption {
  if (groupid === 33) return '时薪'
  if (groupid === 32) return '月薪11小时'
  if (groupid === 31) return '保安'
  if (groupid === 28) return '月薪加班'
  return '月薪'
}

export function resolveDayDivisor(financeGroup: string, groupid: number): number {
  if (financeGroup === '保安' || GUARD_GROUP_IDS.has(groupid) || groupid === WORKSHOP_BACKBONE_GROUP_ID) return 12
  if (groupid === KITCHEN_GROUP_ID) return 10
  if (groupid === CANTEEN_SUPPER_GROUP_ID) return 11.5
  if (financeGroup === '月薪11小时') return 11
  // 月薪9.5小时（如 gid=28）：企微规则与车间口径下正班工时均按 8h 封顶、超出部分计平时加班，除数统一对齐 8h
  if (financeGroup === '月薪9.5小时') return 8
  return 8
}

export function classifyCalendarDay(ymd: string, policy: CalendarWorkPolicy): CalendarDayKind {
  if (STATUTORY_HOLIDAYS.has(ymd)) return 'holiday'
  if (policy === 'seven_day') return 'workday'
  if (MAKEUP_WORKDAYS.has(ymd)) return 'workday'
  const [y, m, d] = ymd.split('-').map(Number)
  const dow = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay()
  if (policy === 'five_day') {
    return dow === 0 || dow === 6 ? 'weekend' : 'workday'
  }
  return dow === 0 ? 'weekend' : 'workday'
}

export function countExpectedWorkdays(startDate: string, endDate: string, policy: CalendarWorkPolicy): number {
  let cur = parseYmdToUtc8Start(startDate)
  const endTs = parseYmdToUtc8Start(endDate)
  let cnt = 0
  while (cur <= endTs) {
    const ymd = unixToUtc8Parts(cur).date
    if (classifyCalendarDay(ymd, policy) === 'workday') cnt += 1
    cur += 86400
  }
  return cnt
}

async function fetchJson(url: string, init: RequestInit): Promise<any> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const res = await fetch(url, { ...init, signal: controller.signal })
    const body = await res.json().catch(() => null)
    if (!res.ok) throw new Error(`企业微信接口 HTTP ${res.status}`)
    return body
  } finally {
    clearTimeout(timer)
  }
}

async function getWecomAppToken(pool: Pool): Promise<string> {
  const cfg = await loadWecomContactConfig(pool)
  const q = new URLSearchParams({ corpid: cfg.corpId, corpsecret: cfg.corpSecret })
  const body = await fetchJson(`https://qyapi.weixin.qq.com/cgi-bin/gettoken?${q.toString()}`, { method: 'GET' })
  if (Number(body?.errcode || 0) !== 0 || !body?.access_token) {
    throw new Error(`企业微信获取令牌失败（errcode=${body?.errcode}，errmsg=${body?.errmsg}）`)
  }
  return String(body.access_token)
}

async function getWecom(token: string, path: string, query: Record<string, string> = {}): Promise<any> {
  const q = new URLSearchParams({ access_token: token, ...query })
  const body = await fetchJson(`https://qyapi.weixin.qq.com/cgi-bin/${path}?${q.toString()}`, { method: 'GET' })
  if (Number(body?.errcode || 0) !== 0) {
    throw new Error(`企业微信 ${path} 失败（errcode=${body?.errcode}，errmsg=${body?.errmsg}）`)
  }
  return body
}

async function postWecom(token: string, path: string, payload: Record<string, unknown>): Promise<any> {
  const body = await fetchJson(
    `https://qyapi.weixin.qq.com/cgi-bin/${path}?access_token=${encodeURIComponent(token)}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    },
  )
  if (Number(body?.errcode || 0) !== 0) {
    throw new Error(`企业微信 ${path} 失败（errcode=${body?.errcode}，errmsg=${body?.errmsg}）`)
  }
  return body
}

async function loadAttendanceProfiles(pool: Pool): Promise<Map<string, WecomAttendanceProfileRecord>> {
  const map = new Map<string, WecomAttendanceProfileRecord>()
  const assignRows = (rows: RowDataPacket[]) => {
    for (const row of rows) {
      const userid = String(row.userid || '').trim()
      if (!userid) continue
      map.set(userid, {
        userid,
        employeeCode: String(row.employee_code || '').trim(),
        employeeName: String(row.employee_name || '').trim(),
        financeGroup: String(row.finance_group || '').trim(),
        isExempt: Boolean(Number(row.is_exempt || 0)),
        remark: String(row.remark || '').trim(),
      })
    }
  }
  try {
    const [rows] = await pool.query<RowDataPacket[]>(mysqlQueryOptions(`
      SELECT userid, employee_code, employee_name, finance_group, is_exempt, remark
      FROM tk_wecom_attendance_profile
    `))
    assignRows(rows)
  } catch (error: any) {
    if (error?.code === 'ER_BAD_FIELD_ERROR') {
      // 兼容尚未执行 is_exempt 字段迁移的环境
      const [rows] = await pool.query<RowDataPacket[]>(mysqlQueryOptions(`
        SELECT userid, employee_code, employee_name, finance_group, remark
        FROM tk_wecom_attendance_profile
      `))
      assignRows(rows)
    } else if (error?.code !== 'ER_NO_SUCH_TABLE') {
      // 测试环境或尚未执行建表迁移时降级按企业微信规则组兜底
      throw error
    }
  }
  return map
}

export async function upsertWecomAttendanceProfile(
  pool: Pool,
  input: {
    userid: string
    employeeCode?: string
    employeeName?: string
    financeGroup?: string
    isExempt?: boolean
    remark?: string | null
    updatedBy?: string | null
  },
): Promise<void> {
  const userid = String(input.userid || '').trim()
  if (!userid) throw new Error('userid 不能为空')
  const hasEmployeeCode = input.employeeCode !== undefined
  const hasEmployeeName = input.employeeName !== undefined
  const hasFinanceGroup = input.financeGroup !== undefined
  const hasIsExempt = input.isExempt !== undefined
  const hasRemark = input.remark !== undefined

  const employeeCode = hasEmployeeCode ? String(input.employeeCode || '').trim().slice(0, 32) : ''
  const employeeName = hasEmployeeName ? String(input.employeeName || '').trim().slice(0, 64) : ''
  const financeGroup = hasFinanceGroup ? String(input.financeGroup || '').trim() : ''
  if (financeGroup && !(FINANCE_GROUP_OPTIONS as readonly string[]).includes(financeGroup)) {
    throw new Error(`不支持的财务分组：${financeGroup}`)
  }
  const isExempt = input.isExempt ? 1 : 0
  const remark = !hasRemark || input.remark === null ? null : String(input.remark).trim().slice(0, 255)
  const updatedBy = input.updatedBy ? String(input.updatedBy).trim().slice(0, 64) : null

  const updateClauses: string[] = []
  if (hasEmployeeCode) updateClauses.push('employee_code = VALUES(employee_code)')
  if (hasEmployeeName) updateClauses.push("employee_name = COALESCE(NULLIF(VALUES(employee_name), ''), employee_name)")
  if (hasFinanceGroup) updateClauses.push('finance_group = VALUES(finance_group)')
  if (hasIsExempt) updateClauses.push('is_exempt = VALUES(is_exempt)')
  if (hasRemark) updateClauses.push('remark = VALUES(remark)')
  updateClauses.push('updated_by = VALUES(updated_by)')

  try {
    await pool.query(
      mysqlQueryOptions(`
        INSERT INTO tk_wecom_attendance_profile
          (userid, employee_code, employee_name, finance_group, is_exempt, remark, updated_by)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          ${updateClauses.join(',\n          ')}
      `),
      [userid, employeeCode, employeeName, financeGroup, isExempt, remark, updatedBy],
    )
  } catch (error: any) {
    if (error?.code === 'ER_BAD_FIELD_ERROR' && !input.isExempt) {
      const legacyUpdateClauses = updateClauses.filter((c) => !c.startsWith('is_exempt'))
      await pool.query(
        mysqlQueryOptions(`
          INSERT INTO tk_wecom_attendance_profile
            (userid, employee_code, employee_name, finance_group, remark, updated_by)
          VALUES (?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            ${legacyUpdateClauses.join(',\n            ')}
        `),
        [userid, employeeCode, employeeName, financeGroup, remark, updatedBy],
      )
      return
    }
    throw error
  }
}

function parseYmdToUtc8Start(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number)
  return Math.floor((Date.UTC(y!, m! - 1, d!, 0, 0, 0) - TZ_OFFSET_MS) / 1000)
}

function parseYmdToUtc8End(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number)
  return Math.floor((Date.UTC(y!, m! - 1, d!, 23, 59, 59) - TZ_OFFSET_MS) / 1000)
}

function unixToUtc8Parts(unixSec: number): {
  date: string
  hour: number
  minute: number
  second: number
  hms: string
  ms: number
} {
  const d = new Date(unixSec * 1000 + TZ_OFFSET_MS)
  const y = d.getUTCFullYear()
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  const hour = d.getUTCHours()
  const minute = d.getUTCMinutes()
  const second = d.getUTCSeconds()
  const hms = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`
  return { date: `${y}-${mo}-${day}`, hour, minute, second, hms, ms: unixSec * 1000 }
}

export function getDefaultAttendanceRange(nowMs = Date.now()): { startDate: string; endDate: string } {
  const todaySec = Math.floor(nowMs / 1000)
  const todayParts = unixToUtc8Parts(todaySec)
  const [y, m, d] = todayParts.date.split('-')
  const startDate = `${y}-${m}-01`
  const endDate = d === '01' ? todayParts.date : unixToUtc8Parts(todaySec - 86400).date
  return { startDate, endDate }
}

function splitDateChunks(startDate: string, endDate: string, maxDays = 30): Array<{ start: string; end: string }> {
  const chunks: Array<{ start: string; end: string }> = []
  let cur = parseYmdToUtc8Start(startDate)
  const endTs = parseYmdToUtc8Start(endDate)
  while (cur <= endTs) {
    const chunkEnd = Math.min(cur + (maxDays - 1) * 86400, endTs)
    chunks.push({
      start: unixToUtc8Parts(cur).date,
      end: unixToUtc8Parts(chunkEnd).date,
    })
    cur = chunkEnd + 86400
  }
  return chunks
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function floorHalfHour(hours: number): number {
  return Math.floor(hours / 0.5) * 0.5
}

export function dedupePunches(timestamps: number[], minGapSec = 180): number[] {
  const sorted = [...timestamps].sort((a, b) => a - b)
  const out: number[] = []
  for (const ts of sorted) {
    if (!out.length || ts - out[out.length - 1]! > minGapSec) {
      out.push(ts)
    }
  }
  return out
}

export function clusterWorkshopShifts(timestamps: number[], startDate: string): number[][] {
  const shifts: number[][] = []
  let cur: number[] = []
  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i]!
    const parts = unixToUtc8Parts(ts)
    if (!cur.length) {
      // 过滤查询首日凌晨 00:00~09:59 确属前一天夜班的下班卡（不误伤首日正常白班上班卡）：
      // 1) 00:00~05:29 必为前夜跨夜下班卡；
      // 2) 05:30~09:59 仅当后续紧跟当晚夜班首卡（>=18:00，间隔>=9.5h）且具备夜宵卡或非白班节奏时才判定为前夜下班卡
      if (parts.date === startDate && parts.hour < 10) {
        const hm = parts.hour * 60 + parts.minute
        if (hm < 5 * 60 + 30) continue
        const nextTs = timestamps[i + 1]
        if (nextTs !== undefined) {
          const nextParts = unixToUtc8Parts(nextTs)
          const nextGapH = (nextTs - ts) / 3600
          if (nextParts.date === startDate && nextParts.hour >= 18 && nextGapH >= 9.5) {
            const next2Ts = timestamps[i + 2]
            if (next2Ts !== undefined) {
              const next2Parts = unixToUtc8Parts(next2Ts)
              const next2GapH = (next2Ts - nextTs) / 3600
              const next3Ts = timestamps[i + 3]
              const hasSupperPattern =
                (next2Parts.hour >= 22 || next2Parts.hour < 2)
                && next2GapH <= 6.5
                && (
                  next3Ts === undefined
                  || (unixToUtc8Parts(next3Ts).hour < 10 && (next3Ts - nextTs) / 3600 <= 14.5)
                )
              const next3Parts = next3Ts !== undefined ? unixToUtc8Parts(next3Ts) : null
              const isFollowedByNextDayShift = Boolean(
                next3Parts
                && next3Parts.date === next2Parts.date
                && next3Parts.hour >= 11
                && next3Parts.hour <= 21
                && (next3Ts! - next2Ts) / 3600 >= 4,
              )
              const isNightPairWithoutDayShift =
                (nextParts.hour > 18 || (nextParts.hour === 18 && nextParts.minute >= 30))
                && next2Parts.hour < 10
                && next2GapH <= 14.5
                && !isFollowedByNextDayShift
              if (hasSupperPattern || isNightPairWithoutDayShift) continue
            }
          }
        }
      }
      cur = [ts]
      continue
    }
    const firstParts = unixToUtc8Parts(cur[0]!)
    const isDayShift = firstParts.hour < 12
    const isNightShift = firstParts.hour >= 17
    const gapH = (ts - cur[cur.length - 1]!) / 3600
    const spanH = (ts - cur[0]!) / 3600

    // Bug 1: 白班连续加班超 15.5h（如 06:55~22:42、07:21~23:53 或 ~次日 03:36），不把下班卡错切成夜班首卡
    const isDayOvertimeExit =
      isDayShift && (
        (gapH <= 7.0 && spanH <= 21.0)
        || (parts.hour < 5 && gapH <= 10.0 && spanH <= 21.5)
      )
    // Bug 2: 夜班夜宵卡（如 23:27）到次日早下班（08:32）间隔略超 9h，夜班放宽至 10.5h
    const maxMultiGapH = isNightShift ? 10.5 : 9.0

    // Bug 3: 连续夜班时，早间孤立下班卡（如 08:08）后紧跟当晚夜班首卡（>=18:00，gapH >= 9.5h）
    // 且后续存在夜宵卡（22:00~01:59）或前一班已是夜班且次日早上有对应下班卡，应拆出早卡，避免误拼成白班并级联错位
    let isOrphanedMorningBeforeNightShift = false
    if (cur.length === 1 && firstParts.hour < 10 && parts.hour >= 18 && gapH >= 9.5) {
      const nextTs = timestamps[i + 1]
      if (nextTs !== undefined) {
        const nextParts = unixToUtc8Parts(nextTs)
        const nextGapH = (nextTs - ts) / 3600
        const nextNextTs = timestamps[i + 2]
        const hasSupperPattern =
          (nextParts.hour >= 22 || nextParts.hour < 2)
          && nextGapH <= 6.5
          && (
            nextNextTs === undefined
            || (unixToUtc8Parts(nextNextTs).hour < 10 && (nextNextTs - ts) / 3600 <= 14.5)
          )
        const prevShiftWasNight =
          shifts.length > 0 && unixToUtc8Parts(shifts[shifts.length - 1]![0]!).hour >= 17
        const hasPrevNightPair =
          prevShiftWasNight && nextParts.hour < 10 && nextGapH <= 14.5
        isOrphanedMorningBeforeNightShift = hasSupperPattern || hasPrevNightPair
      }
    }

    if (spanH > 15.5 && !isDayOvertimeExit) {
      shifts.push(cur)
      cur = [ts]
    } else if (cur.length >= 2 && gapH > maxMultiGapH && !isDayOvertimeExit) {
      shifts.push(cur)
      cur = [ts]
    } else if (isOrphanedMorningBeforeNightShift) {
      shifts.push(cur)
      cur = [ts]
    } else if (cur.length === 1 && gapH > 14.5) {
      shifts.push(cur)
      cur = [ts]
    } else {
      cur.push(ts)
    }
  }
  if (cur.length) shifts.push(cur)
  return shifts
}

/**
 * 保安自由上下班（groupid=31）班次切分：
 * - 白班约 07:30~19:30（12h），夜班约 19:30~次日 07:30（12h）
 * - 转班（白转夜）：上午 07:30~13:30（6h） + 休息约 6h + 当晚 19:30~次日 07:30（12h）
 *   因此使用 gapH > 4.5h 切分新班次，确保白转夜自动拆成 0.5 天 + 1.0 天 = 1.5 天。
 * - 首日凌晨（00:00~09:00）首卡归属：若后续紧跟当天 18:30~21:30 打卡且次日凌晨仍有卡（夜班节奏），
 *   则首日凌晨卡属于上月最后一天夜班的下班卡，予以过滤；否则保留为首日白班上班卡。
 */
export function clusterGuardShifts(timestamps: number[], startDate: string): number[][] {
  const pts = dedupePunches(timestamps, 180)
  if (!pts.length) return []

  let startIdx = 0
  const p0Parts = unixToUtc8Parts(pts[0]!)
  const p0Min = p0Parts.hour * 60 + p0Parts.minute
  if (p0Parts.date === startDate && p0Parts.hour < 9) {
    if (pts.length === 1) {
      startIdx = 1
    } else {
      const p1 = pts[1]!
      const p1Parts = unixToUtc8Parts(p1)
      const gap01H = (p1 - pts[0]!) / 3600
      const p2 = pts[2]
      const gap12H = p2 ? (p2 - p1) / 3600 : Infinity
      const p1Min = p1Parts.hour * 60 + p1Parts.minute
      // 首日 07:28 后或 06:00 前打卡（夜班下班），且紧跟当晚 18:30~19:25 提前接夜班打卡、次日早上有对应下班卡，说明 p0 是上月夜班下班卡
      const isPrevMonthNightExit =
        (p0Min >= 7 * 60 + 28 || p0Min < 6 * 60)
        && p1Parts.date === startDate
        && p1Min >= 18 * 60 + 30
        && p1Min <= 19 * 60 + 25
        && gap01H >= 9
        && gap12H >= 8
        && gap12H <= 14.5
      if (isPrevMonthNightExit) {
        startIdx = 1
      }
    }
  } else if (p0Min >= 19 * 60 + 26 && p0Min <= 21 * 60 && pts.length >= 3) {
    // 任意起始日（如月中切入考勤组首日）：白班下班卡（19:26~21:00）紧跟次日早班上班卡（06:00~07:27）及同日白班下班卡（19:26~21:00）
    // 说明 pts[0] 是孤立的白班下班卡，若不跳过会与次日早卡误配并级联将整月白班翻转为假夜班
    const p1 = pts[1]!
    const p2 = pts[2]!
    const p1Parts = unixToUtc8Parts(p1)
    const p2Parts = unixToUtc8Parts(p2)
    const p1Min = p1Parts.hour * 60 + p1Parts.minute
    const p2Min = p2Parts.hour * 60 + p2Parts.minute
    const gap01H = (p1 - pts[0]!) / 3600
    const gap12H = (p2 - p1) / 3600
    const isOrphanedInitialDayExit =
      p1Min >= 6 * 60
      && p1Min < 7 * 60 + 28
      && p2Parts.date === p1Parts.date
      && p2Min >= 19 * 60 + 26
      && p2Min <= 21 * 60
      && gap01H >= 9
      && gap01H <= 14.5
      && gap12H >= 11
      && gap12H <= 14.5
    if (isOrphanedInitialDayExit) {
      startIdx = 1
    }
  }

  const shifts: number[][] = []
  let cur: number[] = []
  for (let i = startIdx; i < pts.length; i++) {
    const ts = pts[i]!
    if (!cur.length) {
      cur = [ts]
      continue
    }
    const gapH = (ts - cur[cur.length - 1]!) / 3600
    const spanH = (ts - cur[0]!) / 3600
    const c0Parts = unixToUtc8Parts(cur[0]!)
    const tParts = unixToUtc8Parts(ts)
    const isNightShift = c0Parts.hour >= 17
    // 夜班时段（18:00~次日09:00）内的巡更/交接打卡即使单段间隔 >4.5h 也不切碎，合并为同一完整夜班
    const isNightPatrolPunch =
      isNightShift
      && spanH <= 14.5
      && (tParts.hour >= 18 || tParts.hour < 9)
    const maxMultiGapH = isNightPatrolPunch ? 12.5 : 4.5

    const c0Min = c0Parts.hour * 60 + c0Parts.minute
    const tMin = tParts.hour * 60 + tParts.minute
    let isMiddayToNightStart = false
    if (
      c0Min >= 11 * 60 + 30
      && c0Min <= 14 * 60 + 30
      && tParts.date === c0Parts.date
      && tMin >= 18 * 60 + 30
      && tMin <= 20 * 60 + 30
      && (gapH >= 4.5 || spanH >= 4.5)
      && i + 1 < pts.length
    ) {
      const nextTs = pts[i + 1]!
      const nextParts = unixToUtc8Parts(nextTs)
      const nextMin = nextParts.hour * 60 + nextParts.minute
      const nextGapH = (nextTs - ts) / 3600
      let isFollowedByNextDayShift = false
      if (i + 2 < pts.length) {
        const nextNextTs = pts[i + 2]!
        const nextNextParts = unixToUtc8Parts(nextNextTs)
        const nextNextMin = nextNextParts.hour * 60 + nextNextParts.minute
        const nextNextGapH = (nextNextTs - nextTs) / 3600
        isFollowedByNextDayShift =
          nextMin >= 6 * 60
          && nextMin < 7 * 60 + 28
          && nextNextParts.date === nextParts.date
          && nextNextMin >= 19 * 60 + 26
          && nextNextMin <= 21 * 60
          && nextNextGapH >= 11
          && nextNextGapH <= 14.5
      }
      if (nextGapH > 0 && nextGapH <= 14.5 && (nextParts.hour < 9 || nextParts.hour >= 20) && !isFollowedByNextDayShift) {
        isMiddayToNightStart = true
      }
    }

    // 防止月中漏打白班早卡时，孤立晚下班卡（19:26~21:00）与次日早班上班卡（06:00~07:27）误配并级联翻转后续白班
    let isOrphanedMidDayExit = false
    if (cur.length === 1 && gapH >= 9 && gapH <= 14.5 && i + 1 < pts.length) {
      const nextTs = pts[i + 1]!
      const nextParts = unixToUtc8Parts(nextTs)
      const nextMin = nextParts.hour * 60 + nextParts.minute
      const nextGapH = (nextTs - ts) / 3600
      if (
        c0Min >= 19 * 60 + 26
        && c0Min <= 21 * 60
        && tMin >= 6 * 60
        && tMin < 7 * 60 + 28
        && nextParts.date === tParts.date
        && nextMin >= 19 * 60 + 26
        && nextMin <= 21 * 60
        && nextGapH >= 11
        && nextGapH <= 14.5
      ) {
        isOrphanedMidDayExit = true
      }
    }

    if (spanH > 15.5) {
      shifts.push(cur)
      cur = [ts]
    } else if (isMiddayToNightStart) {
      shifts.push(cur)
      cur = [ts]
    } else if (cur.length >= 2 && gapH > maxMultiGapH) {
      shifts.push(cur)
      cur = [ts]
    } else if (isOrphanedMidDayExit) {
      shifts.push(cur)
      cur = [ts]
    } else if (cur.length === 1 && gapH > 14.5) {
      shifts.push(cur)
      cur = [ts]
    } else {
      cur.push(ts)
    }
  }
  if (cur.length) shifts.push(cur)
  return shifts
}

/**
 * 保安单班次工时分析（不计加班，夜班达标发夜补，12h = 1 天，6h 半班/转班 = 0.5 天）：
 * - 仅 1 次打卡：漏卡(仅1次)，0h
 * - 跨度 < 0.5h：时长过短(<0.5h)，0h
 * - 跨度 >= 9.5h：计满 12h（1.0 天）
 * - 跨度 5.5h ~ 6.8h：计 6h（0.5 天，转班半班）
 * - 其余按 0.5h 向下取整
 */
export function analyzeGuardShift(pts: number[]): {
  date: string
  shiftType: '保安白班' | '保安转班' | '保安夜班'
  punchCount: number
  punchesText: string
  allPunches: DailyPunchDetail[]
  rawHours: number
  regularHours: number
  nightAllowance: number
  nightAllowanceNote: string
  status: string
} {
  const firstTs = pts[0]!
  const lastTs = pts[pts.length - 1]!
  const firstParts = unixToUtc8Parts(firstTs)
  const date = firstParts.date
  const shiftType: '保安白班' | '保安转班' | '保安夜班' =
    firstParts.hour < 12 ? '保安白班' : firstParts.hour < 17 ? '保安转班' : '保安夜班'

  const allPunches: DailyPunchDetail[] = pts.map((ts, idx) => {
    const p = unixToUtc8Parts(ts)
    const time = p.date === date ? p.hms : `次${p.hms}`
    const checkinType = idx === 0 ? '上班打卡' : idx === pts.length - 1 ? '下班打卡' : '中途打卡'
    return { time, schTime: '', checkinType, status: 'normal', label: '正常', note: '' }
  })
  const punchesText = allPunches.map((p) => p.time).join(' / ')

  if (pts.length === 1) {
    return {
      date,
      shiftType,
      punchCount: 1,
      punchesText,
      allPunches,
      rawHours: 0,
      regularHours: 0,
      nightAllowance: 0,
      nightAllowanceNote: '',
      status: '漏卡(仅1次)',
    }
  }

  const spanH = (lastTs - firstTs) / 3600
  const rawHours = round2(spanH)
  if (spanH < 0.5) {
    return {
      date,
      shiftType,
      punchCount: pts.length,
      punchesText,
      allPunches,
      rawHours,
      regularHours: 0,
      nightAllowance: 0,
      nightAllowanceNote: '',
      status: '时长过短(<0.5h)',
    }
  }

  let regularHours = 0
  if (spanH >= 9.5) {
    regularHours = 12
  } else if (spanH >= 5.5 && spanH <= 6.8) {
    regularHours = 6
  } else {
    regularHours = floorHalfHour(spanH)
  }

  const isNightQualified = shiftType === '保安夜班' && regularHours >= 8
  const nightAllowance = isNightQualified ? 1 : 0
  const nightAllowanceNote = isNightQualified ? '保安夜班达标' : ''

  return {
    date,
    shiftType,
    punchCount: pts.length,
    punchesText,
    allPunches,
    rawHours,
    regularHours,
    nightAllowance,
    nightAllowanceNote,
    status: '正常',
  }
}

function makeUtc8Ts(ymd: string, hour: number, minute: number, second = 0, addDays = 0): number {
  const [y, m, d] = ymd.split('-').map(Number)
  return Math.floor((Date.UTC(y!, m! - 1, d! + addDays, hour, minute, second) - TZ_OFFSET_MS) / 1000)
}

export type WorkshopShiftAnalysis = {
  date: string
  dayKind: CalendarDayKind
  shiftType: string
  punchCount: number
  punchesText: string
  missingSlotsText: string
  allPunches: DailyPunchDetail[]
  rawHours: number
  regularHours: number
  weekdayOvertimeHours: number
  weekendOvertimeHours: number
  holidayOvertimeHours: number
  overtimeHours: number
  lateMinutes: number
  late1to10Count: number
  lateOver10Count: number
  earlyMinutes: number
  early1to10Count: number
  earlyOver10Count: number
  nightAllowance: number
  nightAllowanceNote: string
  status: string
}

export function analyzeWorkshopShift(
  groupid: number,
  pts: number[],
  options: { financeGroup?: string; hasApprovedLeave?: boolean; nowTs?: number } = {},
): WorkshopShiftAnalysis {
  const financeGroup = String(options.financeGroup || defaultFinanceGroupForWecomGroup(groupid)).trim()
  const isHourlyOrPiece = financeGroup === '时薪' || financeGroup === '计件'
  const isMonthly11h = financeGroup === '月薪11小时'
  const policy: CalendarWorkPolicy = isHourlyOrPiece ? 'five_day' : 'six_day'

  const t0 = pts[0]!
  const p0 = unixToUtc8Parts(t0)
  const workDate = p0.date
  const dayKind = classifyCalendarDay(workDate, policy)
  const hm = p0.hour * 60 + p0.minute

  let shiftType = '白班'
  let nomStartTs = t0

  if (hm >= 5 * 60 + 30 && hm < 10 * 60 + 30) {
    shiftType = '白班'
    if (hm <= 7 * 60 + 15) nomStartTs = makeUtc8Ts(workDate, 7, 0, 0)
    else if (hm < 8 * 60 + 30) nomStartTs = makeUtc8Ts(workDate, 8, 0, 0)
    else if (hm < 9 * 60 + 30) nomStartTs = makeUtc8Ts(workDate, 9, 0, 0)
    else nomStartTs = makeUtc8Ts(workDate, 10, 0, 0)
  } else if (hm >= 10 * 60 + 30 && hm < 17 * 60) {
    shiftType = '中班'
    nomStartTs = hm < 12 * 60 + 30 ? makeUtc8Ts(workDate, 12, 0, 0) : t0
  } else if (hm >= 17 * 60) {
    shiftType = '夜班'
    nomStartTs = makeUtc8Ts(workDate, 20, 0, 0)
  } else {
    shiftType = '异常跨夜'
    nomStartTs = t0
  }

  const allPunches: DailyPunchDetail[] = pts.map((ts) => {
    const pp = unixToUtc8Parts(ts)
    return {
      time: pp.date === workDate ? pp.hms : `次${pp.hms}`,
      schTime: '',
      checkinType: '打卡',
      status: 'normal',
      label: '正常',
      note: '',
    }
  })
  const punchesText = allPunches.map((p) => p.time).join(' / ')
  const missingSlotsText = pts.length < 2 ? '仅1次打卡(缺配对下班/上班卡)' : ''

  let status = '正常'
  let rawHours = 0
  const tLast = pts[pts.length - 1]!
  if (pts.length < 2) {
    status = `漏卡(仅${pts.length}次)`
  } else {
    let effStart = t0
    if (effStart < nomStartTs && nomStartTs - effStart <= 90 * 60) {
      effStart = nomStartTs
    }
    const grossH = Math.max(0, (tLast - effStart) / 3600)
    if (grossH < 0.5) {
      status = '时长过短(<0.5h)'
    } else {
      let mealDeduct = 0
      if (shiftType === '白班') {
        const lunchStart = makeUtc8Ts(workDate, 11, 30, 0)
        const lunchEnd = makeUtc8Ts(workDate, 12, 30, 0)
        const dinnerEnd = makeUtc8Ts(workDate, 18, 0, 0)
        if (effStart <= lunchStart && tLast >= lunchEnd) mealDeduct += 0.5
        if (tLast >= dinnerEnd) mealDeduct += 0.5
      } else if (shiftType === '夜班') {
        const supperEnd = makeUtc8Ts(workDate, 23, 30, 0)
        const nextMid = makeUtc8Ts(workDate, 0, 0, 0, 1)
        if (effStart < supperEnd && tLast >= nextMid) mealDeduct += 0.5
      } else if (shiftType === '中班') {
        const dinnerStart = makeUtc8Ts(workDate, 17, 0, 0)
        const dinnerEnd = makeUtc8Ts(workDate, 18, 0, 0)
        if (effStart <= dinnerStart && tLast >= dinnerEnd) mealDeduct += 0.5
      }
      rawHours = round2(Math.max(0, grossH - mealDeduct))
    }
  }

  // 迟到与早退仅在应出勤工作日计算，周末/法定加班不计迟到早退
  let lateMinutes = 0
  let late1to10Count = 0
  let lateOver10Count = 0
  let earlyMinutes = 0
  let early1to10Count = 0
  let earlyOver10Count = 0

  if (dayKind === 'workday') {
    const lateSec = t0 - nomStartTs
    lateMinutes = lateSec <= 60 ? 0 : Math.ceil(lateSec / 60)
    if (lateMinutes > 0 && lateMinutes <= 10) late1to10Count = 1
    else if (lateMinutes > 10 && lateMinutes <= 59) lateOver10Count = 1

    const nowTs = options.nowTs ?? Math.floor(Date.now() / 1000)
    if (
      status === '正常'
      && !options.hasApprovedLeave
      && (shiftType === '白班' || shiftType === '夜班' || shiftType === '中班')
    ) {
      const nomEndTs = nomStartTs + 8.5 * 3600
      // 当日未到下班时间（班次仍在进行中）不计早退；>=60分钟属于半天/短时出勤，不计入“超10分(<1h)”早退档
      if (nowTs >= nomEndTs && tLast < nomEndTs) {
        earlyMinutes = Math.ceil((nomEndTs - tLast) / 60)
        if (earlyMinutes > 0 && earlyMinutes <= 10) early1to10Count = 1
        else if (earlyMinutes > 10 && earlyMinutes <= 59) earlyOver10Count = 1
      }
    }
  }

  // 夜班补贴：需同时满足「首卡 <= 19:50:00」且「当日有效总工时 >= 8h」
  let nightAllowance = 0
  let nightAllowanceNote = ''
  if (shiftType === '夜班') {
    const cutoffTs = makeUtc8Ts(workDate, 19, 50, 0)
    if (t0 > cutoffTs) {
      nightAllowance = 0
      nightAllowanceNote = `未达标(${p0.hms}>19:50)`
    } else if (status !== '正常' || rawHours < 8.0) {
      nightAllowance = 0
      nightAllowanceNote = '未达标(工时不足8h)'
    } else {
      nightAllowance = 1
      nightAllowanceNote = '达标(≤19:50且≥8h)'
    }
  }

  let regularHours = 0
  let weekdayOvertimeHours = 0
  let weekendOvertimeHours = 0
  let holidayOvertimeHours = 0

  if (status === '正常') {
    const floored = floorHalfHour(rawHours)
    if (dayKind === 'holiday') {
      holidayOvertimeHours = Math.min(floored, 11.5)
    } else if (dayKind === 'weekend') {
      weekendOvertimeHours = Math.min(floored, 11.5)
    } else if (isMonthly11h) {
      regularHours = Math.min(floored, 11.5)
    } else {
      regularHours = Math.min(floored, 8.0)
      weekdayOvertimeHours = Math.min(Math.max(0, floored - 8.0), 3.5)
    }
  }
  const overtimeHours = round2(weekdayOvertimeHours + weekendOvertimeHours + holidayOvertimeHours)

  return {
    date: workDate,
    dayKind,
    shiftType,
    punchCount: pts.length,
    punchesText,
    missingSlotsText,
    allPunches,
    rawHours,
    regularHours: round2(regularHours),
    weekdayOvertimeHours: round2(weekdayOvertimeHours),
    weekendOvertimeHours: round2(weekendOvertimeHours),
    holidayOvertimeHours: round2(holidayOvertimeHours),
    overtimeHours,
    lateMinutes,
    late1to10Count,
    lateOver10Count,
    earlyMinutes,
    early1to10Count,
    earlyOver10Count,
    nightAllowance,
    nightAllowanceNote,
    status,
  }
}

const UNPAID_LEAVE_KEYWORDS = ['事假', '病假', '旷工', '无薪']

function isUnpaidLeaveName(name: string): boolean {
  return UNPAID_LEAVE_KEYWORDS.some((kw) => name.includes(kw))
}

export function formatSpItemDuration(item: any, dayDivisor = 8): {
  text: string
  hours: number
  tripOutHours: number
  isBuka: boolean
  isLeave: boolean
  isUnpaid: boolean
  isAnnualLeave: boolean
  isTripOrOut: boolean
  isOut: boolean
} {
  const type = Number(item?.type || 0)
  const name = String(item?.name || '').trim() || (type === 2 ? '补卡' : '假勤')
  const count = Number(item?.count || 0)
  const duration = Number(item?.duration || 0)
  const timeType = Number(item?.time_type ?? 1) // 0=按天(秒/86400), 1=按小时(秒/3600)

  if (count <= 0 && duration <= 0) {
    return { text: '', hours: 0, tripOutHours: 0, isBuka: false, isLeave: false, isUnpaid: false, isAnnualLeave: false, isTripOrOut: false, isOut: false }
  }
  if (type === 2) {
    return { text: `补卡${count}次`, hours: 0, tripOutHours: 0, isBuka: true, isLeave: false, isUnpaid: false, isAnnualLeave: false, isTripOrOut: false, isOut: false }
  }
  if (type === 3 || type === 4 || (type === 1 && (name.includes('出差') || name.includes('外出')))) {
    const isOut = (type === 4 || name.includes('外出')) && !name.includes('出差')
    if (timeType === 0 && duration > 0) {
      const days = round2(duration / 86400)
      return {
        text: `${name}${days}天`,
        hours: 0,
        tripOutHours: round2(days * dayDivisor),
        isBuka: false,
        isLeave: false,
        isUnpaid: false,
        isAnnualLeave: false,
        isTripOrOut: true,
        isOut,
      }
    }
    const hrs = round2(duration / 3600)
    return {
      text: hrs > 0 ? `${name}${hrs}h` : `${name}${count}次`,
      hours: 0,
      tripOutHours: hrs,
      isBuka: false,
      isLeave: false,
      isUnpaid: false,
      isAnnualLeave: false,
      isTripOrOut: true,
      isOut,
    }
  }
  if (type === 1) {
    const unpaid = isUnpaidLeaveName(name)
    const isAnnualLeave = !unpaid && name.includes('年假')
    if (timeType === 0 && duration > 0) {
      const days = round2(duration / 86400)
      return { text: `${name}${days}天`, hours: round2(days * dayDivisor), tripOutHours: 0, isBuka: false, isLeave: true, isUnpaid: unpaid, isAnnualLeave, isTripOrOut: false, isOut: false }
    }
    const hrs = round2(duration / 3600)
    return { text: hrs > 0 ? `${name}${hrs}h` : `${name}${count}次`, hours: hrs, tripOutHours: 0, isBuka: false, isLeave: true, isUnpaid: unpaid, isAnnualLeave, isTripOrOut: false, isOut: false }
  }
  return { text: '', hours: 0, tripOutHours: 0, isBuka: false, isLeave: false, isUnpaid: false, isAnnualLeave: false, isTripOrOut: false, isOut: false }
}

function formatSecHms(sec: number): string {
  if (!sec || sec < 0) return ''
  const s = sec % 86400
  const h = String(Math.floor(s / 3600)).padStart(2, '0')
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return sec >= 86400 ? `次${h}:${m}:${ss}` : `${h}:${m}:${ss}`
}

export function formatOfficeExceptions(exInfos: any[]): {
  status: string
  lateCount: number
  lateMinutes: number
  late1to10Count: number
  lateOver10Count: number
  earlyCount: number
  earlyMinutes: number
  early1to10Count: number
  earlyOver10Count: number
  hasAbsent: boolean
  absentSec: number
  absentCnt: number
  hasOtherAnomaly: boolean
  isAnomaly: boolean
} {
  if (!Array.isArray(exInfos) || !exInfos.length) {
    return {
      status: '正常',
      lateCount: 0,
      lateMinutes: 0,
      late1to10Count: 0,
      lateOver10Count: 0,
      earlyCount: 0,
      earlyMinutes: 0,
      early1to10Count: 0,
      earlyOver10Count: 0,
      hasAbsent: false,
      absentSec: 0,
      absentCnt: 0,
      hasOtherAnomaly: false,
      isAnomaly: false,
    }
  }
  const labels: string[] = []
  let lateCount = 0
  let lateMinutes = 0
  let late1to10Count = 0
  let lateOver10Count = 0
  let earlyCount = 0
  let earlyMinutes = 0
  let early1to10Count = 0
  let earlyOver10Count = 0
  let hasAbsent = false
  let absentSec = 0
  let absentCnt = 0
  let hasOtherAnomaly = false

  for (const ex of exInfos) {
    const code = Number(ex?.exception || 0)
    const cnt = Number(ex?.count || 0)
    const dur = Number(ex?.duration || 0)
    if (cnt <= 0 && dur <= 0) continue
    if (code === 1) {
      if (dur > 60) {
        const totalMin = Math.ceil(dur / 60)
        const perMin = Math.ceil(totalMin / Math.max(1, cnt))
        lateCount += cnt
        lateMinutes += totalMin
        if (perMin <= 10) late1to10Count += cnt
        else if (perMin <= 59) lateOver10Count += cnt
        labels.push(`迟到${totalMin}分`)
      }
    } else if (code === 2) {
      if (dur > 0) {
        const totalMin = Math.ceil(dur / 60)
        const perMin = Math.ceil(totalMin / Math.max(1, cnt))
        earlyCount += cnt
        earlyMinutes += totalMin
        if (perMin <= 10) early1to10Count += cnt
        else if (perMin <= 59) earlyOver10Count += cnt
        labels.push(`早退${totalMin}分`)
      }
    } else if (code === 3) {
      hasOtherAnomaly = true
      labels.push(`缺卡${cnt}次`)
    } else if (code === 4) {
      hasAbsent = true
      absentSec += dur
      absentCnt += Math.max(1, cnt)
      labels.push(dur > 0 ? `旷工${round2(dur / 3600)}h` : `旷工${cnt}次`)
    } else if (code === 5) {
      hasOtherAnomaly = true
      labels.push(`地点异常${cnt}次`)
    } else if (code === 6) {
      hasOtherAnomaly = true
      labels.push(`设备异常${cnt}次`)
    }
  }
  return {
    status: labels.length ? labels.join('、') : '正常',
    lateCount,
    lateMinutes,
    late1to10Count,
    lateOver10Count,
    earlyCount,
    earlyMinutes,
    early1to10Count,
    earlyOver10Count,
    hasAbsent,
    absentSec,
    absentCnt,
    hasOtherAnomaly,
    isAnomaly: hasOtherAnomaly || earlyCount > 0 || lateCount > 0,
  }
}

export type OfficeRawPunchItem = {
  checkin_type?: string
  exception_type?: string
  checkin_time?: number
  sch_checkin_time?: number
  notes?: string
}

/**
 * 兜底修正旧规则（下午最早打卡设在 12:45）造成的历史午间早打缺卡：
 * 员工 12:15~12:44 吃完饭回来打卡被企微归并到 12:00 下班卡，导致 13:30 报缺卡且只算 5h。
 * 仅在「当天仅缺 13:30 卡、早晚卡齐全、中午打卡在 12:15:00~12:44:59 且无旷工」时触发，
 * 精准剔除缺卡异常（保留迟到/早退），并按早晚实际打卡时间还原有效工时。
 */
export function reconcileOfficeNoonEarlyPunch(params: {
  ymd: string
  exceptionInfos: any[]
  rawPunches: OfficeRawPunchItem[]
  rawWorkH: number
  stdWorkH: number
}): {
  reconciled: boolean
  exceptionInfos: any[]
  rawWorkH: number
  punchesText: string | null
} {
  const { ymd, exceptionInfos, rawPunches, rawWorkH, stdWorkH } = params
  if (!Array.isArray(exceptionInfos) || !exceptionInfos.length || !Array.isArray(rawPunches) || !rawPunches.length) {
    return { reconciled: false, exceptionInfos, rawWorkH, punchesText: null }
  }

  const missEx = exceptionInfos.find((ex) => Number(ex?.exception) === 3 && Number(ex?.count || 0) > 0)
  const hasAbsent = exceptionInfos.some((ex) => Number(ex?.exception) === 4 && (Number(ex?.count || 0) > 0 || Number(ex?.duration || 0) > 0))
  if (!missEx || Number(missEx.count) !== 1 || hasAbsent) {
    return { reconciled: false, exceptionInfos, rawWorkH, punchesText: null }
  }

  const missingSlots = rawPunches.filter((p) => p.exception_type === '未打卡')

  const findValidPunchBySch = (targetHms: string) =>
    rawPunches.find((p) => {
      if (p.exception_type === '未打卡') return false
      const sch = Number(p.sch_checkin_time || 0)
      const actual = Number(p.checkin_time || 0)
      return sch > 0 && actual > 0 && unixToUtc8Parts(sch).hms === targetHms
    })

  const morning = findValidPunchBySch('08:00:00')
  const noon = findValidPunchBySch('12:00:00')
  const afternoon = findValidPunchBySch('13:30:00')
  const evening = findValidPunchBySch('17:30:00')

  // 情况 A：已通过企微补录接口（add_checkin_record）校准完成，rawPunches 四笔卡均正常，但企微历史 daydata 缓存仍滞后报缺卡
  const isCalibratedFullPunches = missingSlots.length === 0 && Boolean(morning && noon && afternoon && evening)

  // 情况 B：尚未补录，rawPunches 仅缺 13:30:00 一笔，且中午卡落在 12:15:00~12:44:59（旧规则吞卡区间）
  let isUnpatchedNoonEarly = false
  if (!isCalibratedFullPunches && missingSlots.length === 1 && morning && noon && evening) {
    const missingSch = Number(missingSlots[0]?.sch_checkin_time || 0)
    const noonTs = Number(noon.checkin_time)
    const noonWindowStart = makeUtc8Ts(ymd, 12, 15, 0)
    const noonWindowEnd = makeUtc8Ts(ymd, 12, 44, 59)
    isUnpatchedNoonEarly = Boolean(
      missingSch
      && unixToUtc8Parts(missingSch).hms === '13:30:00'
      && noonTs >= noonWindowStart
      && noonTs <= noonWindowEnd,
    )
  }

  if (!isCalibratedFullPunches && !isUnpatchedNoonEarly) {
    return { reconciled: false, exceptionInfos, rawWorkH, punchesText: null }
  }

  const morningTs = Number(morning!.checkin_time)
  const noonTs = Number(noon!.checkin_time)
  const eveningTs = Number(evening!.checkin_time)
  const ts0800 = makeUtc8Ts(ymd, 8, 0, 0)
  const ts1200 = makeUtc8Ts(ymd, 12, 0, 0)
  const ts1330 = makeUtc8Ts(ymd, 13, 30, 0)
  const ts1730 = makeUtc8Ts(ymd, 17, 30, 0)

  const amHours = Math.max(0, Math.min(4, (ts1200 - Math.max(ts0800, morningTs)) / 3600))
  const pmHours = Math.max(0, Math.min(4, (Math.min(ts1730, eveningTs) - ts1330) / 3600))
  const capH = stdWorkH > 0 ? stdWorkH : 8
  const reconciledRawWorkH = round2(Math.max(rawWorkH, Math.min(capH, amHours + pmHours)))

  const filteredExceptions = exceptionInfos.filter((ex) => Number(ex?.exception) !== 3)
  const punchTimes = isCalibratedFullPunches
    ? [morningTs, noonTs, Number(afternoon!.checkin_time), eveningTs]
    : [morningTs, noonTs, eveningTs]
  const punchesText = punchTimes.map((ts) => unixToUtc8Parts(ts).hms).join(' / ')

  return {
    reconciled: true,
    exceptionInfos: filteredExceptions,
    rawWorkH: reconciledRawWorkH,
    punchesText,
  }
}

/**
 * 厨房不加班（七天制，groupid=26，08:00-18:00 标准 10h）与食堂夜宵不加班（七天制，groupid=27，
 * 08:00-18:00 + 22:00-23:30 标准 11.5h）在 2026-11-17 才切入新考勤组；切组前的企微历史 daydata
 * 仍保留旧考勤组（如 groupid=18 通用 6 卡或周六 3h / 周日休息日）的规则，导致正常早晚卡被判缺卡/旷工/伪迟到。
 * 当检测到 `historicalRuleGroupId !== empGroupId` 时，按新班次标准结合当天实际有效打卡重算。
 */
export function reconcileKitchenCanteenLegacyRule(params: {
  ymd: string
  empGroupId: number
  historicalRuleGroupId: number
  dayType: number
  exceptionInfos: any[]
  rawPunches: OfficeRawPunchItem[]
  rawWorkH: number
  stdWorkH: number
}): {
  reconciled: boolean
  dayType: number
  exceptionInfos: any[]
  rawWorkH: number
  stdWorkH: number
  punchesText: string | null
} {
  const { ymd, empGroupId, historicalRuleGroupId, dayType, exceptionInfos, rawPunches, rawWorkH, stdWorkH } = params
  const isKitchen = empGroupId === KITCHEN_GROUP_ID
  const isCanteenSupper = empGroupId === CANTEEN_SUPPER_GROUP_ID
  if ((!isKitchen && !isCanteenSupper) || !historicalRuleGroupId || historicalRuleGroupId === empGroupId) {
    return { reconciled: false, dayType, exceptionInfos, rawWorkH, stdWorkH, punchesText: null }
  }

  const targetStdH = isKitchen ? 10 : 11.5
  const validPunches = (rawPunches || [])
    .filter((p) => {
      const exType = String(p?.exception_type || '').trim()
      const ts = Number(p?.checkin_time || 0)
      return ts > 0 && exType !== '未打卡' && !exType.includes('未打卡')
    })
    .sort((a, b) => Number(a.checkin_time) - Number(b.checkin_time))

  if (validPunches.length === 0) {
    if (STATUTORY_HOLIDAYS.has(ymd)) {
      return {
        reconciled: true,
        dayType: 1,
        exceptionInfos: [],
        rawWorkH: 0,
        stdWorkH: targetStdH,
        punchesText: '',
      }
    }
    return {
      reconciled: true,
      dayType: 0,
      exceptionInfos: [{ exception: 4, count: 1, duration: Math.round(targetStdH * 3600) }],
      rawWorkH: 0,
      stdWorkH: targetStdH,
      punchesText: '',
    }
  }

  const formatPunchTs = (ts: number) => {
    const parts = unixToUtc8Parts(ts)
    return parts.date === ymd ? parts.hms : `次${parts.hms}`
  }
  const punchesText = validPunches.map((p) => formatPunchTs(Number(p.checkin_time))).join(' / ')

  if (validPunches.length === 1) {
    return {
      reconciled: true,
      dayType: 0,
      exceptionInfos: [{ exception: 3, count: 1, duration: 0 }],
      rawWorkH: 0,
      stdWorkH: targetStdH,
      punchesText,
    }
  }

  const firstTs = Number(validPunches[0]!.checkin_time)
  const lastTs = Number(validPunches[validPunches.length - 1]!.checkin_time)
  const ts0800 = makeUtc8Ts(ymd, 8, 0, 0)
  const ts1800 = makeUtc8Ts(ymd, 18, 0, 0)

  const lateSec = Math.max(0, firstTs - ts0800)
  const nextExceptions: any[] = []
  if (lateSec > 0) {
    nextExceptions.push({ exception: 1, count: 1, duration: lateSec })
  }

  let calcWorkH = 0
  if (isKitchen) {
    const earlySec = Math.max(0, ts1800 - lastTs)
    if (earlySec > 0) {
      nextExceptions.push({ exception: 2, count: 1, duration: earlySec })
    }
    const effStart = Math.max(firstTs, ts0800)
    const effEnd = Math.min(lastTs, ts1800)
    calcWorkH = round2(Math.max(0, Math.min(10, (effEnd - effStart) / 3600)))
  } else {
    const ts2200 = makeUtc8Ts(ymd, 22, 0, 0)
    const ts2330 = makeUtc8Ts(ymd, 23, 30, 0)
    const effDayStart = Math.max(firstTs, ts0800)
    const effDayEnd = Math.min(lastTs, ts1800)
    const dayH = Math.max(0, Math.min(10, (effDayEnd - effDayStart) / 3600))
    let supperH = 0
    if (lastTs >= ts2330) {
      supperH = 1.5
    } else if (lastTs > ts2200) {
      supperH = Math.min(1.5, (lastTs - ts2200) / 3600)
    }
    if (lastTs < ts1800) {
      nextExceptions.push({ exception: 2, count: 1, duration: ts1800 - lastTs })
    }
    calcWorkH = round2(Math.min(11.5, dayH + supperH))
  }

  return {
    reconciled: true,
    dayType: 0,
    exceptionInfos: nextExceptions,
    rawWorkH: calcWorkH,
    stdWorkH: targetStdH,
    punchesText,
  }
}

/**
 * 11-17 切新组前（historicalRuleGroupId === 18 通用 6 卡）：
 * 1. 不要求强制上到 20:00 的办公室组（22/23/28/29）工作日受旧 6 卡(18:00/20:00)误伤时，按新组 4 卡/2 卡规则重算；
 * 2. 车间骨干（30，08:00-20:00，12h/天）在旧 18 组下平日仅计 10h、周六仅计 3h，统一按实际打卡 08:00-20:00 12h 校准；
 * 3. 办公室六天制组（22/23/24/28/29）在旧 18 组周六（stdWorkH <= 4h）若当日实际全天打卡（早晚满跨度），按实际打卡 8h 校准而非被 3h 封顶。
 */
export function reconcileOfficeLegacySixPunchRule(params: {
  ymd: string
  empGroupId: number
  historicalRuleGroupId: number
  dayType: number
  exceptionInfos: any[]
  rawPunches: OfficeRawPunchItem[]
  rawWorkH: number
  stdWorkH: number
}): {
  reconciled: boolean
  exceptionInfos: any[]
  rawWorkH: number
  stdWorkH: number
  workdayOtH: number | null
  punchesText: string | null
} {
  const { ymd, empGroupId, historicalRuleGroupId, dayType, exceptionInfos, rawPunches, rawWorkH, stdWorkH } = params
  const isWorkshopBackbone = empGroupId === WORKSHOP_BACKBONE_GROUP_ID
  const isLegacySixPunchExempt = LEGACY_SIX_PUNCH_EXEMPT_GROUP_IDS.has(empGroupId)
  const isLegacyShortSaturdayCandidate =
    OFFICE_SIX_DAY_GROUP_IDS.has(empGroupId)
    && stdWorkH > 0
    && stdWorkH <= 4

  if (
    dayType !== 0
    || historicalRuleGroupId !== DEFAULT_FALLBACK_GROUP_ID
    || (!isWorkshopBackbone && !isLegacySixPunchExempt && !isLegacyShortSaturdayCandidate)
    || !Array.isArray(rawPunches)
    || !rawPunches.length
  ) {
    return { reconciled: false, exceptionInfos, rawWorkH, stdWorkH, workdayOtH: null, punchesText: null }
  }

  const validPunches = rawPunches
    .filter((p) => {
      const exType = String(p?.exception_type || '').trim()
      const ts = Number(p?.checkin_time || 0)
      return ts > 0 && exType !== '未打卡' && !exType.includes('未打卡')
    })
    .sort((a, b) => Number(a.checkin_time) - Number(b.checkin_time))

  if (validPunches.length < 2) {
    return { reconciled: false, exceptionInfos, rawWorkH, stdWorkH, workdayOtH: null, punchesText: null }
  }

  const ts0800 = makeUtc8Ts(ymd, 8, 0, 0)
  const ts0830 = makeUtc8Ts(ymd, 8, 30, 0)
  const ts1130 = makeUtc8Ts(ymd, 11, 30, 0)
  const ts1145 = makeUtc8Ts(ymd, 11, 45, 0)
  const ts1200 = makeUtc8Ts(ymd, 12, 0, 0)
  const ts1215 = makeUtc8Ts(ymd, 12, 15, 0)
  const ts1245 = makeUtc8Ts(ymd, 12, 45, 0)
  const ts1300 = makeUtc8Ts(ymd, 13, 0, 0)
  const ts1330 = makeUtc8Ts(ymd, 13, 30, 0)
  const ts1600 = makeUtc8Ts(ymd, 16, 0, 0)
  const ts1630 = makeUtc8Ts(ymd, 16, 30, 0)
  const ts1700 = makeUtc8Ts(ymd, 17, 0, 0)
  const ts1730 = makeUtc8Ts(ymd, 17, 30, 0)
  const ts1800 = makeUtc8Ts(ymd, 18, 0, 0)
  const ts1830 = makeUtc8Ts(ymd, 18, 30, 0)
  const ts2000 = makeUtc8Ts(ymd, 20, 0, 0)

  const times = validPunches.map((p) => Number(p.checkin_time))
  const firstTs = times[0]!
  const lastTs = times[times.length - 1]!
  const punchesText = times
    .map((ts) => {
      const parts = unixToUtc8Parts(ts)
      return parts.date === ymd ? parts.hms : `次${parts.hms}`
    })
    .join(' / ')

  // 车间骨干 8-20（groupid=30）：11-17 前旧 18 组按 08:00-20:00 12h 标准重算（含平日 10h 及周六 3h 修正）
  if (isWorkshopBackbone) {
    const lateSec = Math.max(0, firstTs - ts0800)
    const earlySec = Math.max(0, ts2000 - lastTs)
    const nextEx: any[] = []
    if (lateSec > 0) nextEx.push({ exception: 1, count: 1, duration: lateSec })
    if (earlySec > 0) nextEx.push({ exception: 2, count: 1, duration: earlySec })
    const effStart = Math.max(firstTs, ts0800)
    const effEnd = Math.min(lastTs, ts2000)
    const regH = round2(Math.max(0, Math.min(12, (effEnd - effStart) / 3600)))
    return {
      reconciled: true,
      exceptionInfos: nextEx,
      rawWorkH: regH,
      stdWorkH: 12,
      workdayOtH: 0,
      punchesText,
    }
  }

  const hasLegacyEveningSlot = rawPunches.some((p) => {
    const sch = Number(p?.sch_checkin_time || 0)
    if (!sch) return false
    const hms = unixToUtc8Parts(sch).hms
    return hms === '18:00:00' || hms === '20:00:00'
  })

  // 11-17 前旧 18 组周六（stdWorkH <= 4h，无 18:00/20:00 槽位）：
  // 1) 全天早晚打卡按实际打卡 8h 校准；
  // 2) 非外贸半天制组（empGroupId !== 23）上午 08:00~12:00 完整半天打卡按实际工时（~4h）校准而非被旧 3h 封顶
  if (!hasLegacyEveningSlot) {
    const isFullDaySat = isLegacyShortSaturdayCandidate && firstTs <= ts1130 && lastTs >= ts1630
    const isMorningHalfDaySat =
      isLegacyShortSaturdayCandidate
      && empGroupId !== FOREIGN_TRADE_HALF_SAT_GROUP_ID
      && firstTs <= ts0830
      && lastTs >= ts1145
    if (isFullDaySat || isMorningHalfDaySat) {
      const effStart = Math.max(firstTs, ts0800)
      const effEnd = Math.min(lastTs, ts1730)
      const lunchOverlapSec = Math.max(0, Math.min(effEnd, ts1330) - Math.max(effStart, ts1200))
      const regH = round2(Math.max(0, Math.min(8, (effEnd - effStart - lunchOverlapSec) / 3600)))
      const lateSec = Math.max(0, firstTs - ts0800)
      const earlyTargetTs = isFullDaySat ? ts1730 : ts1200
      const earlySec = Math.max(0, earlyTargetTs - lastTs)
      const nextEx: any[] = []
      if (lateSec > 0) nextEx.push({ exception: 1, count: 1, duration: lateSec })
      if (earlySec > 0) nextEx.push({ exception: 2, count: 1, duration: earlySec })
      return {
        reconciled: true,
        exceptionInfos: nextEx,
        rawWorkH: regH,
        stdWorkH: 8,
        workdayOtH: 0,
        punchesText,
      }
    }
    return { reconciled: false, exceptionInfos, rawWorkH, stdWorkH, workdayOtH: null, punchesText: null }
  }

  if (!isLegacySixPunchExempt) {
    return { reconciled: false, exceptionInfos, rawWorkH, stdWorkH, workdayOtH: null, punchesText: null }
  }

  // 总经办早晚 2 卡（groupid=29）
  if (empGroupId === GENERAL_OFFICE_2PUNCH_GROUP_ID) {
    if (firstTs > ts1130 || lastTs < ts1700) {
      return { reconciled: false, exceptionInfos, rawWorkH, stdWorkH, workdayOtH: null, punchesText: null }
    }
    const nextEx: any[] = []
    const lateSec = Math.max(0, firstTs - ts0800)
    const earlySec = Math.max(0, ts1730 - lastTs)
    if (lateSec > 0) nextEx.push({ exception: 1, count: 1, duration: lateSec })
    if (earlySec > 0) nextEx.push({ exception: 2, count: 1, duration: earlySec })
    const regH = round2(Math.max(0, Math.min(8, 8 - (lateSec + earlySec) / 3600)))
    return {
      reconciled: true,
      exceptionInfos: nextEx,
      rawWorkH: regH,
      stdWorkH: 8,
      workdayOtH: 0,
      punchesText,
    }
  }

  // 标准 4 卡（22 / 23 / 28）
  const amIn = times.find((t) => t <= ts1130)
  const noonCandidates = times.filter((t) => t > ts1130 && t <= ts1600)
  const pmOut = times.find((t) => t >= ts1700)
  if (!amIn || !pmOut || !noonCandidates.length) {
    return { reconciled: false, exceptionInfos, rawWorkH, stdWorkH, workdayOtH: null, punchesText: null }
  }

  let amOutTs = 0
  let pmInTs = 0
  if (noonCandidates.length >= 2) {
    amOutTs = noonCandidates[0]!
    pmInTs = noonCandidates[1]!
  } else {
    // 单笔午间卡落在 12:15~12:45 区间：兼容午间早打校准
    const singleNoon = noonCandidates[0]!
    if (singleNoon >= ts1215 && singleNoon <= ts1245) {
      amOutTs = ts1200
      pmInTs = ts1330
    } else if (singleNoon <= ts1300) {
      return { reconciled: false, exceptionInfos, rawWorkH, stdWorkH, workdayOtH: null, punchesText: null }
    } else {
      return { reconciled: false, exceptionInfos, rawWorkH, stdWorkH, workdayOtH: null, punchesText: null }
    }
  }

  // 11-17 前旧 18 组 6 卡规则下，早晚打卡正常且午休离岗正常（amOutTs >= 12:00）时，
  // 13:30~16:00 的午后卡属于旧规则伪迟到，不扣减正班工时，同时保留真实早迟到与早退
  const isLegacyAfternoonPseudoLate = amOutTs >= ts1200 && pmInTs > ts1330 && pmInTs <= ts1600

  const nextEx: any[] = []
  const lateAmSec = Math.max(0, amIn - ts0800)
  const latePmSec = isLegacyAfternoonPseudoLate ? 0 : Math.max(0, pmInTs - ts1330)
  const lateCnt = (lateAmSec > 0 ? 1 : 0) + (latePmSec > 0 ? 1 : 0)
  if (lateCnt > 0) {
    nextEx.push({ exception: 1, count: lateCnt, duration: lateAmSec + latePmSec })
  }

  const earlyAmSec = Math.max(0, ts1200 - amOutTs)
  const earlyPmSec = Math.max(0, ts1730 - pmOut)
  const earlyCnt = (earlyAmSec > 0 ? 1 : 0) + (earlyPmSec > 0 ? 1 : 0)
  if (earlyCnt > 0) {
    nextEx.push({ exception: 2, count: earlyCnt, duration: earlyAmSec + earlyPmSec })
  }

  const amH = Math.max(0, Math.min(4, (Math.min(amOutTs, ts1200) - Math.max(amIn, ts0800)) / 3600))
  const effectivePmStart = isLegacyAfternoonPseudoLate ? ts1330 : Math.max(pmInTs, ts1330)
  const pmH = Math.max(0, Math.min(4, (Math.min(pmOut, ts1730) - effectivePmStart) / 3600))
  const regH = round2(Math.min(8, amH + pmH))

  let workdayOtH = 0
  if (empGroupId === MONTHLY_OT_CAP2_GROUP_ID && lastTs >= ts1830) {
    workdayOtH = Math.min(2, floorHalfHour((lastTs - ts1800) / 3600))
  }

  return {
    reconciled: true,
    exceptionInfos: nextEx,
    rawWorkH: regH,
    stdWorkH: 8,
    workdayOtH,
    punchesText,
  }
}

function simplifyCheckinTypeForMissing(checkinType: string): string {
  const t = checkinType.trim()
  if (!t) return ''
  if (t.endsWith('打卡') && t.length > 2) return t.slice(0, -2)
  return t
}

/**
 * 将办公室/固定班单日原始打卡记录（checkin/getcheckindata）转换为前端与导出所需的明细：
 * - `allPunches`：按 `sch_checkin_time || checkin_time` 升序排列的当天全部打卡/缺卡槽位
 * - `missingSlotsText`：具体漏卡说明（如 "12:00下班缺卡、13:30上班缺卡"）；经午间早打校准消除后为空字符串
 * - `punchesText`：当天所有实际打卡时间点（无原始流水时回退到 `earliest ~ latest`）
 */
export function applyHourlyWeekendSwap(params: {
  financeGroup: string
  shouldAttendDays: number
  regularHours: number
  regularHoursForDeficit?: number
  weekdayOvertimeHours: number
  weekendOvertimeHours: number
  dayDivisor: number
  swapWeekend?: boolean
}): {
  regularHours: number
  weekdayOvertimeHours: number
  weekendOvertimeHours: number
  swappedHours: number
} {
  const {
    financeGroup,
    shouldAttendDays,
    regularHours,
    regularHoursForDeficit,
    weekdayOvertimeHours,
    weekendOvertimeHours,
    dayDivisor,
    swapWeekend = true,
  } = params

  if (swapWeekend === false || financeGroup !== '时薪' || weekendOvertimeHours <= 0 || shouldAttendDays <= 0 || dayDivisor <= 0) {
    return {
      regularHours: round2(regularHours),
      weekdayOvertimeHours: round2(weekdayOvertimeHours),
      weekendOvertimeHours: round2(weekendOvertimeHours),
      swappedHours: 0,
    }
  }

  const targetRegH = round2(shouldAttendDays * dayDivisor)
  const baseRegForDeficit = regularHoursForDeficit ?? regularHours
  const deficitH = round2(Math.max(0, targetRegH - baseRegForDeficit))
  if (deficitH <= 0) {
    return {
      regularHours: round2(regularHours),
      weekdayOvertimeHours: round2(weekdayOvertimeHours),
      weekendOvertimeHours: round2(weekendOvertimeHours),
      swappedHours: 0,
    }
  }

  const regFill = round2(Math.min(deficitH, weekendOvertimeHours))
  const remainingWknd = round2(Math.max(0, weekendOvertimeHours - regFill))
  // 按 HR「时薪已调周末」口径：每补满 1 天正班（8h）最多附带 3h 转为平时加班（11h 周末班 = 8h 正班 + 3h 平加）
  const maxWkdayOtFill = floorHalfHour((regFill / dayDivisor) * 3)
  const wkdayOtFill = round2(Math.min(remainingWknd, maxWkdayOtFill))
  const swappedHours = round2(regFill + wkdayOtFill)

  return {
    regularHours: round2(regularHours + regFill),
    weekdayOvertimeHours: round2(weekdayOvertimeHours + wkdayOtFill),
    weekendOvertimeHours: round2(Math.max(0, weekendOvertimeHours - swappedHours)),
    swappedHours,
  }
}

/**
 * 时薪/计件「总出勤(天)」按单班/单日上限 1.0 天累加：
 * `Σ min(1, (regularHours + weekendOvertimeHours) / dayDivisor)`
 * 独立于 `applyHourlyWeekendSwap`，避免周末 9~11.5h 单班或调周末导致单班超过 1 天；
 * 当传入 `date`（车间班次明细）时，同日仅在存在 >=2 个非「异常跨夜」且有效工时均 >=4h 的独立班次
 * （如真实白班+夜班）时按班次分别封顶 1.0 天，其余碎片/异常跨夜仍按自然日合并封顶 1.0 天。
 */
export function computeCappedTotalAttendDays(
  dailyHours: Iterable<{ regularHours: number; weekendOvertimeHours: number; date?: string; shiftType?: string }>,
  dayDivisor = 8,
): number {
  if (dayDivisor <= 0) return 0
  let total = 0
  const byDate = new Map<string, Array<{ regularHours: number; weekendOvertimeHours: number; shiftType?: string }>>()
  for (const d of dailyHours) {
    if (d.date) {
      const list = byDate.get(d.date) || []
      list.push(d)
      byDate.set(d.date, list)
    } else {
      const dayH = Math.max(0, (d.regularHours || 0) + (d.weekendOvertimeHours || 0))
      total += Math.min(1, dayH / dayDivisor)
    }
  }
  for (const items of byDate.values()) {
    const qualifying = items.filter((item) => {
      const h = Math.max(0, (item.regularHours || 0) + (item.weekendOvertimeHours || 0))
      return item.shiftType !== '异常跨夜' && h >= 4
    })
    if (qualifying.length >= 2) {
      for (const q of qualifying) {
        const h = Math.max(0, (q.regularHours || 0) + (q.weekendOvertimeHours || 0))
        total += Math.min(1, h / dayDivisor)
      }
    } else {
      let dayH = 0
      for (const item of items) {
        dayH += Math.max(0, (item.regularHours || 0) + (item.weekendOvertimeHours || 0))
      }
      total += Math.min(1, dayH / dayDivisor)
    }
  }
  return round2(total)
}

/**
 * 办公室正班出勤(天)汇总：
 * 外贸周六半天组（gid=23）按逐日 `round2(dailyRegH / dayDivisor)` 累加，消除 3h/8h=0.375 汇总尾差；
 * 其余组保持总工时除以除数后取两位小数。
 */
export function computeOfficeRegularDays(
  dailyRegularHours: number[],
  dayDivisor: number,
  groupid: number,
): number {
  if (dayDivisor <= 0) return 0
  if (groupid === FOREIGN_TRADE_HALF_SAT_GROUP_ID) {
    let sum = 0
    for (const h of dailyRegularHours) {
      sum += round2((h || 0) / dayDivisor)
    }
    return round2(sum)
  }
  const totalH = dailyRegularHours.reduce((acc, h) => acc + (h || 0), 0)
  return round2(totalH / dayDivisor)
}

export function resolveOfficeDayCalculation(params: {
  empGroupId: number
  financeGroup: string
  dayDivisor: number
  dayType: number
  isStatHoliday: boolean
  isGuard: boolean
  checkinCount: number
  rawWorkH: number
  stdWorkH: number
  otWorkSec: number
  otRestSec: number
  otHolSec: number
  otDurationSec: number
  legacyWorkdayOtH: number | null
  exceptionInfos: any[]
  tripOutHours: number
  outHours?: number
  annualLeaveHours?: number
  unpaidLeaveHours?: number
  compLeaveHours?: number
  bukaCount?: number
  ymd?: string
  isPastDay?: boolean
  rawPunches?: OfficeRawPunchItem[]
  earliestSec?: number
  latestSec?: number
}): {
  regH: number
  workdayOtH: number
  weekendOtH: number
  holidayOtH: number
  exceptionInfos: any[]
  tripOutCovered: boolean
  bukaCovered: boolean
  nightAllowance: number
  nightAllowanceNote: string
} {
  const {
    empGroupId,
    financeGroup,
    dayDivisor,
    dayType,
    isStatHoliday,
    isGuard,
    checkinCount,
    rawWorkH,
    stdWorkH,
    otWorkSec,
    otRestSec,
    otHolSec,
    otDurationSec,
    legacyWorkdayOtH,
    exceptionInfos,
    tripOutHours,
    outHours = 0,
    annualLeaveHours = 0,
    unpaidLeaveHours = 0,
    compLeaveHours = 0,
    bukaCount = 0,
    ymd = '',
    isPastDay = true,
    rawPunches = [],
    earliestSec = 0,
    latestSec = 0,
  } = params

  const hasExplicitSplit = (otWorkSec + otRestSec + otHolSec) > 0
  const isNoWeekdayOtGroup = financeGroup === '月薪' || financeGroup === '月薪11小时'
  const creditedDutyHours = round2(tripOutHours + annualLeaveHours)
  const tripOutCovered = dayType === 0 && !isStatHoliday && !isGuard && creditedDutyHours > 0

  let regH = 0
  let workdayOtH = 0
  let weekendOtH = 0
  let holidayOtH = 0
  let bukaCovered = false

  if (isStatHoliday) {
    regH = 0
    if (otHolSec > 0) holidayOtH = round2(otHolSec / 3600)
    else if (otDurationSec > 0) holidayOtH = round2(otDurationSec / 3600)
    else if (checkinCount > 0 && rawWorkH > 0) holidayOtH = floorHalfHour(rawWorkH)
  } else if (isGuard) {
    regH = stdWorkH > 0 ? round2(Math.min(rawWorkH, stdWorkH)) : rawWorkH
  } else if (dayType === 1) {
    regH = 0
    if (otRestSec > 0) weekendOtH = round2(otRestSec / 3600)
    else if (otDurationSec > 0) weekendOtH = round2(otDurationSec / 3600)
    else if (checkinCount > 0 && rawWorkH > 0) weekendOtH = floorHalfHour(rawWorkH)
  } else {
    // 自由班（gid=25, stdWorkH=0）及 11-17 前旧规则（如 11-01 stdWorkH=10h）单日正班工时统一受 dayDivisor 封顶；
    // 当日存在无薪请假（事假/病假等）或半天调休假时，正班上限同步收紧为 max(0, baseTargetStdH - leaveDeductH)
    const maxRegH = dayDivisor > 0 ? dayDivisor : (stdWorkH > 0 ? stdWorkH : 8)
    const baseTargetStdH = stdWorkH > 0 ? Math.min(stdWorkH, maxRegH) : maxRegH
    const partialCompLeaveH = compLeaveHours > 0 && compLeaveHours < baseTargetStdH ? compLeaveHours : 0
    const leaveDeductH = round2(Math.max(0, unpaidLeaveHours) + partialCompLeaveH)
    const targetStdH = leaveDeductH > 0 ? round2(Math.max(0, baseTargetStdH - leaveDeductH)) : baseTargetStdH

    // 提取当日有效打卡时间戳（优先原始流水，其次 earliest/latest 兜底）
    const validPunchTimes: number[] = (rawPunches || [])
      .filter((p) => {
        const exType = String(p?.exception_type || '').trim()
        const ts = Number(p?.checkin_time || 0)
        return ts > 0 && exType !== '未打卡' && !exType.includes('未打卡')
      })
      .map((p) => Number(p.checkin_time))
      .sort((a, b) => a - b)

    if (!validPunchTimes.length && ymd && earliestSec > 0 && latestSec > earliestSec) {
      const dayStartTs = parseYmdToUtc8Start(ymd)
      validPunchTimes.push(dayStartTs + earliestSec, dayStartTs + latestSec)
    }

    let effectiveRawWorkH = rawWorkH

    // 外贸自由上下班（gid=25，stdWorkH=0）：作息 09:30-12:00 / 13:30-18:30，企微自由班不自动扣午休，
    // 当有效打卡跨度覆盖 [12:00, 13:30] 午休窗口时扣除实际重叠午休时长（最多 1.5h）
    if (
      empGroupId === FOREIGN_TRADE_FREE_GROUP_ID
      && stdWorkH === 0
      && effectiveRawWorkH > 0
      && ymd
      && validPunchTimes.length >= 2
    ) {
      const firstTs = validPunchTimes[0]!
      const lastTs = validPunchTimes[validPunchTimes.length - 1]!
      const ts1200 = makeUtc8Ts(ymd, 12, 0, 0)
      const ts1330 = makeUtc8Ts(ymd, 13, 30, 0)
      const lunchOverlapH = round2(Math.max(0, Math.min(lastTs, ts1330) - Math.max(firstTs, ts1200)) / 3600)
      if (lunchOverlapH > 0) {
        effectiveRawWorkH = round2(Math.max(0, effectiveRawWorkH - lunchOverlapH))
      }
    }

    // 办公室当日实际在岗总跨度不足 0.5h（无请假/出差/外出）：避免企微向上取整计入 1h 残留工时
    if (
      dayDivisor === 8
      && creditedDutyHours === 0
      && leaveDeductH === 0
      && effectiveRawWorkH > 0
      && validPunchTimes.length >= 2
      && (validPunchTimes[validPunchTimes.length - 1]! - validPunchTimes[0]!) / 3600 < 0.5
    ) {
      effectiveRawWorkH = 0
    }

    // 办公室已有已通过补卡审批覆盖缺卡且早晚有效打卡完整：按早晚有效打卡扣午休校准正班工时，不被旧缺卡扣成 5h
    if (
      bukaCount > 0
      && effectiveRawWorkH > 0
      && effectiveRawWorkH < targetStdH
      && ymd
      && validPunchTimes.length >= 2
    ) {
      const missingCount = (exceptionInfos || [])
        .filter((ex) => Number(ex?.exception || 0) === 3)
        .reduce((sum, ex) => sum + Number(ex?.count || 0), 0)
      const hasAbsentEx = (exceptionInfos || []).some((ex) => Number(ex?.exception || 0) === 4 && (Number(ex?.count || 0) > 0 || Number(ex?.duration || 0) > 0))
      const firstTs = validPunchTimes[0]!
      const lastTs = validPunchTimes[validPunchTimes.length - 1]!
      const ts0800 = makeUtc8Ts(ymd, 8, 0, 0)
      const ts1130 = makeUtc8Ts(ymd, 11, 30, 0)
      const ts1200 = makeUtc8Ts(ymd, 12, 0, 0)
      const ts1330 = makeUtc8Ts(ymd, 13, 30, 0)
      const ts1700 = makeUtc8Ts(ymd, 17, 0, 0)
      const ts1730 = makeUtc8Ts(ymd, 17, 30, 0)
      if (missingCount > 0 && missingCount <= bukaCount && !hasAbsentEx && firstTs <= ts1130 && lastTs >= ts1700) {
        const effStart = dayDivisor === 8 ? Math.max(firstTs, ts0800) : firstTs
        const effEnd = dayDivisor === 8 ? Math.min(lastTs, ts1730) : lastTs
        const lunchOverlapSec = Math.max(0, Math.min(effEnd, ts1330) - Math.max(effStart, ts1200))
        const spanWorkH = round2(Math.max(0, (effEnd - effStart - lunchOverlapSec) / 3600))
        if (spanWorkH > effectiveRawWorkH) {
          effectiveRawWorkH = round2(Math.min(targetStdH, spanWorkH))
          bukaCovered = true
        }
      }
    }

    // 办公室六天制 4 卡早晚有效打卡完整且无缺卡/旷工/早退/请假，仅因午后卡（13:30~17:00）被判伪迟到扣时：
    // 按早晚有效打卡扣午休校准正班工时（保留真实早迟到与晚早退）
    if (
      OFFICE_SIX_DAY_GROUP_IDS.has(empGroupId)
      && dayDivisor === 8
      && creditedDutyHours === 0
      && leaveDeductH === 0
      && effectiveRawWorkH > 0
      && effectiveRawWorkH < targetStdH
      && ymd
      && validPunchTimes.length >= 4
    ) {
      const hasLateEx = (exceptionInfos || []).some((ex) => Number(ex?.exception || 0) === 1 && Number(ex?.duration || 0) > 0)
      const hasBlockingEx = (exceptionInfos || []).some((ex) => {
        const code = Number(ex?.exception || 0)
        return (code === 2 || code === 3 || code === 4) && (Number(ex?.count || 0) > 0 || Number(ex?.duration || 0) > 0)
      })
      if (hasLateEx && !hasBlockingEx) {
        const ts0800 = makeUtc8Ts(ymd, 8, 0, 0)
        const ts1130 = makeUtc8Ts(ymd, 11, 30, 0)
        const ts1200 = makeUtc8Ts(ymd, 12, 0, 0)
        const ts1330 = makeUtc8Ts(ymd, 13, 30, 0)
        const ts1700 = makeUtc8Ts(ymd, 17, 0, 0)
        const ts1730 = makeUtc8Ts(ymd, 17, 30, 0)
        const amIn = validPunchTimes.find((t) => t <= ts1130)
        const amOut = validPunchTimes.find((t) => t >= ts1200 && t < ts1330)
        const pmIn = validPunchTimes.find((t) => t > ts1330 && t < ts1700)
        const pmOut = validPunchTimes.find((t) => t >= ts1700)
        if (amIn && amOut && pmIn && pmOut) {
          const effStart = Math.max(amIn, ts0800)
          const effEnd = Math.min(pmOut, ts1730)
          const lunchOverlapSec = Math.max(0, Math.min(effEnd, ts1330) - Math.max(effStart, ts1200))
          const spanWorkH = round2(Math.max(0, (effEnd - effStart - lunchOverlapSec) / 3600))
          if (spanWorkH > effectiveRawWorkH) {
            effectiveRawWorkH = round2(Math.min(targetStdH, spanWorkH))
          }
        }
      }
    }

    // 办公室半天班（4h 班次/半天缺卡/半天请假）企微返回 ~5h 时校准为 4h（0.50 天）
    if (
      dayDivisor === 8
      && creditedDutyHours === 0
      && effectiveRawWorkH > 4
      && effectiveRawWorkH <= 5.2
    ) {
      const hasHalfDayUnpaidLeave = unpaidLeaveHours >= 3.5 && unpaidLeaveHours <= 4.5
      const hasHalfDayAbsent = (exceptionInfos || []).some((ex) => {
        if (Number(ex?.exception || 0) !== 4) return false
        const durH = Number(ex?.duration || 0) / 3600
        return durH >= 3.5 && durH <= 4.5
      })
      let isHalfDayPunchOnly = false
      if (ymd && validPunchTimes.length >= 2) {
        const firstTs = validPunchTimes[0]!
        const lastTs = validPunchTimes[validPunchTimes.length - 1]!
        const ts1230 = makeUtc8Ts(ymd, 12, 30, 0)
        const ts1300 = makeUtc8Ts(ymd, 13, 0, 0)
        const spanH = (lastTs - firstTs) / 3600
        isHalfDayPunchOnly = spanH <= 4.5 && (lastTs <= ts1300 || firstTs >= ts1230)
      }
      if (hasHalfDayUnpaidLeave || hasHalfDayAbsent || isHalfDayPunchOnly) {
        effectiveRawWorkH = hasHalfDayUnpaidLeave
          ? round2(Math.min(4, Math.max(0, baseTargetStdH - unpaidLeaveHours)))
          : 4
      }
    }

    const tripHours = round2(Math.max(0, tripOutHours - outHours))
    // 外贸组（gid=23）工作日无无薪请假且存在 >=0.5 标准工时的「出差」审批（不含「外出」，如多天出差返程日 0.73 天=5.84h），
    // 按满天 targetStdH 补齐出差抵扣时长，避免返程日因企微按小时折算不足 1 天而少算工时
    const isForeignTradeFullDayTrip =
      empGroupId === FOREIGN_TRADE_HALF_SAT_GROUP_ID
      && dayType === 0
      && unpaidLeaveHours <= 0
      && targetStdH > 0
      && tripHours >= round2(0.5 * targetStdH)
    const effectiveCreditedDutyHours = isForeignTradeFullDayTrip
      ? round2(Math.max(creditedDutyHours, targetStdH))
      : creditedDutyHours

    // 办公室外出审批 + 午间缺卡致企微返回 rawWorkH=0 或偏低（如 5h）：结合早晚有效打卡跨度（扣午休）与外出时长核定正班
    // 注意：rawWorkH > 0 时的早晚跨度补足仅对「外出」（outHours > 0）生效，不触碰「出差」
    const canRecoverPartialWithOut = outHours > 0 && effectiveRawWorkH > 0 && effectiveRawWorkH < targetStdH
    if (
      ((tripOutHours > 0 && effectiveRawWorkH === 0) || canRecoverPartialWithOut)
      && ymd
      && validPunchTimes.length >= 2
    ) {
      const firstTs = validPunchTimes[0]!
      const lastTs = validPunchTimes[validPunchTimes.length - 1]!
      const ts0800 = makeUtc8Ts(ymd, 8, 0, 0)
      const ts1200 = makeUtc8Ts(ymd, 12, 0, 0)
      const ts1330 = makeUtc8Ts(ymd, 13, 30, 0)
      const ts1700 = makeUtc8Ts(ymd, 17, 0, 0)
      const ts1730 = makeUtc8Ts(ymd, 17, 30, 0)

      const effStart = dayDivisor === 8 ? Math.max(firstTs, ts0800) : firstTs
      const effEnd = dayDivisor === 8 ? Math.min(lastTs, ts1730) : lastTs
      const lunchOverlapSec = Math.max(0, Math.min(effEnd, ts1330) - Math.max(effStart, ts1200))
      const spanWorkH = round2(Math.max(0, (effEnd - effStart - lunchOverlapSec) / 3600))

      const isFullDaySpan = firstTs < ts1200 && lastTs >= ts1700
      if (isFullDaySpan && (effectiveRawWorkH === 0 || (canRecoverPartialWithOut && spanWorkH > effectiveRawWorkH))) {
        regH = round2(Math.min(targetStdH, Math.max(spanWorkH, effectiveRawWorkH + effectiveCreditedDutyHours)))
      } else if (effectiveRawWorkH === 0) {
        regH = round2(Math.min(targetStdH, spanWorkH + effectiveCreditedDutyHours))
      } else {
        regH = round2(Math.min(targetStdH, effectiveRawWorkH + effectiveCreditedDutyHours))
      }
    } else if (effectiveCreditedDutyHours > 0) {
      regH = round2(Math.min(targetStdH, effectiveRawWorkH + effectiveCreditedDutyHours))
    } else {
      regH = round2(Math.min(effectiveRawWorkH, targetStdH))
    }

    if (legacyWorkdayOtH !== null) {
      workdayOtH = legacyWorkdayOtH
    } else if (hasExplicitSplit) {
      workdayOtH = round2(otWorkSec / 3600)
      weekendOtH = round2(otRestSec / 3600)
      holidayOtH = round2(otHolSec / 3600)
    } else if (otDurationSec > 0) {
      workdayOtH = round2(otDurationSec / 3600)
    }

    if (isNoWeekdayOtGroup) {
      workdayOtH = 0
    }
  }

  let effectiveExceptions = tripOutCovered
    ? (exceptionInfos || []).filter((ex) => {
        const code = Number(ex?.exception || 0)
        return code !== 3 && code !== 4
      })
    : bukaCovered
      ? (exceptionInfos || []).filter((ex) => Number(ex?.exception || 0) !== 3)
      : exceptionInfos

  // 办公室已结束工作日全天 0 打卡且无任何请假/出差/外出/补卡时，企微 4 卡规则可能返回「缺卡1次+旷工4h」；
  // 此时统一归并为全天旷工（按当日标准工时，上限 dayDivisor），避免被低估为 0.5 天旷工
  if (
    isPastDay
    && dayType === 0
    && !isStatHoliday
    && !isGuard
    && checkinCount === 0
    && regH === 0
    && !tripOutCovered
    && unpaidLeaveHours <= 0
    && compLeaveHours <= 0
    && bukaCount <= 0
  ) {
    const hasMissingOrAbsent = (effectiveExceptions || []).some((ex) => {
      const code = Number(ex?.exception || 0)
      return (code === 3 || code === 4) && (Number(ex?.count || 0) > 0 || Number(ex?.duration || 0) > 0)
    })
    if (hasMissingOrAbsent) {
      const maxRegH = dayDivisor > 0 ? dayDivisor : (stdWorkH > 0 ? stdWorkH : 8)
      const fullAbsentH = stdWorkH > 0 ? Math.min(stdWorkH, maxRegH) : maxRegH
      const fullAbsentSec = Math.round(fullAbsentH * 3600)
      const otherEx = (effectiveExceptions || []).filter((ex) => {
        const code = Number(ex?.exception || 0)
        return code !== 3 && code !== 4
      })
      effectiveExceptions = [...otherEx, { exception: 4, count: 1, duration: fullAbsentSec }]
    }
  }

  let nightAllowance = 0
  let nightAllowanceNote = ''
  if (empGroupId === CANTEEN_SUPPER_GROUP_ID && dayType === 0 && regH >= 11) {
    nightAllowance = 1
    nightAllowanceNote = '食堂夜宵达标'
  }

  return {
    regH,
    workdayOtH,
    weekendOtH,
    holidayOtH,
    exceptionInfos: effectiveExceptions,
    tripOutCovered,
    bukaCovered,
    nightAllowance,
    nightAllowanceNote,
  }
}

/**
 * 车间班次结合当日企微审批（出差/外出/年假/补卡/请假）核定最终状态：
 * - 出差/外出/年假（creditedDutyHours > 0）或补卡（bukaCount > 0）：消除「漏卡」与「时长过短(<0.5h)」并判为「正常」；
 * - 事假/病假/调休等请假总时长 >= 4h（半天及以上）：消除「漏卡」与「时长过短(<0.5h)」并判为「请假」（不计异常、不虚增正班）；
 * - 仅请 < 4h 短假且无出差/外出/年假/补卡：维持原异常状态，避免真漏卡被吞。
 */
export function resolveWorkshopShiftApprovalStatus(params: {
  status: string
  creditedDutyHours: number
  bukaCount: number
  leaveHours: number
}): {
  status: string
  isAnomaly: boolean
  clearMissingSlots: boolean
} {
  const { status, creditedDutyHours, bukaCount, leaveHours } = params
  const isMissingOrShort = status.startsWith('漏卡') || status === '时长过短(<0.5h)'
  if (!isMissingOrShort) {
    return { status, isAnomaly: status !== '正常', clearMissingSlots: status === '正常' }
  }
  if (creditedDutyHours > 0 || bukaCount > 0) {
    return { status: '正常', isAnomaly: false, clearMissingSlots: true }
  }
  if (leaveHours >= 4) {
    return { status: '请假', isAnomaly: false, clearMissingSlots: true }
  }
  return { status, isAnomaly: true, clearMissingSlots: false }
}

export function buildOfficeDayPunchDetails(params: {
  ymd: string
  rawPunches: OfficeRawPunchItem[]
  noonReconciled?: boolean
  legacyReconciled?: boolean
  tripOutCovered?: boolean
  annualLeaveCovered?: boolean
  bukaCovered?: boolean
  fullDayLeaveCovered?: boolean
  fallbackEarliest?: string
  fallbackLatest?: string
}): {
  allPunches: DailyPunchDetail[]
  missingSlotsText: string
  punchesText: string
} {
  const {
    ymd,
    rawPunches,
    noonReconciled = false,
    legacyReconciled = false,
    tripOutCovered = false,
    annualLeaveCovered = false,
    bukaCovered = false,
    fullDayLeaveCovered = false,
    fallbackEarliest = '',
    fallbackLatest = '',
  } = params
  const fallbackText = fallbackEarliest && fallbackLatest && fallbackEarliest !== fallbackLatest
    ? `${fallbackEarliest} ~ ${fallbackLatest}`
    : fallbackEarliest || ''

  if (!Array.isArray(rawPunches) || !rawPunches.length) {
    return {
      allPunches: [],
      missingSlotsText: '',
      punchesText: fallbackText,
    }
  }

  const sorted = [...rawPunches].sort((a, b) => {
    const ta = Number(a?.sch_checkin_time || a?.checkin_time || 0)
    const tb = Number(b?.sch_checkin_time || b?.checkin_time || 0)
    return ta - tb
  })

  const hasUnpatched1330Missing = noonReconciled && sorted.some((p) => {
    const exType = String(p?.exception_type || '').trim()
    const schTs = Number(p?.sch_checkin_time || 0)
    return (exType === '未打卡' || exType.includes('未打卡')) && schTs > 0 && unixToUtc8Parts(schTs).hms === '13:30:00'
  })
  const noonWindowStart = makeUtc8Ts(ymd, 12, 15, 0)
  const noonWindowEnd = makeUtc8Ts(ymd, 12, 44, 59)

  const allPunches: DailyPunchDetail[] = []
  const missingParts: string[] = []
  const actualTimes: string[] = []

  for (const p of sorted) {
    const schTs = Number(p?.sch_checkin_time || 0)
    const actualTs = Number(p?.checkin_time || 0)
    const schParts = schTs > 0 ? unixToUtc8Parts(schTs) : null
    const schTime = schParts ? schParts.hms.slice(0, 5) : ''
    const checkinType = String(p?.checkin_type || '').trim() || '打卡'
    const exType = String(p?.exception_type || '').trim()
    const rawNote = String(p?.notes || '').trim()
    const isMissingRaw = exType === '未打卡' || exType.includes('未打卡')

    // 午间早打校准：未补录的 13:30 缺卡槽位不再标为 missing
    if (isMissingRaw && noonReconciled && schTime === '13:30') {
      const note = [rawNote, '午间早打已自动校准'].filter(Boolean).join('；')
      allPunches.push({
        time: '',
        schTime,
        checkinType,
        status: 'normal',
        label: '已校准',
        note,
      })
      continue
    }

    if (isMissingRaw && legacyReconciled) {
      continue
    }

    if (isMissingRaw && tripOutCovered) {
      const label = annualLeaveCovered ? '年假' : '出差/外出'
      const note = [rawNote, annualLeaveCovered ? '年假已抵扣' : '出差/外出已抵扣'].filter(Boolean).join('；')
      allPunches.push({
        time: '',
        schTime,
        checkinType,
        status: 'normal',
        label,
        note,
      })
      continue
    }

    if (isMissingRaw && bukaCovered) {
      const note = [rawNote, '补卡已抵扣'].filter(Boolean).join('；')
      allPunches.push({
        time: '',
        schTime,
        checkinType,
        status: 'normal',
        label: '补卡',
        note,
      })
      continue
    }

    if (isMissingRaw && fullDayLeaveCovered) {
      const note = [rawNote, '请假已覆盖'].filter(Boolean).join('；')
      allPunches.push({
        time: '',
        schTime,
        checkinType,
        status: 'normal',
        label: '请假',
        note,
      })
      continue
    }

    if (isMissingRaw) {
      const shortType = simplifyCheckinTypeForMissing(checkinType)
      const missText = schTime
        ? `${schTime}${shortType}缺卡`
        : `${shortType || checkinType}缺卡`
      missingParts.push(missText)
      allPunches.push({
        time: '',
        schTime,
        checkinType,
        status: 'missing',
        label: '缺卡',
        note: rawNote,
      })
      continue
    }

    const actualParts = actualTs > 0 ? unixToUtc8Parts(actualTs) : null
    const timeStr = actualParts
      ? (actualParts.date === ymd ? actualParts.hms : `次${actualParts.hms}`)
      : ''
    if (timeStr) actualTimes.push(timeStr)

    let status: DailyPunchDetail['status'] = 'normal'
    let label = '正常'
    if (exType && !legacyReconciled) {
      if (exType.includes('时间异常')) {
        if (checkinType.includes('上班') && schTs > 0 && actualTs > schTs) {
          status = 'late'
          label = '迟到'
        } else if (checkinType.includes('下班') && schTs > 0 && actualTs < schTs) {
          status = 'early'
          label = '早退'
        } else {
          status = 'anomaly'
          label = exType
        }
      } else if (exType.includes('地点异常')) {
        status = 'anomaly'
        label = '地点异常'
      } else {
        status = 'anomaly'
        label = exType
      }
    }

    let note = rawNote
    if (
      hasUnpatched1330Missing
      && schTime === '12:00'
      && actualTs >= noonWindowStart
      && actualTs <= noonWindowEnd
    ) {
      note = [rawNote, '含午间提前打卡(12:15~12:44已校准)'].filter(Boolean).join('；')
    }

    allPunches.push({
      time: timeStr,
      schTime,
      checkinType,
      status,
      label,
      note,
    })
  }

  return {
    allPunches,
    missingSlotsText: missingParts.join('、'),
    punchesText: actualTimes.length ? actualTimes.join(' / ') : fallbackText,
  }
}

export type ArchivedDepartedEmployee = {
  userid: string
  groupid: number
  groupName: string
  employeeName: string
  dept: string
  daydata: any[]
  wsPunches: number[]
  officeRawByDate: Map<string, OfficeRawPunchItem[]>
}

export async function loadArchivedDepartedAttendance(
  pool: Pool,
  params: {
    startDate: string
    endDate: string
    excludeUserIds: Set<string>
  },
): Promise<ArchivedDepartedEmployee[]> {
  const { startDate, endDate, excludeUserIds } = params
  let dailyRows: RowDataPacket[] = []
  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      mysqlQueryOptions(`
        SELECT userid, DATE_FORMAT(work_date, '%Y-%m-%d') AS work_date,
               groupid, group_name, employee_name, dept, daydata_json
        FROM tk_wecom_attendance_daily_archive
        WHERE work_date BETWEEN ? AND ?
        ORDER BY work_date ASC
      `),
      [startDate, endDate],
    )
    dailyRows = rows
  } catch (error: any) {
    if (error?.code === 'ER_NO_SUCH_TABLE') return []
    throw error
  }

  const byUser = new Map<string, ArchivedDepartedEmployee>()
  for (const row of dailyRows) {
    const userid = String(row.userid || '').trim()
    if (!userid || excludeUserIds.has(userid)) continue
    const groupid = Number(row.groupid || 0)
    if (groupid === DEFAULT_FALLBACK_GROUP_ID) continue

    let item = byUser.get(userid)
    if (!item) {
      item = {
        userid,
        groupid,
        groupName: String(row.group_name || '').trim() || `规则${groupid}`,
        employeeName: String(row.employee_name || '').trim() || userid,
        dept: String(row.dept || '').trim() || '默认部门',
        daydata: [],
        wsPunches: [],
        officeRawByDate: new Map(),
      }
      byUser.set(userid, item)
    } else {
      if (groupid > 0) item.groupid = groupid
      if (row.group_name) item.groupName = String(row.group_name).trim()
      if (row.employee_name) item.employeeName = String(row.employee_name).trim()
      if (row.dept) item.dept = String(row.dept).trim()
    }

    if (row.daydata_json) {
      try {
        const parsed = typeof row.daydata_json === 'string' ? JSON.parse(row.daydata_json) : row.daydata_json
        if (parsed && typeof parsed === 'object') item.daydata.push(parsed)
      } catch {
        // 忽略单条损坏的归档 JSON
      }
    }
  }

  if (!byUser.size) return []

  const departedIds = [...byUser.keys()]
  const punchStartDate = unixToUtc8Parts(parseYmdToUtc8Start(startDate) - 86400).date
  const punchStartMinTs = parseYmdToUtc8Start(startDate) - 24 * 3600
  const punchEndDate = unixToUtc8Parts(parseYmdToUtc8Start(endDate) + 86400).date
  try {
    const [punchRows] = await pool.query<RowDataPacket[]>(
      mysqlQueryOptions(`
        SELECT userid, checkin_time, DATE_FORMAT(work_date, '%Y-%m-%d') AS work_date,
               checkin_type, exception_type, sch_checkin_time, notes
        FROM tk_wecom_attendance_punch_archive
        WHERE userid IN (?) AND work_date BETWEEN ? AND ?
        ORDER BY checkin_time ASC
      `),
      [departedIds, punchStartDate, punchEndDate],
    )
    for (const r of punchRows) {
      const userid = String(r.userid || '').trim()
      const item = byUser.get(userid)
      if (!item) continue
      const checkinTime = Number(r.checkin_time || 0)
      const schCheckinTime = Number(r.sch_checkin_time || 0)
      const exceptionType = String(r.exception_type || '').trim()
      if (checkinTime >= punchStartMinTs && exceptionType !== '未打卡') {
        item.wsPunches.push(checkinTime)
      }
      const refTs = schCheckinTime || checkinTime
      const dt = refTs > 0 ? unixToUtc8Parts(refTs).date : String(r.work_date || '').trim()
      if (dt && dt >= startDate && dt <= endDate) {
        if (!item.officeRawByDate.has(dt)) item.officeRawByDate.set(dt, [])
        item.officeRawByDate.get(dt)!.push({
          checkin_type: String(r.checkin_type || '').trim(),
          exception_type: exceptionType,
          checkin_time: checkinTime,
          sch_checkin_time: schCheckinTime,
          notes: String(r.notes || '').trim(),
        })
      }
    }
  } catch (error: any) {
    if (error?.code !== 'ER_NO_SUCH_TABLE') throw error
  }

  return [...byUser.values()]
}

/**
 * 自动识别办公室六天制组（22/23/24/28/29）的「临时双休周六」：
 * 若某周六（非法定节假日、非调休补班日）企微仍标 day_type=0，但办公室六天制人员中有 >=5 人
 * 或 >=25%（样本>=4）全天 0 打卡且无请假审批，则自动判定该周六为临时双休，免除未打卡人员的误判旷工/异常。
 */
export function detectTemporaryOffSaturdays(params: {
  startDate: string
  endDate: string
  officeEmployees: Array<{ userid: string; groupid: number; isExempt?: boolean }>
  daydataByUser: Map<string, any[]>
}): Set<string> {
  const { startDate, endDate, officeEmployees, daydataByUser } = params
  const stats = new Map<string, { total: number; noPunch: number }>()

  for (const emp of officeEmployees) {
    if (!OFFICE_SIX_DAY_GROUP_IDS.has(emp.groupid) || emp.isExempt) continue
    const userDays = daydataByUser.get(emp.userid) || []
    for (const d of userDays) {
      const dTs = Number(d?.base_info?.date || 0)
      if (!dTs) continue
      const ymd = unixToUtc8Parts(dTs).date
      if (ymd < startDate || ymd > endDate) continue
      if (STATUTORY_HOLIDAYS.has(ymd) || MAKEUP_WORKDAYS.has(ymd)) continue
      const [y, m, day] = ymd.split('-').map(Number)
      const dow = new Date(Date.UTC(y!, m! - 1, day!)).getUTCDay()
      if (dow !== 6) continue
      if (Number(d?.base_info?.day_type ?? 0) !== 0) continue

      const entry = stats.get(ymd) || { total: 0, noPunch: 0 }
      entry.total += 1
      const checkinCount = Number(d?.summary_info?.checkin_count || 0)
      const spList = Array.isArray(d?.sp_items) ? d.sp_items : []
      const hasAnySp = spList.some((sp: any) => Number(sp?.count || 0) > 0 || Number(sp?.duration || 0) > 0)
      if (checkinCount === 0 && !hasAnySp) {
        entry.noPunch += 1
      }
      stats.set(ymd, entry)
    }
  }

  const offSaturdays = new Set<string>()
  for (const [ymd, { total, noPunch }] of stats.entries()) {
    if (noPunch >= 5 || (total >= 4 && noPunch / total >= 0.25)) {
      offSaturdays.add(ymd)
    }
  }
  return offSaturdays
}

/**
 * 识别免打卡人员（is_exempt=1）所属办公室六天制组应扣除的「公休双休周六」：
 * 1. 若存在高比例全员公休周六（样本>=4 且未打卡无请假比例 >= 60%），直接扣除这些公休周六；
 * 2. 若无单一周六达 60%（如部门轮休导致各周六均有 25%~50% 休息），则按同组非免打卡员工在
 *    `autoOffSaturdays` 中的人均/中位数休息周六天数，选取休息比例最高的对应天数扣除，避免把轮休的全部周六都误扣。
 */
export function detectExemptOffSaturdays(params: {
  startDate: string
  endDate: string
  officeEmployees: Array<{ userid: string; groupid: number; isExempt?: boolean }>
  daydataByUser: Map<string, any[]>
  autoOffSaturdays?: Set<string>
}): Set<string> {
  const { startDate, endDate, officeEmployees, daydataByUser } = params
  const autoOff = params.autoOffSaturdays ?? detectTemporaryOffSaturdays({
    startDate,
    endDate,
    officeEmployees,
    daydataByUser,
  })
  if (!autoOff.size) return new Set<string>()

  const satStats = new Map<string, { total: number; noPunch: number }>()
  const perUserOffCounts: number[] = []

  for (const emp of officeEmployees) {
    if (!OFFICE_SIX_DAY_GROUP_IDS.has(emp.groupid) || emp.isExempt) continue
    const userDays = daydataByUser.get(emp.userid) || []
    let hasAnyDayInRange = false
    let userOffCount = 0
    for (const d of userDays) {
      const dTs = Number(d?.base_info?.date || 0)
      if (!dTs) continue
      const ymd = unixToUtc8Parts(dTs).date
      if (ymd < startDate || ymd > endDate) continue
      hasAnyDayInRange = true
      if (!autoOff.has(ymd)) continue
      if (Number(d?.base_info?.day_type ?? 0) !== 0) continue

      const entry = satStats.get(ymd) || { total: 0, noPunch: 0 }
      entry.total += 1
      const checkinCount = Number(d?.summary_info?.checkin_count || 0)
      const spList = Array.isArray(d?.sp_items) ? d.sp_items : []
      const hasAnySp = spList.some((sp: any) => Number(sp?.count || 0) > 0 || Number(sp?.duration || 0) > 0)
      if (checkinCount === 0 && !hasAnySp) {
        entry.noPunch += 1
        userOffCount += 1
      }
      satStats.set(ymd, entry)
    }
    if (hasAnyDayInRange) {
      perUserOffCounts.push(userOffCount)
    }
  }

  // 1. 优先识别全员公休周六（>= 60% 未打卡无请假）
  const publicOff = new Set<string>()
  for (const [ymd, { total, noPunch }] of satStats.entries()) {
    if (total >= 4 && noPunch / total >= 0.6) {
      publicOff.add(ymd)
    }
  }
  if (publicOff.size > 0) return publicOff

  // 2. 轮休场景兜底：按非免打卡员工在 autoOff 中的中位数休息周六数，取比例最高的 N 个周六
  if (!perUserOffCounts.length) return new Set<string>()
  const sortedCounts = [...perUserOffCounts].sort((a, b) => a - b)
  const medianOffCount = sortedCounts[Math.floor((sortedCounts.length - 1) / 2)] || 0
  if (medianOffCount <= 0) return new Set<string>()

  const rankedSats = [...satStats.entries()]
    .sort((a, b) => {
      const ratioA = a[1].total > 0 ? a[1].noPunch / a[1].total : 0
      const ratioB = b[1].total > 0 ? b[1].noPunch / b[1].total : 0
      return ratioB - ratioA || a[0].localeCompare(b[0])
    })
    .slice(0, medianOffCount)
    .map(([ymd]) => ymd)

  return new Set(rankedSats)
}

export type FallbackGroupCandidate = {
  userid: string
  employeeCode: string
  name: string
  dept: string
  groupid: number
  groupName: string
  financeGroup: string
  rawFinanceGroup?: string
  profileRemark: string
  rawProfileRemark?: string
}

/**
 * 解析企微默认通用组（groupid=18）的在职待核预警候选人：
 * - 先跨全量非 18 组收集 `allAssignedNonFallbackUids`（不受 scope/keyword/financeGroup 过滤影响，避免 scope='office' 误把车间/保安归入 18 组）；
 * - 除 `range.userid` 外，兼容企微默认通用组常用的 `range.party_id` / `range.partyid`（如 `["1"]` 根部门覆盖全员），
 *   将命中部门且不在 `allAssignedNonFallbackUids` 的在职员工纳入待核候选。
 */
export function resolveFallbackGroupCandidates(params: {
  groups: any[]
  userMap: Map<string, { name: string; dept: string; deptIds?: number[]; active: boolean }>
  profileMap: Map<string, WecomAttendanceProfileRecord>
  scope?: AttendanceScope
  filterFinanceGroup?: string
  keyword?: string
}): FallbackGroupCandidate[] {
  const { groups, userMap, profileMap, scope = 'all', filterFinanceGroup = '', keyword = '' } = params
  if (scope !== 'all' && scope !== 'office') return []

  const allAssignedNonFallbackUids = new Set<string>()
  const explicitFallbackUids = new Set<string>()
  const fallbackPartyIds = new Set<number>()
  let fallbackGroupName = `通用(${DEFAULT_FALLBACK_GROUP_ID})`
  let hasFallbackGroup = false

  for (const g of groups || []) {
    const gid = Number(g?.groupid || 0)
    if (gid === DEFAULT_FALLBACK_GROUP_ID) {
      hasFallbackGroup = true
      fallbackGroupName = String(g?.groupname || fallbackGroupName)
      for (const rawUid of g?.range?.userid || []) {
        const uid = String(rawUid || '').trim()
        if (uid) explicitFallbackUids.add(uid)
      }
      const rawPartyIds = g?.range?.party_id ?? g?.range?.partyid ?? []
      for (const rawPid of Array.isArray(rawPartyIds) ? rawPartyIds : []) {
        const pid = Number(rawPid)
        if (Number.isFinite(pid) && pid > 0) fallbackPartyIds.add(pid)
      }
    } else {
      for (const rawUid of g?.range?.userid || []) {
        const uid = String(rawUid || '').trim()
        if (uid) allAssignedNonFallbackUids.add(uid)
      }
    }
  }

  if (!hasFallbackGroup) return []

  const candidateUids = new Set<string>()
  for (const uid of explicitFallbackUids) {
    if (!allAssignedNonFallbackUids.has(uid)) candidateUids.add(uid)
  }

  if (fallbackPartyIds.size > 0) {
    const coversRootDept = fallbackPartyIds.has(1)
    for (const [uid, u] of userMap.entries()) {
      if (!u.active || allAssignedNonFallbackUids.has(uid)) continue
      const userDeptIds = Array.isArray(u.deptIds) ? u.deptIds : []
      if (coversRootDept || userDeptIds.some((id) => fallbackPartyIds.has(id))) {
        candidateUids.add(uid)
      }
    }
  }

  const kw = keyword.trim().toLowerCase()
  const candidates: FallbackGroupCandidate[] = []
  for (const uid of candidateUids) {
    const u = userMap.get(uid)
    if (!u || !u.active) continue
    const profile = profileMap.get(uid)
    const employeeCode = profile?.employeeCode || ''
    const financeGroup = profile?.financeGroup || defaultFinanceGroupForWecomGroup(DEFAULT_FALLBACK_GROUP_ID)
    if (filterFinanceGroup && financeGroup !== filterFinanceGroup) continue
    if (
      kw
      && !u.name.toLowerCase().includes(kw)
      && !u.dept.toLowerCase().includes(kw)
      && !uid.toLowerCase().includes(kw)
      && !employeeCode.toLowerCase().includes(kw)
      && !financeGroup.toLowerCase().includes(kw)
    ) {
      continue
    }
    candidates.push({
      userid: uid,
      employeeCode,
      name: u.name,
      dept: u.dept,
      groupid: DEFAULT_FALLBACK_GROUP_ID,
      groupName: fallbackGroupName,
      financeGroup,
      rawFinanceGroup: profile?.financeGroup || '',
      profileRemark: profile?.remark || '',
      rawProfileRemark: profile?.remark || '',
    })
  }
  return candidates
}

/**
 * 为企微仍停留在默认通用组（groupid=18）但在查询区间内有真实打卡记录的在职员工生成预警记录：
 * - 输出至汇总表（带明确 HR 调整考勤组提示及待核天数）
 * - 输出至异常待核表（列出区间内打卡天数、次数与最后打卡日期）
 */
export function buildFallbackGroupWarningRecords(params: {
  startDate: string
  endDate: string
  candidates: FallbackGroupCandidate[]
  punchesByUser: Map<string, number[]>
}): {
  employees: EmployeeAttendanceSummary[]
  anomalies: DailyAttendanceRow[]
} {
  const { startDate, endDate, candidates, punchesByUser } = params
  const employees: EmployeeAttendanceSummary[] = []
  const anomalies: DailyAttendanceRow[] = []

  for (const cand of candidates) {
    const rawPts = dedupePunches(punchesByUser.get(cand.userid) || [], 180)
    const inRangePts = rawPts.filter((t) => {
      const dt = unixToUtc8Parts(t).date
      return dt >= startDate && dt <= endDate
    })
    if (!inRangePts.length) continue

    const byDate = new Map<string, string[]>()
    for (const t of inRangePts) {
      const parts = unixToUtc8Parts(t)
      if (!byDate.has(parts.date)) byDate.set(parts.date, [])
      byDate.get(parts.date)!.push(parts.hms)
    }
    const punchedDates = [...byDate.keys()].sort()
    const punchedDayCount = punchedDates.length
    const totalPunchCount = inRangePts.length
    const latestDate = punchedDates[punchedDates.length - 1]!
    const latestPunches = (byDate.get(latestDate) || []).join(' / ')
    const warnRemark = `【预警】企微考勤组为默认通用组(${cand.groupid})，区间内有${punchedDayCount}天${totalPunchCount}次真实打卡，请HR调整企微考勤组后重算`
    const profileRemark = cand.profileRemark
      ? `${cand.profileRemark}；${warnRemark}`
      : warnRemark

    employees.push({
      userid: cand.userid,
      employeeCode: cand.employeeCode,
      name: cand.name,
      dept: cand.dept,
      groupid: cand.groupid,
      groupName: cand.groupName || `通用(${cand.groupid}-待分配)`,
      financeGroup: cand.financeGroup,
      rawFinanceGroup: cand.rawFinanceGroup ?? '',
      isExempt: false,
      profileRemark,
      rawProfileRemark: cand.rawProfileRemark ?? cand.profileRemark,
      calcMode: '企微规则',
      shouldAttendDays: 0,
      regularDays: 0,
      weekendOvertimeDays: 0,
      totalAttendDays: 0,
      attDays: 0,
      dayShiftDays: 0,
      nightShiftDays: 0,
      midShiftDays: 0,
      regularHours: 0,
      weekdayOvertimeHours: 0,
      weekendOvertimeHours: 0,
      holidayOvertimeHours: 0,
      overtimeHours: 0,
      rawStayHours: 0,
      nightAllowanceCount: 0,
      nightAllowanceMissCount: 0,
      lateCount: 0,
      lateMinutes: 0,
      late1to10Count: 0,
      lateOver10Count: 0,
      earlyCount: 0,
      earlyMinutes: 0,
      early1to10Count: 0,
      earlyOver10Count: 0,
      personalLeaveHours: 0,
      sickLeaveHours: 0,
      unpaidLeaveSummary: '',
      unpaidLeaveHours: 0,
      paidLeaveSummary: '',
      paidLeaveHours: 0,
      leaveSummary: '',
      leaveHours: 0,
      absentDays: 0,
      bukaCount: 0,
      anomalyDays: punchedDayCount,
    })

    anomalies.push({
      userid: cand.userid,
      employeeCode: cand.employeeCode,
      name: cand.name,
      dept: cand.dept,
      groupid: cand.groupid,
      groupName: cand.groupName || `通用(${cand.groupid}-待分配)`,
      financeGroup: cand.financeGroup,
      calcMode: '企微规则',
      date: latestDate,
      shiftType: '默认通用组预警',
      punchCount: totalPunchCount,
      punchesText: `${punchedDates[0]}~${latestDate}（末日：${latestPunches}）`,
      missingSlotsText: `请HR调整企微考勤组（当前为默认${cand.groupid}组，区间内有${punchedDayCount}天${totalPunchCount}次打卡）`,
      allPunches: [],
      rawHours: 0,
      regularHours: 0,
      weekdayOvertimeHours: 0,
      weekendOvertimeHours: 0,
      holidayOvertimeHours: 0,
      overtimeHours: 0,
      lateMinutes: 0,
      earlyMinutes: 0,
      absentDays: 0,
      nightAllowance: 0,
      nightAllowanceNote: '',
      leaveText: '',
      status: `考勤组未配置(默认${cand.groupid}组)`,
    })
  }

  return { employees, anomalies }
}

export async function calculateWecomAttendanceReport(
  pool: Pool = getMysqlPool(),
  query: WecomAttendanceQuery,
): Promise<WecomAttendanceReport> {
  const { startDate, endDate } = query
  const scope: AttendanceScope = query.scope || 'all'
  const filterFinanceGroup = String(query.financeGroup || '').trim()
  const keyword = String(query.keyword || '').trim().toLowerCase()
  const swapWeekend = query.swapWeekend !== false

  const token = await getWecomAppToken(pool)

  // 1. Parallel fetch: WeCom users, departments, checkin rules, and MySQL finance profiles
  const [usersRes, deptsRes, rulesRes, profileMap] = await Promise.all([
    getWecom(token, 'user/list', { department_id: '1', fetch_child: '1' }),
    getWecom(token, 'department/list'),
    postWecom(token, 'checkin/getcorpcheckinoption', {}),
    loadAttendanceProfiles(pool),
  ])

  const deptMap = new Map<number, string>()
  for (const d of deptsRes?.department || []) {
    deptMap.set(Number(d.id), String(d.name || '').trim())
  }
  const userMap = new Map<string, { name: string; dept: string; deptIds: number[]; active: boolean }>()
  for (const u of usersRes?.userlist || []) {
    const uid = String(u.userid || '').trim()
    const deptIds: number[] = Array.isArray(u.department) ? u.department.map(Number) : []
    const deptNames = deptIds.filter((id) => id !== 1).map((id) => deptMap.get(id) || '').filter(Boolean)
    userMap.set(uid, {
      name: String(u.name || uid).trim(),
      dept: deptNames.join('/') || '默认部门',
      deptIds,
      active: Number(u.status) === 1 && Number(u.enable) === 1,
    })
  }

  type TargetEmp = {
    userid: string
    employeeCode: string
    name: string
    dept: string
    groupid: number
    groupName: string
    financeGroup: string
    rawFinanceGroup: string
    isExempt: boolean
    isArchivedDeparted: boolean
    profileRemark: string
    rawProfileRemark: string
    calcMode: '车间工时' | '企微规则'
  }
  const targets: TargetEmp[] = []
  const seenUids = new Set<string>()
  const allOfficeSixDayEmps: Array<{ userid: string; groupid: number; isExempt?: boolean }> = []
  const seenOfficeSixDayUids = new Set<string>()
  const sortedGroups = [...(rulesRes?.group || [])].sort((a: any, b: any) => Number(a.groupid) - Number(b.groupid))
  for (const g of sortedGroups) {
    const gid = Number(g.groupid)
    if (gid === DEFAULT_FALLBACK_GROUP_ID) continue
    const isWs = WORKSHOP_GROUP_IDS.has(gid)
    const isGuard = GUARD_GROUP_IDS.has(gid)

    for (const rawUid of g?.range?.userid || []) {
      const uid = String(rawUid || '').trim()
      if (!uid) continue
      const u = userMap.get(uid)
      if (!u || !u.active) continue

      const profile = profileMap.get(uid)
      const isExempt = Boolean(profile?.isExempt)
      if (OFFICE_SIX_DAY_GROUP_IDS.has(gid) && !seenOfficeSixDayUids.has(uid)) {
        seenOfficeSixDayUids.add(uid)
        allOfficeSixDayEmps.push({ userid: uid, groupid: gid, isExempt })
      }

      if (scope === 'workshop' && !isWs) continue
      if (scope === 'guard' && !isGuard) continue
      if (scope === 'office' && (isWs || isGuard)) continue
      if (seenUids.has(uid)) continue

      const employeeCode = profile?.employeeCode || ''
      const rawFinanceGroup = profile?.financeGroup || ''
      const financeGroup = rawFinanceGroup || defaultFinanceGroupForWecomGroup(gid)
      const rawProfileRemark = profile?.remark || ''
      const profileRemark = rawProfileRemark

      if (filterFinanceGroup && financeGroup !== filterFinanceGroup) continue
      if (
        keyword
        && !u.name.toLowerCase().includes(keyword)
        && !u.dept.toLowerCase().includes(keyword)
        && !uid.toLowerCase().includes(keyword)
        && !employeeCode.toLowerCase().includes(keyword)
        && !financeGroup.toLowerCase().includes(keyword)
      ) {
        continue
      }

      seenUids.add(uid)
      targets.push({
        userid: uid,
        employeeCode,
        name: u.name,
        dept: u.dept,
        groupid: gid,
        groupName: String(g.groupname || `规则${gid}`),
        financeGroup,
        rawFinanceGroup,
        isExempt,
        isArchivedDeparted: false,
        profileRemark,
        rawProfileRemark,
        calcMode: isWs ? '车间工时' : '企微规则',
      })
    }
  }

  // 收集仍停留在默认通用组（groupid=18，含 party_id=["1"] 根部门兜底）的在职员工，后续核查区间内是否有真实打卡以输出预警
  const fallbackCandidates = resolveFallbackGroupCandidates({
    groups: sortedGroups,
    userMap,
    profileMap,
    scope,
    filterFinanceGroup,
    keyword,
  })

  // Merge archived departed staff (resigned & deleted from WeCom) who have records in [startDate, endDate]
  // 排除全部企微在职员工（含部门级规则、跨组调动、被筛选条件过滤及 18 组在职人员），杜绝把在职员工误当离职归档或重复输出
  const excludeForArchive = new Set<string>(seenUids)
  for (const [uid, u] of userMap.entries()) {
    if (u.active) excludeForArchive.add(uid)
  }
  const archivedDeparted = await loadArchivedDepartedAttendance(pool, {
    startDate,
    endDate,
    excludeUserIds: excludeForArchive,
  })
  const daydataByUser = new Map<string, any[]>()
  const wsPunchesByUser = new Map<string, number[]>()
  const officeRawByUserDate = new Map<string, OfficeRawPunchItem[]>()

  for (const dep of archivedDeparted) {
    const gid = dep.groupid
    const isWs = WORKSHOP_GROUP_IDS.has(gid)
    const isGuard = GUARD_GROUP_IDS.has(gid)
    if (scope === 'workshop' && !isWs) continue
    if (scope === 'guard' && !isGuard) continue
    if (scope === 'office' && (isWs || isGuard)) continue

    const profile = profileMap.get(dep.userid)
    const employeeCode = profile?.employeeCode || ''
    const rawFinanceGroup = profile?.financeGroup || ''
    const financeGroup = rawFinanceGroup || defaultFinanceGroupForWecomGroup(gid)
    const isExempt = Boolean(profile?.isExempt)
    const rawProfileRemark = profile?.remark || ''
    const profileRemark = rawProfileRemark
      ? (rawProfileRemark.includes('离职归档') ? rawProfileRemark : `${rawProfileRemark}；离职归档`)
      : '离职归档'
    const empName = profile?.employeeName || dep.employeeName || dep.userid
    const dept = dep.dept || '默认部门'

    if (filterFinanceGroup && financeGroup !== filterFinanceGroup) continue
    if (
      keyword
      && !empName.toLowerCase().includes(keyword)
      && !dept.toLowerCase().includes(keyword)
      && !dep.userid.toLowerCase().includes(keyword)
      && !employeeCode.toLowerCase().includes(keyword)
      && !financeGroup.toLowerCase().includes(keyword)
    ) {
      continue
    }

    seenUids.add(dep.userid)
    targets.push({
      userid: dep.userid,
      employeeCode,
      name: empName,
      dept,
      groupid: gid,
      groupName: dep.groupName,
      financeGroup,
      rawFinanceGroup,
      isExempt,
      isArchivedDeparted: true,
      profileRemark,
      rawProfileRemark,
      calcMode: isWs ? '车间工时' : '企微规则',
    })
    daydataByUser.set(dep.userid, dep.daydata)
    wsPunchesByUser.set(dep.userid, dep.wsPunches)
    for (const [dt, list] of dep.officeRawByDate.entries()) {
      officeRawByUserDate.set(`${dep.userid}|${dt}`, list)
    }
  }

  if (!targets.length && !fallbackCandidates.length) {
    return {
      meta: { startDate, endDate, scope, generatedAt: new Date().toISOString(), totalEmployees: 0 },
      summary: {
        employeeCount: 0,
        workshopCount: 0,
        officeCount: 0,
        totalRegularHours: 0,
        totalWeekdayOvertimeHours: 0,
        totalWeekendOvertimeHours: 0,
        totalHolidayOvertimeHours: 0,
        totalOvertimeHours: 0,
        totalNightAllowanceCount: 0,
        totalNightAllowanceMissCount: 0,
        totalLeaveCount: 0,
        totalBukaCount: 0,
        totalAbsentDays: 0,
        totalAnomalyDays: 0,
      },
      employees: [],
      dailyDetails: [],
      anomalies: [],
    }
  }

  const chunks = splitDateChunks(startDate, endDate, 28)
  const liveTargets = targets.filter((t) => !t.isArchivedDeparted)
  const hasOfficeSixDayTarget = targets.some((t) => OFFICE_SIX_DAY_GROUP_IDS.has(t.groupid))
  const daydataUidSet = new Set(liveTargets.map((t) => t.userid))
  if (hasOfficeSixDayTarget) {
    for (const emp of allOfficeSixDayEmps) {
      daydataUidSet.add(emp.userid)
    }
  }
  const allUids = Array.from(daydataUidSet)
  const wsUids = liveTargets
    .filter((t) => t.calcMode === '车间工时' || t.financeGroup === '保安' || GUARD_GROUP_IDS.has(t.groupid))
    .map((t) => t.userid)
  const officeUids = liveTargets
    .filter((t) => t.calcMode === '企微规则' && t.financeGroup !== '保安' && !GUARD_GROUP_IDS.has(t.groupid))
    .map((t) => t.userid)
  const fallbackUids = fallbackCandidates.filter((c) => !seenUids.has(c.userid)).map((c) => c.userid)
  const fallbackPunchesByUser = new Map<string, number[]>()

  // 2 & 3. Fetch WeCom daydata (ALL live targets + office six-day population when needed) & raw punches in parallel

  const tasks: Array<() => Promise<void>> = []
  for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
    const chunk = chunks[chunkIdx]!
    const st = parseYmdToUtc8Start(chunk.start)
    const et = parseYmdToUtc8End(chunk.end)
    for (let i = 0; i < allUids.length; i += BATCH_USERS) {
      const batch = allUids.slice(i, i + BATCH_USERS)
      tasks.push(async () => {
        const res = await postWecom(token, 'checkin/getcheckin_daydata', {
          starttime: st,
          endtime: et,
          useridlist: batch,
        })
        for (const item of res?.datas || []) {
          const uid = String(item?.base_info?.acctid || '').trim()
          if (!uid) continue
          if (!daydataByUser.has(uid)) daydataByUser.set(uid, [])
          daydataByUser.get(uid)!.push(item)
        }
      })
    }
    if (wsUids.length) {
      // 首段完整回看前一日（st - 24h），确保前日白班/中班自然完整聚类，避免 12:00 拦腰截断残留 17:xx 末卡误吸次日早卡
      const stRaw = chunkIdx === 0 ? st - 24 * 3600 : st
      const etRaw = et + 12 * 3600
      for (let i = 0; i < wsUids.length; i += BATCH_USERS) {
        const batch = wsUids.slice(i, i + BATCH_USERS)
        tasks.push(async () => {
          const res = await postWecom(token, 'checkin/getcheckindata', {
            opencheckindatatype: 3,
            starttime: stRaw,
            endtime: etRaw,
            useridlist: batch,
          })
          for (const r of res?.checkindata || []) {
            if (r?.exception_type === '未打卡' || !r?.checkin_time) continue
            const uid = String(r.userid || '').trim()
            if (!uid) continue
            if (!wsPunchesByUser.has(uid)) wsPunchesByUser.set(uid, [])
            wsPunchesByUser.get(uid)!.push(Number(r.checkin_time))
          }
        })
      }
    }
    if (officeUids.length) {
      for (let i = 0; i < officeUids.length; i += BATCH_USERS) {
        const batch = officeUids.slice(i, i + BATCH_USERS)
        tasks.push(async () => {
          const res = await postWecom(token, 'checkin/getcheckindata', {
            opencheckindatatype: 3,
            starttime: st,
            endtime: et,
            useridlist: batch,
          })
          for (const r of res?.checkindata || []) {
            const uid = String(r?.userid || '').trim()
            const refTs = Number(r?.sch_checkin_time || r?.checkin_time || 0)
            if (!uid || !refTs) continue
            const dt = unixToUtc8Parts(refTs).date
            const key = `${uid}|${dt}`
            if (!officeRawByUserDate.has(key)) officeRawByUserDate.set(key, [])
            officeRawByUserDate.get(key)!.push({
              checkin_type: r?.checkin_type,
              exception_type: r?.exception_type,
              checkin_time: Number(r?.checkin_time || 0),
              sch_checkin_time: Number(r?.sch_checkin_time || 0),
              notes: String(r?.notes || '').trim(),
            })
          }
        })
      }
    }
    if (fallbackUids.length) {
      for (let i = 0; i < fallbackUids.length; i += BATCH_USERS) {
        const batch = fallbackUids.slice(i, i + BATCH_USERS)
        tasks.push(async () => {
          const res = await postWecom(token, 'checkin/getcheckindata', {
            opencheckindatatype: 3,
            starttime: st,
            endtime: et,
            useridlist: batch,
          })
          for (const r of res?.checkindata || []) {
            if (r?.exception_type === '未打卡' || !r?.checkin_time) continue
            const uid = String(r?.userid || '').trim()
            if (!uid) continue
            if (!fallbackPunchesByUser.has(uid)) fallbackPunchesByUser.set(uid, [])
            fallbackPunchesByUser.get(uid)!.push(Number(r.checkin_time))
          }
        })
      }
    }
  }

  const MAX_CONCURRENCY = 6
  let cursor = 0
  const workers = Array.from({ length: Math.min(MAX_CONCURRENCY, tasks.length) }, async () => {
    while (cursor < tasks.length) {
      const idx = cursor++
      await tasks[idx]!()
    }
  })
  await Promise.all(workers)

  // 4. Assemble per-employee summary & daily details
  const employees: EmployeeAttendanceSummary[] = []
  const dailyDetails: DailyAttendanceRow[] = []
  const anomalies: DailyAttendanceRow[] = []

  const todaySec = Math.floor(Date.now() / 1000)
  const todayYmd = unixToUtc8Parts(todaySec).date
  const yesterdayYmd = unixToUtc8Parts(todaySec - 86400).date
  const includesToday = startDate <= todayYmd && endDate >= todayYmd
  const completedEndDate = includesToday ? yesterdayYmd : endDate

  const fiveDayCount = countExpectedWorkdays(startDate, endDate, 'five_day')
  const sixDayCount = countExpectedWorkdays(startDate, endDate, 'six_day')
  const completedFiveDayCount = completedEndDate >= startDate ? countExpectedWorkdays(startDate, completedEndDate, 'five_day') : 0
  const officePopForAutoOff = hasOfficeSixDayTarget
    ? [
        ...allOfficeSixDayEmps,
        ...targets.filter((t) => t.isArchivedDeparted && OFFICE_SIX_DAY_GROUP_IDS.has(t.groupid)),
      ]
    : targets
  const autoOffSaturdays = detectTemporaryOffSaturdays({
    startDate,
    endDate,
    officeEmployees: officePopForAutoOff,
    daydataByUser,
  })
  const exemptOffSaturdays = detectExemptOffSaturdays({
    startDate,
    endDate,
    officeEmployees: officePopForAutoOff,
    daydataByUser,
    autoOffSaturdays,
  })

  for (const emp of targets) {
    const userDays = daydataByUser.get(emp.userid) || []
    const dayDivisor = resolveDayDivisor(emp.financeGroup, emp.groupid)
    const isGuard = emp.financeGroup === '保安' || GUARD_GROUP_IDS.has(emp.groupid)

    // Build per-day sp_items (leaves + trip/out + buka) map from WeCom daydata
    const spByDate = new Map<string, { texts: string[]; leaveHours: number; unpaidHours: number; paidHours: number; annualLeaveHours: number; compLeaveHours: number; tripOutHours: number; outHours: number; bukaCount: number; explicitAbsentHours: number }>()
    const unpaidLeaveTotals = new Map<string, { hours: number; count: number }>()
    const paidLeaveTotals = new Map<string, { hours: number; count: number }>()
    let empPersonalLeaveHours = 0
    let empSickLeaveHours = 0
    let empUnpaidLeaveHours = 0
    let empPaidLeaveHours = 0
    let empExplicitAbsentHours = 0
    let empBukaCount = 0

    for (const d of userDays) {
      const dTs = Number(d?.base_info?.date || 0)
      if (!dTs) continue
      const ymd = unixToUtc8Parts(dTs).date
      if (ymd < startDate || ymd > endDate) continue
      const spList = Array.isArray(d?.sp_items) ? d.sp_items : []
      const texts: string[] = []
      let lh = 0
      let ulh = 0
      let plh = 0
      let alh = 0
      let clh = 0
      let toh = 0
      let oh = 0
      let bc = 0
      let absH = 0
      for (const sp of spList) {
        const parsed = formatSpItemDuration(sp, dayDivisor)
        if (!parsed.text) continue
        texts.push(parsed.text)
        if (parsed.isTripOrOut) {
          toh += parsed.tripOutHours
          if (parsed.isOut) oh += parsed.tripOutHours
        }
        if (parsed.isLeave) {
          lh += parsed.hours
          const spName = String(sp?.name || '请假').trim()
          const targetMap = parsed.isUnpaid ? unpaidLeaveTotals : paidLeaveTotals
          if (parsed.isUnpaid) {
            ulh += parsed.hours
            empUnpaidLeaveHours += parsed.hours
            if (spName.includes('事假')) empPersonalLeaveHours += parsed.hours
            else if (spName.includes('病假')) empSickLeaveHours += parsed.hours
            else if (spName.includes('旷工')) {
              absH += parsed.hours
              empExplicitAbsentHours += parsed.hours
            }
          } else {
            plh += parsed.hours
            empPaidLeaveHours += parsed.hours
            if (parsed.isAnnualLeave) alh += parsed.hours
            else if (spName.includes('调休')) clh += parsed.hours
          }
          const entry = targetMap.get(spName) || { hours: 0, count: 0 }
          entry.hours += parsed.hours
          entry.count += Number(sp?.count || 1)
          targetMap.set(spName, entry)
        }
        if (parsed.isBuka) {
          const c = Number(sp?.count || 1)
          bc += c
          empBukaCount += c
        }
      }
      if (texts.length) {
        spByDate.set(ymd, {
          texts,
          leaveHours: round2(lh),
          unpaidHours: round2(ulh),
          paidHours: round2(plh),
          annualLeaveHours: round2(alh),
          compLeaveHours: round2(clh),
          tripOutHours: round2(toh),
          outHours: round2(oh),
          bukaCount: bc,
          explicitAbsentHours: round2(absH),
        })
      }
    }

    const fmtLeaveMap = (m: Map<string, { hours: number; count: number }>) => {
      const parts: string[] = []
      for (const [spName, info] of m.entries()) {
        parts.push(info.hours > 0 ? `${spName}${round2(info.hours)}h` : `${spName}${info.count}次`)
      }
      return parts.join('、')
    }
    const unpaidLeaveSummary = fmtLeaveMap(unpaidLeaveTotals)
    const paidLeaveSummary = fmtLeaveMap(paidLeaveTotals)
    const leaveSummary = [unpaidLeaveSummary, paidLeaveSummary].filter(Boolean).join('、')
    const empLeaveHours = round2(empUnpaidLeaveHours + empPaidLeaveHours)

    if (emp.isExempt) {
      // 免打卡人员：按应出勤工作日直接计满勤，不计缺卡/旷工/异常
      const isHourlyOrPiece = emp.financeGroup === '时薪' || emp.financeGroup === '计件'
      const exemptWorkDates: string[] = []
      if (emp.calcMode === '企微规则' && !isGuard && userDays.length) {
        const sortedDays = [...userDays].sort((a, b) => Number(a?.base_info?.date || 0) - Number(b?.base_info?.date || 0))
        for (const d of sortedDays) {
          const dTs = Number(d?.base_info?.date || 0)
          if (!dTs) continue
          const ymd = unixToUtc8Parts(dTs).date
          if (ymd < startDate || ymd > endDate) continue
          const dayType = Number(d?.base_info?.day_type ?? 0)
          if (dayType === 0 && !STATUTORY_HOLIDAYS.has(ymd)) {
            if (OFFICE_SIX_DAY_GROUP_IDS.has(emp.groupid) && exemptOffSaturdays.has(ymd)) {
              continue
            }
            exemptWorkDates.push(ymd)
          }
        }
      } else {
        const policy: CalendarWorkPolicy = isGuard ? 'seven_day' : isHourlyOrPiece ? 'five_day' : 'six_day'
        let curTs = parseYmdToUtc8Start(startDate)
        const endTs = parseYmdToUtc8Start(endDate)
        while (curTs <= endTs) {
          const ymd = unixToUtc8Parts(curTs).date
          if (classifyCalendarDay(ymd, policy) === 'workday') {
            if (OFFICE_SIX_DAY_GROUP_IDS.has(emp.groupid) && exemptOffSaturdays.has(ymd)) {
              curTs += 86400
              continue
            }
            exemptWorkDates.push(ymd)
          }
          curTs += 86400
        }
      }

      const shouldAttendDays = exemptWorkDates.length
      const regHours = round2(shouldAttendDays * dayDivisor)
      for (const ymd of exemptWorkDates) {
        const spDay = spByDate.get(ymd)
        dailyDetails.push({
          userid: emp.userid,
          employeeCode: emp.employeeCode,
          name: emp.name,
          dept: emp.dept,
          groupid: emp.groupid,
          groupName: emp.groupName,
          financeGroup: emp.financeGroup,
          calcMode: emp.calcMode,
          date: ymd,
          shiftType: '免打卡',
          punchCount: 0,
          punchesText: '免打卡',
          missingSlotsText: '',
          allPunches: [],
          rawHours: dayDivisor,
          regularHours: dayDivisor,
          weekdayOvertimeHours: 0,
          weekendOvertimeHours: 0,
          holidayOvertimeHours: 0,
          overtimeHours: 0,
          lateMinutes: 0,
          earlyMinutes: 0,
          absentDays: 0,
          nightAllowance: 0,
          nightAllowanceNote: '',
          leaveText: spDay ? spDay.texts.join('、') : '',
          status: '免打卡',
        })
      }

      employees.push({
        userid: emp.userid,
        employeeCode: emp.employeeCode,
        name: emp.name,
        dept: emp.dept,
        groupid: emp.groupid,
        groupName: emp.groupName,
        financeGroup: emp.financeGroup,
        rawFinanceGroup: emp.rawFinanceGroup,
        isExempt: true,
        profileRemark: emp.profileRemark,
        rawProfileRemark: emp.rawProfileRemark,
        calcMode: emp.calcMode,
        shouldAttendDays,
        regularDays: shouldAttendDays,
        weekendOvertimeDays: 0,
        totalAttendDays: shouldAttendDays,
        attDays: shouldAttendDays,
        dayShiftDays: shouldAttendDays,
        nightShiftDays: 0,
        midShiftDays: 0,
        regularHours: regHours,
        weekdayOvertimeHours: 0,
        weekendOvertimeHours: 0,
        holidayOvertimeHours: 0,
        overtimeHours: 0,
        rawStayHours: regHours,
        nightAllowanceCount: 0,
        nightAllowanceMissCount: 0,
        lateCount: 0,
        lateMinutes: 0,
        late1to10Count: 0,
        lateOver10Count: 0,
        earlyCount: 0,
        earlyMinutes: 0,
        early1to10Count: 0,
        earlyOver10Count: 0,
        personalLeaveHours: round2(empPersonalLeaveHours),
        sickLeaveHours: round2(empSickLeaveHours),
        unpaidLeaveSummary,
        unpaidLeaveHours: round2(empUnpaidLeaveHours),
        paidLeaveSummary,
        paidLeaveHours: round2(empPaidLeaveHours),
        leaveSummary,
        leaveHours: empLeaveHours,
        absentDays: 0,
        bukaCount: empBukaCount,
        anomalyDays: 0,
      })
    } else if (emp.calcMode === '车间工时') {
      const isHourlyOrPiece = emp.financeGroup === '时薪' || emp.financeGroup === '计件'
      const expectedDays = isHourlyOrPiece ? fiveDayCount : sixDayCount
      const pts = dedupePunches(wsPunchesByUser.get(emp.userid) || [])
      const shifts = clusterWorkshopShifts(pts, startDate)

      let dayShiftDays = 0
      let nightShiftDays = 0
      let midShiftDays = 0
      let regSum = 0
      let completedRegSum = 0
      let wkdayOtSum = 0
      let wkndOtSum = 0
      let holOtSum = 0
      let rawSum = 0
      let nightAllowSum = 0
      let nightMissSum = 0
      let lateCount = 0
      let lateMinutes = 0
      let late1to10Count = 0
      let lateOver10Count = 0
      let earlyCount = 0
      let earlyMinutes = 0
      let early1to10Count = 0
      let earlyOver10Count = 0
      let anomalyDays = 0
      let absentDays = round2(empExplicitAbsentHours / dayDivisor)
      const coveredDates = new Set<string>()
      const appliedSpDates = new Set<string>()
      const shiftAttendEntries: Array<{ date: string; shiftType: string; regularHours: number; weekendOvertimeHours: number }> = []

      for (const spts of shifts) {
        const prelimDate = unixToUtc8Parts(spts[0]!).date
        const spDay = spByDate.get(prelimDate)
        const analyzed = analyzeWorkshopShift(emp.groupid, spts, {
          financeGroup: emp.financeGroup,
          hasApprovedLeave: Boolean(spDay && (spDay.leaveHours > 0 || spDay.tripOutHours > 0)),
        })
        if (analyzed.date < startDate || analyzed.date > endDate) continue
        coveredDates.add(analyzed.date)

        const isFirstSpForDate = !appliedSpDates.has(analyzed.date)
        if (spDay) appliedSpDates.add(analyzed.date)

        const tripOutH = isFirstSpForDate ? (spDay?.tripOutHours || 0) : 0
        const annualLeaveH = isFirstSpForDate ? (spDay?.annualLeaveHours || 0) : 0
        const creditedDutyH = round2(tripOutH + annualLeaveH)
        const effRegularHours = analyzed.dayKind === 'workday' && creditedDutyH > 0
          ? round2(Math.min(dayDivisor, analyzed.regularHours + creditedDutyH))
          : analyzed.regularHours
        const approvalResolution = resolveWorkshopShiftApprovalStatus({
          status: analyzed.status,
          creditedDutyHours: creditedDutyH,
          bukaCount: isFirstSpForDate ? (spDay?.bukaCount || 0) : 0,
          leaveHours: isFirstSpForDate ? (spDay?.leaveHours || 0) : 0,
        })
        const effStatus = approvalResolution.status

        if (analyzed.shiftType === '白班') dayShiftDays += 1
        else if (analyzed.shiftType === '夜班') nightShiftDays += 1
        else if (analyzed.shiftType === '中班') midShiftDays += 1

        regSum += effRegularHours
        if (analyzed.date <= completedEndDate) completedRegSum += effRegularHours
        wkdayOtSum += analyzed.weekdayOvertimeHours
        wkndOtSum += analyzed.weekendOvertimeHours
        holOtSum += analyzed.holidayOvertimeHours
        shiftAttendEntries.push({
          date: analyzed.date,
          shiftType: analyzed.shiftType,
          regularHours: effRegularHours,
          weekendOvertimeHours: analyzed.weekendOvertimeHours,
        })
        rawSum += analyzed.rawHours
        nightAllowSum += analyzed.nightAllowance
        if (analyzed.shiftType === '夜班' && analyzed.nightAllowance === 0) nightMissSum += 1
        if (analyzed.lateMinutes > 0) {
          lateCount += 1
          lateMinutes += analyzed.lateMinutes
          late1to10Count += analyzed.late1to10Count
          lateOver10Count += analyzed.lateOver10Count
        }
        if (analyzed.earlyMinutes > 0) {
          earlyCount += 1
          earlyMinutes += analyzed.earlyMinutes
          early1to10Count += analyzed.early1to10Count
          earlyOver10Count += analyzed.earlyOver10Count
        }
        if (approvalResolution.isAnomaly) anomalyDays += 1

        const row: DailyAttendanceRow = {
          userid: emp.userid,
          employeeCode: emp.employeeCode,
          name: emp.name,
          dept: emp.dept,
          groupid: emp.groupid,
          groupName: emp.groupName,
          financeGroup: emp.financeGroup,
          calcMode: emp.calcMode,
          date: analyzed.date,
          shiftType: analyzed.dayKind === 'holiday'
            ? `${analyzed.shiftType}(节假)`
            : analyzed.dayKind === 'weekend'
              ? `${analyzed.shiftType}(周末)`
              : analyzed.shiftType,
          punchCount: analyzed.punchCount,
          punchesText: analyzed.punchesText,
          missingSlotsText: approvalResolution.clearMissingSlots ? '' : analyzed.missingSlotsText,
          allPunches: analyzed.allPunches,
          rawHours: analyzed.rawHours,
          regularHours: effRegularHours,
          weekdayOvertimeHours: analyzed.weekdayOvertimeHours,
          weekendOvertimeHours: analyzed.weekendOvertimeHours,
          holidayOvertimeHours: analyzed.holidayOvertimeHours,
          overtimeHours: analyzed.overtimeHours,
          lateMinutes: analyzed.lateMinutes,
          earlyMinutes: analyzed.earlyMinutes,
          absentDays: isFirstSpForDate && spDay?.explicitAbsentHours ? round2(spDay.explicitAbsentHours / dayDivisor) : 0,
          nightAllowance: analyzed.nightAllowance,
          nightAllowanceNote: analyzed.nightAllowanceNote,
          leaveText: spDay ? spDay.texts.join('、') : '',
          status: effStatus,
        }
        dailyDetails.push(row)
        if (approvalResolution.isAnomaly) anomalies.push(row)
      }

      for (const [ymd, spDay] of spByDate.entries()) {
        if (coveredDates.has(ymd)) continue
        const wsPolicy: CalendarWorkPolicy = isHourlyOrPiece ? 'five_day' : 'six_day'
        const creditedDutyH = round2(spDay.tripOutHours + spDay.annualLeaveHours)
        const isDutyWorkday = creditedDutyH > 0 && classifyCalendarDay(ymd, wsPolicy) === 'workday'
        const creditedRegH = isDutyWorkday ? round2(Math.min(dayDivisor, creditedDutyH)) : 0
        if (isDutyWorkday) {
          regSum += creditedRegH
          if (ymd <= completedEndDate) completedRegSum += creditedRegH
          dayShiftDays += 1
          shiftAttendEntries.push({
            date: ymd,
            shiftType: spDay.tripOutHours > 0 ? '出差/外出' : '年假',
            regularHours: creditedRegH,
            weekendOvertimeHours: 0,
          })
        }
        dailyDetails.push({
          userid: emp.userid,
          employeeCode: emp.employeeCode,
          name: emp.name,
          dept: emp.dept,
          groupid: emp.groupid,
          groupName: emp.groupName,
          financeGroup: emp.financeGroup,
          calcMode: emp.calcMode,
          date: ymd,
          shiftType: isDutyWorkday ? (spDay.tripOutHours > 0 ? '出差/外出' : '年假') : '请假/审批',
          punchCount: 0,
          punchesText: '',
          missingSlotsText: '',
          allPunches: [],
          rawHours: 0,
          regularHours: creditedRegH,
          weekdayOvertimeHours: 0,
          weekendOvertimeHours: 0,
          holidayOvertimeHours: 0,
          overtimeHours: 0,
          lateMinutes: 0,
          earlyMinutes: 0,
          absentDays: spDay.explicitAbsentHours ? round2(spDay.explicitAbsentHours / dayDivisor) : 0,
          nightAllowance: 0,
          nightAllowanceNote: '',
          leaveText: spDay.texts.join('、'),
          status: isDutyWorkday ? '正常' : '请假',
        })
      }

      const swapped = applyHourlyWeekendSwap({
        financeGroup: emp.financeGroup,
        shouldAttendDays: includesToday ? completedFiveDayCount : expectedDays,
        regularHours: regSum,
        regularHoursForDeficit: includesToday ? completedRegSum : regSum,
        weekdayOvertimeHours: wkdayOtSum,
        weekendOvertimeHours: wkndOtSum,
        dayDivisor,
        swapWeekend: swapWeekend && !emp.isArchivedDeparted,
      })
      regSum = swapped.regularHours
      wkdayOtSum = swapped.weekdayOvertimeHours
      wkndOtSum = swapped.weekendOvertimeHours

      const regularDays = round2(regSum / dayDivisor)
      const weekendOvertimeDays = round2(wkndOtSum / dayDivisor)
      const totalAttendDays = isHourlyOrPiece
        ? computeCappedTotalAttendDays(shiftAttendEntries, dayDivisor)
        : round2(regularDays + weekendOvertimeDays)
      const totalOtHours = round2(wkdayOtSum + wkndOtSum + holOtSum)
      absentDays = round2(absentDays)

      employees.push({
        userid: emp.userid,
        employeeCode: emp.employeeCode,
        name: emp.name,
        dept: emp.dept,
        groupid: emp.groupid,
        groupName: emp.groupName,
        financeGroup: emp.financeGroup,
        rawFinanceGroup: emp.rawFinanceGroup,
        isExempt: false,
        profileRemark: emp.profileRemark,
        rawProfileRemark: emp.rawProfileRemark,
        calcMode: emp.calcMode,
        shouldAttendDays: expectedDays,
        regularDays,
        weekendOvertimeDays,
        totalAttendDays,
        attDays: totalAttendDays,
        dayShiftDays,
        nightShiftDays,
        midShiftDays,
        regularHours: round2(regSum),
        weekdayOvertimeHours: round2(wkdayOtSum),
        weekendOvertimeHours: round2(wkndOtSum),
        holidayOvertimeHours: round2(holOtSum),
        overtimeHours: totalOtHours,
        rawStayHours: round2(rawSum),
        nightAllowanceCount: nightAllowSum,
        nightAllowanceMissCount: nightMissSum,
        lateCount,
        lateMinutes,
        late1to10Count,
        lateOver10Count,
        earlyCount,
        earlyMinutes,
        early1to10Count,
        earlyOver10Count,
        personalLeaveHours: round2(empPersonalLeaveHours),
        sickLeaveHours: round2(empSickLeaveHours),
        unpaidLeaveSummary,
        unpaidLeaveHours: round2(empUnpaidLeaveHours),
        paidLeaveSummary,
        paidLeaveHours: round2(empPaidLeaveHours),
        leaveSummary,
        leaveHours: empLeaveHours,
        absentDays,
        bukaCount: empBukaCount,
        anomalyDays,
      })
    } else if (isGuard) {
      // 保安（自由上下班，不计加班，12h=1天，6h半班/转班=0.5天，白转夜18h=1.5天）
      const rawPts = wsPunchesByUser.get(emp.userid) || []
      const shifts = clusterGuardShifts(rawPts, startDate)

      let dayShiftDays = 0
      let nightShiftDays = 0
      let midShiftDays = 0
      let regSum = 0
      let rawSum = 0
      let nightAllowSum = 0
      let absentDays = round2(empExplicitAbsentHours / dayDivisor)
      let anomalyDays = 0
      const coveredDates = new Set<string>()
      const appliedSpDates = new Set<string>()

      for (const spts of shifts) {
        const analyzed = analyzeGuardShift(spts)
        if (analyzed.date < startDate || analyzed.date > endDate) continue
        coveredDates.add(analyzed.date)
        const spDay = spByDate.get(analyzed.date)
        const isFirstSpForDate = !appliedSpDates.has(analyzed.date)
        if (spDay) appliedSpDates.add(analyzed.date)

        if (analyzed.shiftType === '保安白班') dayShiftDays += 1
        else if (analyzed.shiftType === '保安夜班') nightShiftDays += 1
        else midShiftDays += 1

        regSum += analyzed.regularHours
        rawSum += analyzed.rawHours
        nightAllowSum += analyzed.nightAllowance
        const isAnom = analyzed.status !== '正常' && !spDay
        if (isAnom) anomalyDays += 1
        const dayAbsent = isFirstSpForDate && spDay?.explicitAbsentHours ? round2(spDay.explicitAbsentHours / dayDivisor) : 0

        const row: DailyAttendanceRow = {
          userid: emp.userid,
          employeeCode: emp.employeeCode,
          name: emp.name,
          dept: emp.dept,
          groupid: emp.groupid,
          groupName: emp.groupName,
          financeGroup: emp.financeGroup,
          calcMode: emp.calcMode,
          date: analyzed.date,
          shiftType: analyzed.shiftType,
          punchCount: analyzed.punchCount,
          punchesText: analyzed.punchesText,
          missingSlotsText: analyzed.status.includes('漏卡') ? '漏打下班/上班卡' : '',
          allPunches: analyzed.allPunches,
          rawHours: analyzed.rawHours,
          regularHours: analyzed.regularHours,
          weekdayOvertimeHours: 0,
          weekendOvertimeHours: 0,
          holidayOvertimeHours: 0,
          overtimeHours: 0,
          lateMinutes: 0,
          earlyMinutes: 0,
          absentDays: dayAbsent,
          nightAllowance: analyzed.nightAllowance,
          nightAllowanceNote: analyzed.nightAllowanceNote,
          leaveText: spDay ? spDay.texts.join('、') : '',
          status: spDay && analyzed.status !== '正常' ? `${analyzed.status}(有审批)` : analyzed.status,
        }
        dailyDetails.push(row)
        if (isAnom) anomalies.push(row)
      }

      for (const [ymd, spDay] of spByDate.entries()) {
        if (coveredDates.has(ymd)) continue
        dailyDetails.push({
          userid: emp.userid,
          employeeCode: emp.employeeCode,
          name: emp.name,
          dept: emp.dept,
          groupid: emp.groupid,
          groupName: emp.groupName,
          financeGroup: emp.financeGroup,
          calcMode: emp.calcMode,
          date: ymd,
          shiftType: '请假/审批',
          punchCount: 0,
          punchesText: '',
          missingSlotsText: '',
          allPunches: [],
          rawHours: 0,
          regularHours: 0,
          weekdayOvertimeHours: 0,
          weekendOvertimeHours: 0,
          holidayOvertimeHours: 0,
          overtimeHours: 0,
          lateMinutes: 0,
          earlyMinutes: 0,
          absentDays: spDay.explicitAbsentHours ? round2(spDay.explicitAbsentHours / dayDivisor) : 0,
          nightAllowance: 0,
          nightAllowanceNote: '',
          leaveText: spDay.texts.join('、'),
          status: '请假',
        })
      }

      const regularDays = round2(regSum / dayDivisor)
      const expectedDays = countExpectedWorkdays(startDate, endDate, 'seven_day')
      employees.push({
        userid: emp.userid,
        employeeCode: emp.employeeCode,
        name: emp.name,
        dept: emp.dept,
        groupid: emp.groupid,
        groupName: emp.groupName,
        financeGroup: emp.financeGroup,
        rawFinanceGroup: emp.rawFinanceGroup,
        isExempt: false,
        profileRemark: emp.profileRemark,
        rawProfileRemark: emp.rawProfileRemark,
        calcMode: emp.calcMode,
        shouldAttendDays: expectedDays,
        regularDays,
        weekendOvertimeDays: 0,
        totalAttendDays: regularDays,
        attDays: regularDays,
        dayShiftDays,
        nightShiftDays,
        midShiftDays,
        regularHours: round2(regSum),
        weekdayOvertimeHours: 0,
        weekendOvertimeHours: 0,
        holidayOvertimeHours: 0,
        overtimeHours: 0,
        rawStayHours: round2(rawSum),
        nightAllowanceCount: nightAllowSum,
        nightAllowanceMissCount: 0,
        lateCount: 0,
        lateMinutes: 0,
        late1to10Count: 0,
        lateOver10Count: 0,
        earlyCount: 0,
        earlyMinutes: 0,
        early1to10Count: 0,
        earlyOver10Count: 0,
        personalLeaveHours: round2(empPersonalLeaveHours),
        sickLeaveHours: round2(empSickLeaveHours),
        unpaidLeaveSummary,
        unpaidLeaveHours: round2(empUnpaidLeaveHours),
        paidLeaveSummary,
        paidLeaveHours: round2(empPaidLeaveHours),
        leaveSummary,
        leaveHours: empLeaveHours,
        absentDays: round2(absentDays),
        bukaCount: empBukaCount,
        anomalyDays,
      })
    } else {
      // 办公室固定班 / 自由班 / 厨房食堂
      const isHourlyOrPiece = emp.financeGroup === '时薪' || emp.financeGroup === '计件'
      let shouldAttendDays = 0
      let completedShouldAttendDays = 0
      let dayAttendCount = 0
      let regSum = 0
      let completedRegSum = 0
      const dailyRegHoursList: number[] = []
      const officeDailyAttendByDate = new Map<string, { regularHours: number; weekendOvertimeHours: number }>()
      let wkdayOtSum = 0
      let wkndOtSum = 0
      let holOtSum = 0
      let rawSum = 0
      let nightAllowSum = 0
      let lateCount = 0
      let lateMinutes = 0
      let late1to10Count = 0
      let lateOver10Count = 0
      let earlyCount = 0
      let earlyMinutes = 0
      let early1to10Count = 0
      let earlyOver10Count = 0
      let absentDays = 0
      let anomalyDays = 0

      const sortedDays = [...userDays].sort((a, b) => Number(a?.base_info?.date || 0) - Number(b?.base_info?.date || 0))
      for (const d of sortedDays) {
        const dTs = Number(d?.base_info?.date || 0)
        if (!dTs) continue
        const ymd = unixToUtc8Parts(dTs).date
        if (ymd < startDate || ymd > endDate) continue

        const rawDayType = Number(d?.base_info?.day_type ?? 0) // 0=工作日, 1=休息日
        const historicalRuleGroupId = Number(d?.base_info?.rule_info?.groupid || 0)
        const sumInfo = d?.summary_info || {}
        const checkinCount = Number(sumInfo.checkin_count || 0)
        const origRawWorkH = round2(Number(sumInfo.regular_work_sec || 0) / 3600)
        const origStdWorkH = round2(Number(sumInfo.standard_work_sec || 0) / 3600)
        const dayRawPunches = officeRawByUserDate.get(`${emp.userid}|${ymd}`) || []

        const legacyFix = reconcileKitchenCanteenLegacyRule({
          ymd,
          empGroupId: emp.groupid,
          historicalRuleGroupId,
          dayType: rawDayType,
          exceptionInfos: d?.exception_infos || [],
          rawPunches: dayRawPunches,
          rawWorkH: origRawWorkH,
          stdWorkH: origStdWorkH,
        })

        const officeLegacyFix = !legacyFix.reconciled
          ? reconcileOfficeLegacySixPunchRule({
              ymd,
              empGroupId: emp.groupid,
              historicalRuleGroupId,
              dayType: legacyFix.dayType,
              exceptionInfos: legacyFix.exceptionInfos,
              rawPunches: dayRawPunches,
              rawWorkH: legacyFix.rawWorkH,
              stdWorkH: legacyFix.stdWorkH,
            })
          : {
              reconciled: false,
              exceptionInfos: legacyFix.exceptionInfos,
              rawWorkH: legacyFix.rawWorkH,
              stdWorkH: legacyFix.stdWorkH,
              workdayOtH: null,
              punchesText: legacyFix.punchesText,
            }

        const isAnyLegacyReconciled = legacyFix.reconciled || officeLegacyFix.reconciled
        const dayType = legacyFix.dayType
        const stdWorkH = officeLegacyFix.reconciled ? officeLegacyFix.stdWorkH : legacyFix.stdWorkH
        const preNoonExceptions = officeLegacyFix.reconciled ? officeLegacyFix.exceptionInfos : legacyFix.exceptionInfos
        const preNoonRawWorkH = officeLegacyFix.reconciled ? officeLegacyFix.rawWorkH : legacyFix.rawWorkH
        const preNoonPunchesText = officeLegacyFix.reconciled ? officeLegacyFix.punchesText : legacyFix.punchesText

        const noonFix = !isAnyLegacyReconciled && !isGuard && dayType === 0
          ? reconcileOfficeNoonEarlyPunch({
              ymd,
              exceptionInfos: preNoonExceptions,
              rawPunches: dayRawPunches,
              rawWorkH: preNoonRawWorkH,
              stdWorkH,
            })
          : {
              reconciled: false,
              exceptionInfos: preNoonExceptions,
              rawWorkH: preNoonRawWorkH,
              punchesText: preNoonPunchesText,
            }
        const rawWorkH = noonFix.rawWorkH

        const otInfo = d?.ot_info || {}
        const otWorkSec = Number(otInfo.workday_over_as_vacation || 0) + Number(otInfo.workday_over_as_money || 0)
        const otRestSec = Number(otInfo.restday_over_as_vacation || 0) + Number(otInfo.restday_over_as_money || 0)
        const otHolSec = Number(otInfo.holiday_over_as_vacation || 0) + Number(otInfo.holiday_over_as_money || 0)
        const otDurationSec = Number(otInfo.ot_duration || 0)
        const isStatHoliday = STATUTORY_HOLIDAYS.has(ymd)
        const spDay = spByDate.get(ymd)

        // 自动临时双休周六：办公室六天制组未打卡且无请假审批时，免除误判旷工/异常且不计入应出勤天
        if (
          OFFICE_SIX_DAY_GROUP_IDS.has(emp.groupid)
          && autoOffSaturdays.has(ymd)
          && dayType === 0
          && !isStatHoliday
          && checkinCount === 0
          && !spDay
        ) {
          dailyDetails.push({
            userid: emp.userid,
            employeeCode: emp.employeeCode,
            name: emp.name,
            dept: emp.dept,
            groupid: emp.groupid,
            groupName: emp.groupName,
            financeGroup: emp.financeGroup,
            calcMode: emp.calcMode,
            date: ymd,
            shiftType: '双休(自动)',
            punchCount: 0,
            punchesText: '',
            missingSlotsText: '',
            allPunches: [],
            rawHours: 0,
            regularHours: 0,
            weekdayOvertimeHours: 0,
            weekendOvertimeHours: 0,
            holidayOvertimeHours: 0,
            overtimeHours: 0,
            lateMinutes: 0,
            earlyMinutes: 0,
            absentDays: 0,
            nightAllowance: 0,
            nightAllowanceNote: '',
            leaveText: '',
            status: '双休(自动)',
          })
          continue
        }

        const dayCalc = resolveOfficeDayCalculation({
          empGroupId: emp.groupid,
          financeGroup: emp.financeGroup,
          dayDivisor,
          dayType,
          isStatHoliday,
          isGuard,
          checkinCount,
          rawWorkH,
          stdWorkH,
          otWorkSec,
          otRestSec,
          otHolSec,
          otDurationSec,
          legacyWorkdayOtH: officeLegacyFix.reconciled ? officeLegacyFix.workdayOtH : null,
          exceptionInfos: noonFix.exceptionInfos,
          tripOutHours: spDay?.tripOutHours || 0,
          outHours: spDay?.outHours || 0,
          annualLeaveHours: spDay?.annualLeaveHours || 0,
          unpaidLeaveHours: spDay?.unpaidHours || 0,
          compLeaveHours: spDay?.compLeaveHours || 0,
          bukaCount: spDay?.bukaCount || 0,
          ymd,
          isPastDay: ymd < todayYmd,
          rawPunches: dayRawPunches,
          earliestSec: Number(sumInfo.earliest_time || 0),
          latestSec: Number(sumInfo.lastest_time || 0),
        })
        const { regH, workdayOtH, weekendOtH, holidayOtH, tripOutCovered, bukaCovered, nightAllowance, nightAllowanceNote } = dayCalc
        const ex = formatOfficeExceptions(dayCalc.exceptionInfos)

        if (dayType === 0 && !isStatHoliday) {
          shouldAttendDays += 1
          if (ymd <= completedEndDate) completedShouldAttendDays += 1
        }
        if (dayType === 1 && checkinCount === 0 && !spDay) continue

        if (checkinCount > 0 || tripOutCovered) dayAttendCount += 1
        regSum += regH
        if (ymd <= completedEndDate) completedRegSum += regH
        dailyRegHoursList.push(regH)
        const officeDayEntry = officeDailyAttendByDate.get(ymd) || { regularHours: 0, weekendOvertimeHours: 0 }
        officeDayEntry.regularHours += regH
        officeDayEntry.weekendOvertimeHours += weekendOtH
        officeDailyAttendByDate.set(ymd, officeDayEntry)
        wkdayOtSum += workdayOtH
        wkndOtSum += weekendOtH
        holOtSum += holidayOtH
        rawSum += rawWorkH
        nightAllowSum += nightAllowance

        lateCount += ex.lateCount
        lateMinutes += ex.lateMinutes
        late1to10Count += ex.late1to10Count
        lateOver10Count += ex.lateOver10Count
        earlyCount += ex.earlyCount
        earlyMinutes += ex.earlyMinutes
        early1to10Count += ex.early1to10Count
        earlyOver10Count += ex.earlyOver10Count

        let dayAbsent = 0
        if (ex.hasAbsent && !spDay) {
          dayAbsent = ex.absentSec > 0
            ? round2(Math.min(1, ex.absentSec / 3600 / dayDivisor))
            : (checkinCount === 0 ? 1 : round2(Math.min(1, 0.5 * ex.absentCnt)))
          absentDays = round2(absentDays + dayAbsent)
        } else if (spDay?.explicitAbsentHours) {
          dayAbsent = round2(spDay.explicitAbsentHours / dayDivisor)
          absentDays = round2(absentDays + dayAbsent)
        }

        if (ex.hasOtherAnomaly && !spDay) anomalyDays += 1

        const earliest = formatSecHms(Number(sumInfo.earliest_time || 0))
        const latest = formatSecHms(Number(sumInfo.lastest_time || 0))
        const fullDayLeaveCovered = Boolean(
          dayType === 0
          && !isStatHoliday
          && !isGuard
          && spDay
          && spDay.leaveHours >= dayDivisor,
        )
        const annualLeaveCovered = Boolean(
          tripOutCovered
          && (spDay?.annualLeaveHours || 0) > 0
          && (spDay?.tripOutHours || 0) <= 0,
        )
        const punchDetails = buildOfficeDayPunchDetails({
          ymd,
          rawPunches: dayRawPunches,
          noonReconciled: noonFix.reconciled,
          legacyReconciled: isAnyLegacyReconciled,
          tripOutCovered,
          annualLeaveCovered,
          bukaCovered,
          fullDayLeaveCovered,
          fallbackEarliest: earliest,
          fallbackLatest: latest,
        })
        const punchesText = noonFix.punchesText || punchDetails.punchesText
        const dayOt = round2(workdayOtH + weekendOtH + holidayOtH)
        const officeRowStatus = fullDayLeaveCovered
          ? '请假'
          : (spDay && ex.status !== '正常' ? `${ex.status}(有审批)` : ex.status)

        const row: DailyAttendanceRow = {
          userid: emp.userid,
          employeeCode: emp.employeeCode,
          name: emp.name,
          dept: emp.dept,
          groupid: emp.groupid,
          groupName: emp.groupName,
          financeGroup: emp.financeGroup,
          calcMode: emp.calcMode,
          date: ymd,
          shiftType: isStatHoliday
            ? '法定节假日'
            : dayType === 1
              ? '休息日打卡'
              : String(d?.base_info?.rule_info?.schedulename || '固定班'),
          punchCount: checkinCount,
          punchesText,
          missingSlotsText: fullDayLeaveCovered ? '' : punchDetails.missingSlotsText,
          allPunches: punchDetails.allPunches,
          rawHours: rawWorkH,
          regularHours: regH,
          weekdayOvertimeHours: round2(workdayOtH),
          weekendOvertimeHours: round2(weekendOtH),
          holidayOvertimeHours: round2(holidayOtH),
          overtimeHours: dayOt,
          lateMinutes: ex.lateMinutes,
          earlyMinutes: ex.earlyMinutes,
          absentDays: dayAbsent,
          nightAllowance,
          nightAllowanceNote,
          leaveText: spDay ? spDay.texts.join('、') : '',
          status: officeRowStatus,
        }
        dailyDetails.push(row)
        if (ex.hasOtherAnomaly && !spDay) anomalies.push(row)
      }

      const officeSwapped = applyHourlyWeekendSwap({
        financeGroup: emp.financeGroup,
        shouldAttendDays: includesToday ? completedShouldAttendDays : shouldAttendDays,
        regularHours: regSum,
        regularHoursForDeficit: includesToday ? completedRegSum : regSum,
        weekdayOvertimeHours: wkdayOtSum,
        weekendOvertimeHours: wkndOtSum,
        dayDivisor,
        swapWeekend: swapWeekend && !emp.isArchivedDeparted,
      })
      regSum = officeSwapped.regularHours
      wkdayOtSum = officeSwapped.weekdayOvertimeHours
      wkndOtSum = officeSwapped.weekendOvertimeHours

      const regularDays = officeSwapped.swappedHours > 0
        ? round2(regSum / dayDivisor)
        : computeOfficeRegularDays(dailyRegHoursList, dayDivisor, emp.groupid)
      const weekendOvertimeDays = round2(wkndOtSum / dayDivisor)
      const totalAttendDays = isHourlyOrPiece
        ? computeCappedTotalAttendDays(officeDailyAttendByDate.values(), dayDivisor)
        : round2(regularDays + weekendOvertimeDays)
      const totalOtHours = round2(wkdayOtSum + wkndOtSum + holOtSum)

      employees.push({
        userid: emp.userid,
        employeeCode: emp.employeeCode,
        name: emp.name,
        dept: emp.dept,
        groupid: emp.groupid,
        groupName: emp.groupName,
        financeGroup: emp.financeGroup,
        rawFinanceGroup: emp.rawFinanceGroup,
        isExempt: false,
        profileRemark: emp.profileRemark,
        rawProfileRemark: emp.rawProfileRemark,
        calcMode: emp.calcMode,
        shouldAttendDays,
        regularDays,
        weekendOvertimeDays,
        totalAttendDays,
        attDays: totalAttendDays,
        dayShiftDays: dayAttendCount,
        nightShiftDays: 0,
        midShiftDays: 0,
        regularHours: round2(regSum),
        weekdayOvertimeHours: round2(wkdayOtSum),
        weekendOvertimeHours: round2(wkndOtSum),
        holidayOvertimeHours: round2(holOtSum),
        overtimeHours: totalOtHours,
        rawStayHours: round2(rawSum),
        nightAllowanceCount: nightAllowSum,
        nightAllowanceMissCount: 0,
        lateCount,
        lateMinutes,
        late1to10Count,
        lateOver10Count,
        earlyCount,
        earlyMinutes,
        early1to10Count,
        earlyOver10Count,
        personalLeaveHours: round2(empPersonalLeaveHours),
        sickLeaveHours: round2(empSickLeaveHours),
        unpaidLeaveSummary,
        unpaidLeaveHours: round2(empUnpaidLeaveHours),
        paidLeaveSummary,
        paidLeaveHours: round2(empPaidLeaveHours),
        leaveSummary,
        leaveHours: empLeaveHours,
        absentDays: round2(absentDays),
        bukaCount: empBukaCount,
        anomalyDays,
      })
    }
  }

  // 5. Append warnings for active employees stuck in default fallback group (groupid=18) with real punches
  const dedupedFallbackCandidates = fallbackCandidates.filter((c) => !seenUids.has(c.userid))
  if (dedupedFallbackCandidates.length) {
    const fallbackWarnings = buildFallbackGroupWarningRecords({
      startDate,
      endDate,
      candidates: dedupedFallbackCandidates,
      punchesByUser: fallbackPunchesByUser,
    })
    employees.push(...fallbackWarnings.employees)
    anomalies.push(...fallbackWarnings.anomalies)
  }

  dailyDetails.sort((a, b) => a.groupid - b.groupid || a.dept.localeCompare(b.dept, 'zh') || a.name.localeCompare(b.name, 'zh') || a.date.localeCompare(b.date))
  anomalies.sort((a, b) => b.date.localeCompare(a.date) || a.groupid - b.groupid || a.name.localeCompare(b.name, 'zh'))

  const sumField = (pick: (e: EmployeeAttendanceSummary) => number) =>
    round2(employees.reduce((s, e) => s + pick(e), 0))

  return {
    meta: {
      startDate,
      endDate,
      scope,
      generatedAt: new Date().toISOString(),
      totalEmployees: employees.length,
    },
    summary: {
      employeeCount: employees.length,
      workshopCount: employees.filter((e) => e.calcMode === '车间工时').length,
      officeCount: employees.filter((e) => e.calcMode === '企微规则').length,
      totalRegularHours: sumField((e) => e.regularHours),
      totalWeekdayOvertimeHours: sumField((e) => e.weekdayOvertimeHours),
      totalWeekendOvertimeHours: sumField((e) => e.weekendOvertimeHours),
      totalHolidayOvertimeHours: sumField((e) => e.holidayOvertimeHours),
      totalOvertimeHours: sumField((e) => e.overtimeHours),
      totalNightAllowanceCount: employees.reduce((s, e) => s + e.nightAllowanceCount, 0),
      totalNightAllowanceMissCount: employees.reduce((s, e) => s + e.nightAllowanceMissCount, 0),
      totalLeaveCount: employees.filter((e) => Boolean(e.leaveSummary)).length,
      totalBukaCount: employees.reduce((s, e) => s + e.bukaCount, 0),
      totalAbsentDays: sumField((e) => e.absentDays),
      totalAnomalyDays: employees.reduce((s, e) => s + e.anomalyDays, 0),
    },
    employees,
    dailyDetails,
    anomalies,
  }
}
