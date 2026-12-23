import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getShanghaiRecentArchiveRange,
  getShanghaiYesterdayAndToday,
  syncWecomAttendanceArchive,
  unixToUtc8Ymd,
} from '../../server/utils/wecom-attendance-archive'

describe('wecom-attendance-archive', () => {
  beforeEach(() => {
    globalThis.useRuntimeConfig = () => ({})
  })

  afterEach(() => {
    delete globalThis.useRuntimeConfig
  })
  it('computes Shanghai yesterday and today boundaries accurately', () => {
    // 2026-12-08 00:30:00 +08:00 == 2026-12-07 16:30:00 UTC
    const ms = Date.UTC(2026, 11, 7, 16, 30, 0)
    expect(getShanghaiYesterdayAndToday(ms)).toEqual({
      startDate: '2026-12-07',
      endDate: '2026-12-08',
    })
    expect(getShanghaiRecentArchiveRange(5, ms)).toEqual({
      startDate: '2026-12-04',
      endDate: '2026-12-08',
    })
    expect(unixToUtc8Ymd(Math.floor(ms / 1000))).toBe('2026-12-08')
  })

  it('rejects invalid date formats or inverted date ranges', async () => {
    const pool = { query: vi.fn() }
    await expect(
      syncWecomAttendanceArchive(pool, { startDate: '2026/12/01', endDate: '2026-12-02' }),
    ).rejects.toThrow('YYYY-MM-DD')
    await expect(
      syncWecomAttendanceArchive(pool, { startDate: '2026-12-08', endDate: '2026-12-01' }),
    ).rejects.toThrow('不能晚于')
  })

  it('fetches WeCom daydata & checkindata and upserts idempotently without deleting history', async () => {
    const executedSql = []
    const pool = {
      query: vi.fn(async (sqlOrOpt, params) => {
        const sql = typeof sqlOrOpt === 'string' ? sqlOrOpt : sqlOrOpt.sql
        executedSql.push({ sql, params })
        if (sql.includes('FROM sys_config')) {
          return [[
            { config_key: 'wx.work.corpId', config_value: 'corp_test' },
            { config_key: 'wx.work.corpSecret', config_value: 'secret_test' },
            { config_key: 'wx.work.corpSecretContacts', config_value: 'contacts_test' },
          ]]
        }
        return [{ affectedRows: 1 }]
      }),
    }

    // 2026-12-07 08:00:00 +08:00
    const tsDec7Morning = Math.floor(Date.UTC(2026, 11, 7, 0, 0, 0) / 1000)
    // 2026-12-07 19:00:00 +08:00
    const tsDec7Evening = Math.floor(Date.UTC(2026, 11, 7, 11, 0, 0) / 1000)

    const fetchImpl = vi.fn(async (url) => {
      const u = String(url)
      if (u.includes('/cgi-bin/gettoken')) {
        return { ok: true, json: async () => ({ errcode: 0, access_token: 'tok_123' }) }
      }
      if (u.includes('/cgi-bin/user/list')) {
        return {
          ok: true,
          json: async () => ({
            errcode: 0,
            userlist: [
              { userid: 'u001', name: '张三', department: [1, 10] },
            ],
          }),
        }
      }
      if (u.includes('/cgi-bin/department/list')) {
        return {
          ok: true,
          json: async () => ({
            errcode: 0,
            department: [
              { id: 1, name: '总部' },
              { id: 10, name: '生产部' },
            ],
          }),
        }
      }
      if (u.includes('checkin/getcorpcheckinoption')) {
        return {
          ok: true,
          json: async () => ({
            errcode: 0,
            group: [
              { groupid: 33, groupname: '车间时薪组', range: { userid: ['u001'] } },
            ],
          }),
        }
      }
      if (u.includes('checkin/getcheckin_daydata')) {
        return {
          ok: true,
          json: async () => ({
            errcode: 0,
            datas: [
              {
                base_info: {
                  acctid: 'u001',
                  name: '张三',
                  date: tsDec7Morning,
                  rule_info: { groupid: 33, groupname: '车间时薪组' },
                },
                summary_info: { regular_work_sec: 28800 },
              },
            ],
          }),
        }
      }
      if (u.includes('checkin/getcheckindata')) {
        return {
          ok: true,
          json: async () => ({
            errcode: 0,
            checkindata: [
              {
                userid: 'u001',
                checkin_time: tsDec7Morning,
                sch_checkin_time: tsDec7Morning,
                checkin_type: '上班打卡',
                exception_type: '',
                groupname: '车间时薪组',
                notes: '',
              },
              {
                userid: 'u001',
                checkin_time: tsDec7Evening,
                sch_checkin_time: tsDec7Evening,
                checkin_type: '下班打卡',
                exception_type: '',
                groupname: '车间时薪组',
                notes: '',
              },
              {
                userid: 'u001',
                checkin_time: 0,
                sch_checkin_time: tsDec7Evening,
                checkin_type: '下班打卡',
                exception_type: '未打卡',
              },
            ],
          }),
        }
      }
      throw new Error(`Unexpected URL: ${u}`)
    })

    const summary = await syncWecomAttendanceArchive(pool, {
      startDate: '2026-12-07',
      endDate: '2026-12-07',
      fetchImpl,
    })

    expect(summary.targetUserCount).toBe(1)
    expect(summary.dailySyncedCount).toBe(1)
    expect(summary.punchSyncedCount).toBe(2)

    const dailyUpsert = executedSql.find((q) => q.sql.includes('tk_wecom_attendance_daily_archive'))
    const punchUpsert = executedSql.find((q) => q.sql.includes('tk_wecom_attendance_punch_archive'))
    expect(dailyUpsert).toBeTruthy()
    expect(dailyUpsert.sql).toContain('ON DUPLICATE KEY UPDATE')
    expect(punchUpsert).toBeTruthy()
    expect(punchUpsert.sql).toContain('ON DUPLICATE KEY UPDATE')
    expect(executedSql.some((q) => /\b(DELETE|TRUNCATE)\b/i.test(q.sql))).toBe(false)
  })

  it('throws on non-zero WeCom errcode from user/list and preserves non-colliding zero-time missing punches', async () => {
    const pool = {
      query: vi.fn(async (sqlOrOpt) => {
        const sql = typeof sqlOrOpt === 'string' ? sqlOrOpt : sqlOrOpt.sql
        if (sql.includes('FROM sys_config')) {
          return [[
            { config_key: 'wx.work.corpId', config_value: 'corp_test' },
            { config_key: 'wx.work.corpSecret', config_value: 'secret_test' },
            { config_key: 'wx.work.corpSecretContacts', config_value: 'contacts_test' },
          ]]
        }
        return [{ affectedRows: 1 }]
      }),
    }

    // 1. user/list returning HTTP 200 with errcode != 0 must throw instead of silently archiving 0 users
    const failFetch = vi.fn(async (url) => {
      const u = String(url)
      if (u.includes('/cgi-bin/gettoken')) return { ok: true, json: async () => ({ errcode: 0, access_token: 'tok' }) }
      if (u.includes('/cgi-bin/user/list')) return { ok: true, json: async () => ({ errcode: 60011, errmsg: 'no privilege' }) }
      if (u.includes('/cgi-bin/department/list')) return { ok: true, json: async () => ({ errcode: 0, department: [] }) }
      if (u.includes('checkin/getcorpcheckinoption')) return { ok: true, json: async () => ({ errcode: 0, group: [] }) }
      throw new Error(`Unexpected URL: ${u}`)
    })
    await expect(
      syncWecomAttendanceArchive(pool, { startDate: '2026-12-07', endDate: '2026-12-07', fetchImpl: failFetch }),
    ).rejects.toThrow('user/list')

    // 2. Non-colliding missing punch with checkin_time=0 falls back to sch_checkin_time
    const tsNoon = Math.floor(Date.UTC(2026, 11, 7, 5, 30, 0) / 1000)
    const okFetch = vi.fn(async (url) => {
      const u = String(url)
      if (u.includes('/cgi-bin/gettoken')) return { ok: true, json: async () => ({ errcode: 0, access_token: 'tok' }) }
      if (u.includes('/cgi-bin/user/list')) return { ok: true, json: async () => ({ errcode: 0, userlist: [{ userid: 'u1', name: '张三', department: [1] }] }) }
      if (u.includes('/cgi-bin/department/list')) return { ok: true, json: async () => ({ errcode: 0, department: [{ id: 1, name: '总部' }] }) }
      if (u.includes('checkin/getcorpcheckinoption')) return { ok: true, json: async () => ({ errcode: 0, group: [{ groupid: 22, groupname: '办公室', range: { userid: ['u1'] } }] }) }
      if (u.includes('checkin/getcheckin_daydata')) return { ok: true, json: async () => ({ errcode: 0, datas: [] }) }
      if (u.includes('checkin/getcheckindata')) {
        return {
          ok: true,
          json: async () => ({
            errcode: 0,
            checkindata: [
              { userid: 'u1', checkin_time: 0, sch_checkin_time: tsNoon, checkin_type: '上班打卡', exception_type: '未打卡' },
            ],
          }),
        }
      }
      throw new Error(`Unexpected URL: ${u}`)
    })
    const summary = await syncWecomAttendanceArchive(pool, { startDate: '2026-12-07', endDate: '2026-12-07', fetchImpl: okFetch })
    expect(summary.punchSyncedCount).toBe(1)
  })
})
