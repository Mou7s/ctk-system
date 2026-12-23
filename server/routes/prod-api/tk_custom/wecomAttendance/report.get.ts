import { getQuery } from 'h3'
import { getAuthSession, hasPermission } from '../../../../utils/auth'
import { getMysqlPool } from '../../../../utils/mysql'
import { apiError, errorMessage } from '../../../../utils/response'
import {
  calculateWecomAttendanceReport,
  getDefaultAttendanceRange,
  type AttendanceScope,
} from '../../../../utils/wecom-attendance-calc'

const PERMISSION = 'tk_custom:wecomAttendance:list'
const MAX_RANGE_DAYS = 93

function textParam(value: unknown): string {
  return String(Array.isArray(value) ? value[0] ?? '' : value ?? '').trim()
}

function daysBetweenInclusive(startDate: string, endDate: string): number {
  const [sy, sm, sd] = startDate.split('-').map(Number)
  const [ey, em, ed] = endDate.split('-').map(Number)
  const startMs = Date.UTC(sy!, sm! - 1, sd!)
  const endMs = Date.UTC(ey!, em! - 1, ed!)
  return Math.floor((endMs - startMs) / 86_400_000) + 1
}

export default defineEventHandler(async (event) => {
  const authenticated = await getAuthSession(event)
  if (!authenticated) return apiError('登录状态已过期', 401)
  if (!hasPermission(authenticated.session, PERMISSION)) {
    return apiError('没有权限访问该接口', 403)
  }

  try {
    const q = getQuery(event) as Record<string, unknown>
    const def = getDefaultAttendanceRange()
    const startDate = textParam(q.startDate) || def.startDate
    const endDate = textParam(q.endDate) || def.endDate
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      return apiError('日期格式应为 YYYY-MM-DD', 400)
    }
    if (startDate > endDate) {
      return apiError('开始日期不能晚于结束日期', 400)
    }
    if (daysBetweenInclusive(startDate, endDate) > MAX_RANGE_DAYS) {
      return apiError(`单次查询区间不能超过 ${MAX_RANGE_DAYS} 天`, 400)
    }
    const rawScope = textParam(q.scope) || 'all'
    const scope: AttendanceScope = ['all', 'workshop', 'office', 'guard'].includes(rawScope)
      ? (rawScope as AttendanceScope)
      : 'all'
    const financeGroup = textParam(q.financeGroup)
    const keyword = textParam(q.keyword)
    const rawSwapWeekend = textParam(q.swapWeekend).toLowerCase()
    const swapWeekend = rawSwapWeekend !== '0' && rawSwapWeekend !== 'false'

    const report = await calculateWecomAttendanceReport(getMysqlPool(), {
      startDate,
      endDate,
      scope,
      financeGroup,
      keyword,
      swapWeekend,
    })
    return { code: 200, msg: '操作成功', data: report }
  } catch (error) {
    console.error('[WecomAttendanceReport] failed:', errorMessage(error, 'unknown error'))
    return apiError(errorMessage(error, '查询考勤核算失败'), 500)
  }
})
