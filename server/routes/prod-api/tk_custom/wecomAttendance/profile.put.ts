import { readBody } from 'h3'
import { getAuthSession, hasPermission } from '../../../../utils/auth'
import { getMysqlPool } from '../../../../utils/mysql'
import { apiError, apiSuccessFields, errorMessage } from '../../../../utils/response'
import {
  FINANCE_GROUP_OPTIONS,
  upsertWecomAttendanceProfile,
} from '../../../../utils/wecom-attendance-calc'

// 优先校验独立编辑权限，暂兼容 :list 避免未执行 20261214_wecom_attendance_permissions.sql 前锁死现有用户
const PERMISSIONS = ['tk_custom:wecomAttendance:edit', 'tk_custom:wecomAttendance:list'] as const

function bodyText(value: unknown): string {
  return String(Array.isArray(value) ? value[0] ?? '' : value ?? '').trim()
}

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined
}

export default defineEventHandler(async (event) => {
  const authenticated = await getAuthSession(event)
  if (!authenticated) return apiError('登录状态已过期', 401)
  if (!PERMISSIONS.some((perm) => hasPermission(authenticated.session, perm))) {
    return apiError('没有权限访问该接口', 403)
  }

  try {
    const body = (await readBody<Record<string, unknown>>(event).catch(() => ({}))) || {}
    const userid = bodyText(body.userid)
    if (!userid || userid.length > 64) {
      return apiError('userid 不符合规范', 400)
    }

    const hasEmployeeCode = hasOwn(body, 'employeeCode')
    const employeeCode = hasEmployeeCode ? bodyText(body.employeeCode) : undefined
    if (employeeCode !== undefined && employeeCode.length > 32) {
      return apiError('工号长度不能超过 32 个字符', 400)
    }

    const hasEmployeeName = hasOwn(body, 'employeeName')
    const employeeName = hasEmployeeName ? bodyText(body.employeeName) : undefined

    const hasFinanceGroup = hasOwn(body, 'financeGroup')
    const financeGroup = hasFinanceGroup ? bodyText(body.financeGroup) : undefined
    if (financeGroup && !(FINANCE_GROUP_OPTIONS as readonly string[]).includes(financeGroup)) {
      return apiError(`财务分组只能是：${FINANCE_GROUP_OPTIONS.join('、')}`, 400)
    }

    const hasIsExempt = hasOwn(body, 'isExempt')
    const isExempt = hasIsExempt
      ? (
          body.isExempt === true
          || body.isExempt === 1
          || bodyText(body.isExempt).toLowerCase() === 'true'
          || bodyText(body.isExempt) === '1'
        )
      : undefined

    const hasRemark = hasOwn(body, 'remark')
    const remark = hasRemark ? bodyText(body.remark) : undefined
    if (remark !== undefined && remark.length > 255) {
      return apiError('备注最多 255 字', 400)
    }

    const updatedBy = String(authenticated.session.userName || '').slice(0, 64) || null
    await upsertWecomAttendanceProfile(getMysqlPool(), {
      userid,
      ...(hasEmployeeCode ? { employeeCode } : {}),
      ...(hasEmployeeName ? { employeeName } : {}),
      ...(hasFinanceGroup ? { financeGroup } : {}),
      ...(hasIsExempt ? { isExempt } : {}),
      ...(hasRemark ? { remark: remark || null } : {}),
      updatedBy,
    })

    return apiSuccessFields({
      userid,
      ...(hasEmployeeCode ? { employeeCode } : {}),
      ...(hasFinanceGroup ? { financeGroup } : {}),
      ...(hasIsExempt ? { isExempt } : {}),
      ...(hasRemark ? { remark: remark || '' } : {}),
    }, '保存员工财务档案成功')
  } catch (error) {
    console.error('[WecomAttendanceProfile] save failed:', errorMessage(error, 'unknown error'))
    return apiError(errorMessage(error, '保存员工财务档案失败'), 500)
  }
})
