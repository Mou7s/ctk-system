import type { Pool } from 'mysql2/promise'
import { mysqlQueryOptions } from './mysql'
import { loadWecomContactConfig } from './wecom-contacts'

const REQUEST_TIMEOUT_MS = 25_000
const BATCH_USERS = 100
const UPSERT_BATCH_SIZE = 200
const MAX_CONCURRENCY = 6
const TZ_OFFSET_MS = 8 * 3600 * 1000 // Asia/Shanghai UTC+8
const DEFAULT_FALLBACK_GROUP_ID = 18

type FetchLike = typeof fetch

export type WecomAttendanceArchiveSyncOptions = {
  startDate: string // YYYY-MM-DD
  endDate: string // YYYY-MM-DD
  fetchImpl?: FetchLike
}

export type WecomAttendanceArchiveSyncSummary = {
  startDate: string
  endDate: string
  targetUserCount: number
  dailySyncedCount: number
  punchSyncedCount: number
  syncedAt: string
}

type DailyArchiveRow = {
  userid: string
  workDate: string
  groupid: number
  groupName: string
  employeeName: string
  dept: string
  daydataJson: string
}

type PunchArchiveRow = {
  userid: string
  checkinTime: number
  workDate: string
  checkinType: string
  exceptionType: string
  schCheckinTime: number
  groupName: string
  notes: string
}

function parseYmdToUtc8Start(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number)
  return Math.floor((Date.UTC(y!, m! - 1, d!, 0, 0, 0) - TZ_OFFSET_MS) / 1000)
}

function parseYmdToUtc8End(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number)
  return Math.floor((Date.UTC(y!, m! - 1, d!, 23, 59, 59) - TZ_OFFSET_MS) / 1000)
}

export function unixToUtc8Ymd(unixSec: number): string {
  const d = new Date(unixSec * 1000 + TZ_OFFSET_MS)
  const y = d.getUTCFullYear()
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${mo}-${day}`
}

export function getShanghaiYesterdayAndToday(nowMs = Date.now()): { startDate: string; endDate: string } {
  const todaySec = Math.floor(nowMs / 1000)
  const yesterdaySec = todaySec - 86400
  return {
    startDate: unixToUtc8Ymd(yesterdaySec),
    endDate: unixToUtc8Ymd(todaySec),
  }
}

export function getShanghaiRecentArchiveRange(days = 5, nowMs = Date.now()): { startDate: string; endDate: string } {
  const safeDays = Math.max(1, Math.floor(days))
  const todaySec = Math.floor(nowMs / 1000)
  const startSec = todaySec - (safeDays - 1) * 86400
  return {
    startDate: unixToUtc8Ymd(startSec),
    endDate: unixToUtc8Ymd(todaySec),
  }
}

function splitDateChunks(startDate: string, endDate: string, maxDays = 30): Array<{ start: string; end: string }> {
  const chunks: Array<{ start: string; end: string }> = []
  let cur = parseYmdToUtc8Start(startDate)
  const endTs = parseYmdToUtc8Start(endDate)
  while (cur <= endTs) {
    const chunkEnd = Math.min(cur + (maxDays - 1) * 86400, endTs)
    chunks.push({
      start: unixToUtc8Ymd(cur),
      end: unixToUtc8Ymd(chunkEnd),
    })
    cur = chunkEnd + 86400
  }
  return chunks
}

async function fetchJson(url: string, init: RequestInit, fetchImpl: FetchLike = fetch): Promise<any> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const res = await fetchImpl(url, { ...init, signal: controller.signal })
    const body = await res.json().catch(() => null)
    if (!res.ok) throw new Error(`企业微信接口 HTTP ${res.status}`)
    return body
  } finally {
    clearTimeout(timer)
  }
}

async function getWecomAppToken(pool: Pool, fetchImpl: FetchLike): Promise<string> {
  const cfg = await loadWecomContactConfig(pool)
  const q = new URLSearchParams({ corpid: cfg.corpId, corpsecret: cfg.corpSecret })
  const body = await fetchJson(
    `https://qyapi.weixin.qq.com/cgi-bin/gettoken?${q.toString()}`,
    { method: 'GET' },
    fetchImpl,
  )
  if (Number(body?.errcode || 0) !== 0 || !body?.access_token) {
    throw new Error(`企业微信获取令牌失败（errcode=${body?.errcode}，errmsg=${body?.errmsg}）`)
  }
  return String(body.access_token)
}

