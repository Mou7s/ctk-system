import { readBody } from 'h3'
import { getAuthSession, hasPermission } from '../../../../utils/auth'
import { getMysqlPool } from '../../../../utils/mysql'
import { apiError, apiSuccessFields, errorMessage } from '../../../../utils/response'
import {
  getShanghaiYesterdayAndToday,
  syncWecomAttendanceArchive,
} from '../../../../utils/wecom-attendance-archive'

const PERMISSIONS = [
  'tk_custom:wecomAttendance:sync',
  'tk_custom:wecomAttendance:edit',
  'tk_custom:wecomAttendance:list',
] as const
const MAX_RANGE_DAYS = 93

function bodyText(value: unknown): string {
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
  if (!PERMISSIONS.some((perm) => hasPermission(authenticated.session, perm))) {
    return apiError('没有权限访问该接口', 403)
  }

  try {
    const body = (await readBody<Record<string, unknown>>(event).catch(() => ({}))) || {}
    const def = getShanghaiYesterdayAndToday()
    const startDate = bodyText(body.startDate) || def.startDate
    const endDate = bodyText(body.endDate) || def.endDate
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      return apiError('日期格式应为 YYYY-MM-DD', 400)
    }
    if (startDate > endDate) {
      return apiError('开始日期不能晚于结束日期', 400)
    }
    if (daysBetweenInclusive(startDate, endDate) > MAX_RANGE_DAYS) {
      return apiError(`单次归档区间不能超过 ${MAX_RANGE_DAYS} 天`, 400)
    }

    const summary = await syncWecomAttendanceArchive(getMysqlPool(), {
      startDate,
      endDate,
    })

    return apiSuccessFields(summary, '企微考勤归档同步成功')
  } catch (error) {
    console.error('[WecomAttendanceArchiveSync] failed:', errorMessage(error, 'unknown error'))
    return apiError(errorMessage(error, '企微考勤归档同步失败'), 500)
  }
})