async function getWecom(
  token: string,
  path: string,
  query: Record<string, string>,
  fetchImpl: FetchLike,
): Promise<any> {
  const q = new URLSearchParams({ access_token: token, ...query })
  const body = await fetchJson(
    `https://qyapi.weixin.qq.com/cgi-bin/${path}?${q.toString()}`,
    { method: 'GET' },
    fetchImpl,
  )
  if (Number(body?.errcode || 0) !== 0) {
    throw new Error(`企业微信 ${path} 失败（errcode=${body?.errcode}，errmsg=${body?.errmsg}）`)
  }
  return body
}

async function postWecom(
  token: string,
  path: string,
  payload: Record<string, unknown>,
  fetchImpl: FetchLike,
): Promise<any> {
  const body = await fetchJson(
    `https://qyapi.weixin.qq.com/cgi-bin/${path}?access_token=${encodeURIComponent(token)}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    },
    fetchImpl,
  )
  if (Number(body?.errcode || 0) !== 0) {
    throw new Error(`企业微信 ${path} 失败（errcode=${body?.errcode}，errmsg=${body?.errmsg}）`)
  }
  return body
}

async function upsertDailyArchiveBatch(pool: Pool, rows: DailyArchiveRow[]): Promise<void> {
  for (let i = 0; i < rows.length; i += UPSERT_BATCH_SIZE) {
    const chunk = rows.slice(i, i + UPSERT_BATCH_SIZE)
    const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, NOW())').join(', ')
    const params: unknown[] = []
    for (const r of chunk) {
      params.push(
        r.userid,
        r.workDate,
        r.groupid,
        r.groupName,
        r.employeeName,
        r.dept,
        r.daydataJson,
      )
    }
    await pool.query(
      mysqlQueryOptions(`
        INSERT INTO tk_wecom_attendance_daily_archive
          (userid, work_date, groupid, group_name, employee_name, dept, daydata_json, synced_at)
        VALUES ${placeholders}
        ON DUPLICATE KEY UPDATE
          groupid = VALUES(groupid),
          group_name = VALUES(group_name),
          employee_name = COALESCE(NULLIF(VALUES(employee_name), ''), employee_name),
          dept = COALESCE(NULLIF(VALUES(dept), ''), dept),
          daydata_json = VALUES(daydata_json),
          synced_at = NOW()
      `),
      params,
    )
  }
}

async function upsertPunchArchiveBatch(pool: Pool, rows: PunchArchiveRow[]): Promise<void> {
  for (let i = 0; i < rows.length; i += UPSERT_BATCH_SIZE) {
    const chunk = rows.slice(i, i + UPSERT_BATCH_SIZE)
    const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, NOW())').join(', ')
    const params: unknown[] = []
    for (const r of chunk) {
      params.push(
        r.userid,
        r.checkinTime,
        r.workDate,
        r.checkinType,
        r.exceptionType,
        r.schCheckinTime,
        r.groupName,
        r.notes,
      )
    }
    await pool.query(
      mysqlQueryOptions(`
        INSERT INTO tk_wecom_attendance_punch_archive
          (userid, checkin_time, work_date, checkin_type, exception_type, sch_checkin_time, group_name, notes, synced_at)
        VALUES ${placeholders}
        ON DUPLICATE KEY UPDATE
          work_date = VALUES(work_date),
          checkin_type = VALUES(checkin_type),
          exception_type = VALUES(exception_type),
          sch_checkin_time = VALUES(sch_checkin_time),
          group_name = COALESCE(NULLIF(VALUES(group_name), ''), group_name),
          notes = VALUES(notes),
          synced_at = NOW()
      `),
      params,
    )
  }
}

/**
 * 幂等归档指定日期区间内的企业微信日汇总（getcheckin_daydata）与原始打卡流水（getcheckindata）。
 * 仅做 INSERT ... ON DUPLICATE KEY UPDATE，绝不删除任何历史或已离职员工的归档记录。
 */
export async function syncWecomAttendanceArchive(
  pool: Pool,
  options: WecomAttendanceArchiveSyncOptions,
): Promise<WecomAttendanceArchiveSyncSummary> {
  const startDate = String(options.startDate || '').trim()
  const endDate = String(options.endDate || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    throw new Error('归档日期格式应为 YYYY-MM-DD')
  }
  if (startDate > endDate) {
    throw new Error('归档开始日期不能晚于结束日期')
  }

  const fetchImpl = options.fetchImpl ?? fetch
  const token = await getWecomAppToken(pool, fetchImpl)

  const [usersRes, deptsRes, rulesRes] = await Promise.all([
    getWecom(token, 'user/list', { department_id: '1', fetch_child: '1' }, fetchImpl),
    getWecom(token, 'department/list', {}, fetchImpl),
    postWecom(token, 'checkin/getcorpcheckinoption', {}, fetchImpl),
  ])

  const deptMap = new Map<number, string>()
  for (const d of deptsRes?.department || []) {
    deptMap.set(Number(d.id), String(d.name || '').trim())
  }

  const userMap = new Map<string, { name: string; dept: string }>()
  for (const u of usersRes?.userlist || []) {
    const uid = String(u?.userid || '').trim()
    if (!uid) continue
    const deptIds: number[] = Array.isArray(u.department) ? u.department.map(Number) : []
    const deptNames = deptIds.filter((id) => id !== 1).map((id) => deptMap.get(id) || '').filter(Boolean)
    userMap.set(uid, {
      name: String(u.name || uid).trim(),
      dept: deptNames.join('/') || '默认部门',
    })
  }

  const targetMeta = new Map<string, { groupid: number; groupName: string; name: string; dept: string }>()
  const groups = Array.isArray(rulesRes?.group) ? [...rulesRes.group] : []
  // 优先业务规则组，再补默认兜底组，避免同一人被默认组覆盖
  groups.sort((a: any, b: any) => {
    const aFallback = Number(a?.groupid) === DEFAULT_FALLBACK_GROUP_ID ? 1 : 0
    const bFallback = Number(b?.groupid) === DEFAULT_FALLBACK_GROUP_ID ? 1 : 0
    return aFallback - bFallback || Number(a?.groupid || 0) - Number(b?.groupid || 0)
  })

  for (const g of groups) {
    const gid = Number(g?.groupid || 0)
    const gname = String(g?.groupname || `规则${gid}`).trim().slice(0, 128)
    for (const rawUid of g?.range?.userid || []) {
      const uid = String(rawUid || '').trim()
      if (!uid || targetMeta.has(uid)) continue
      const u = userMap.get(uid)
      targetMeta.set(uid, {
        groupid: gid,
        groupName: gname,
        name: (u?.name || uid).slice(0, 64),
        dept: (u?.dept || '').slice(0, 255),
      })
    }
  }
  // 通讯录中未显式出现在规则组 range.userid 中的人员也一并纳入归档（如部门级规则覆盖）
  for (const [uid, u] of userMap.entries()) {
    if (targetMeta.has(uid)) continue
    targetMeta.set(uid, {
      groupid: 0,
      groupName: '',
      name: u.name.slice(0, 64),
      dept: u.dept.slice(0, 255),
    })
  }

  const allUids = Array.from(targetMeta.keys())
  if (!allUids.length) {
    return {
      startDate,
      endDate,
      targetUserCount: 0,
      dailySyncedCount: 0,
      punchSyncedCount: 0,
      syncedAt: new Date().toISOString(),
    }
  }

  const chunks = splitDateChunks(startDate, endDate, 30)
  const dailyMap = new Map<string, DailyArchiveRow>()
  const punchMap = new Map<string, PunchArchiveRow>()

  const tasks: Array<() => Promise<void>> = []
  for (const chunk of chunks) {
    const st = parseYmdToUtc8Start(chunk.start)
    const et = parseYmdToUtc8End(chunk.end)
    const etPunch = et + 12 * 3600 // 覆盖末日夜班次日早间下班卡

    for (let i = 0; i < allUids.length; i += BATCH_USERS) {
      const batch = allUids.slice(i, i + BATCH_USERS)

      tasks.push(async () => {
        const res = await postWecom(
          token,
          'checkin/getcheckin_daydata',
          { starttime: st, endtime: et, useridlist: batch },
          fetchImpl,
        )
        for (const item of res?.datas || []) {
          const uid = String(item?.base_info?.acctid || '').trim()
          const dateUnix = Number(item?.base_info?.date || 0)
          if (!uid || !dateUnix) continue
          const workDate = unixToUtc8Ymd(dateUnix)
          const meta = targetMeta.get(uid)
          const groupid = Number(item?.base_info?.rule_info?.groupid || meta?.groupid || 0)
          const groupName = String(item?.base_info?.rule_info?.groupname || meta?.groupName || '').trim().slice(0, 128)
          const employeeName = String(item?.base_info?.name || meta?.name || uid).trim().slice(0, 64)
          const dept = String(meta?.dept || item?.base_info?.departs_name || '').trim().slice(0, 255)
          dailyMap.set(`${uid}|${workDate}`, {
            userid: uid,
            workDate,
            groupid,
            groupName,
            employeeName,
            dept,
            daydataJson: JSON.stringify(item),
          })
        }
      })

      tasks.push(async () => {
        const res = await postWecom(
          token,
          'checkin/getcheckindata',
          { opencheckindatatype: 3, starttime: st, endtime: etPunch, useridlist: batch },
          fetchImpl,
        )
        for (const r of res?.checkindata || []) {
          const uid = String(r?.userid || '').trim()
          const rawCheckinTime = Math.floor(Number(r?.checkin_time || 0))
          const schCheckinTime = Math.max(0, Math.floor(Number(r?.sch_checkin_time || 0)))
          const isFallbackMissing = rawCheckinTime <= 0
          const checkinTime = rawCheckinTime > 0 ? rawCheckinTime : schCheckinTime
          if (!uid || checkinTime <= 0) continue
          const key = `${uid}|${checkinTime}`
          // 若同时间戳已存在真实打卡记录，不被 checkin_time=0 回退的未打卡记录覆盖
          if (isFallbackMissing && punchMap.has(key)) continue
          const meta = targetMeta.get(uid)
          const workDate = unixToUtc8Ymd(checkinTime)
          punchMap.set(key, {
            userid: uid,
            checkinTime,
            workDate,
            checkinType: String(r?.checkin_type || '').trim().slice(0, 64),
            exceptionType: String(r?.exception_type || '').trim().slice(0, 64),
            schCheckinTime,
            groupName: String(r?.groupname || meta?.groupName || '').trim().slice(0, 128),
            notes: String(r?.notes || '').trim().slice(0, 500),
          })
        }
      })
    }
  }

  let cursor = 0
  const workers = Array.from({ length: Math.min(MAX_CONCURRENCY, tasks.length) }, async () => {
    while (cursor < tasks.length) {
      const idx = cursor++
      await tasks[idx]!()
    }
  })
  await Promise.all(workers)

  const dailyRows = Array.from(dailyMap.values())
  const punchRows = Array.from(punchMap.values())

  if (dailyRows.length) await upsertDailyArchiveBatch(pool, dailyRows)
  if (punchRows.length) await upsertPunchArchiveBatch(pool, punchRows)

  return {
    startDate,
    endDate,
    targetUserCount: allUids.length,
    dailySyncedCount: dailyRows.length,
    punchSyncedCount: punchRows.length,
    syncedAt: new Date().toISOString(),
  }
}
