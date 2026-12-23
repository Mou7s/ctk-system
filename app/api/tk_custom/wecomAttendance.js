import request, { download } from '@/utils/request'

/**
 * 查询全厂考勤自动核算报表
 */
export function getWecomAttendanceReport(params = {}, config = {}) {
  return request({
    url: '/tk_custom/wecomAttendance/report',
    method: 'get',
    params,
    ...config,
    headers: {
      silentError: 'true',
      ...(config.headers || {}),
    },
  })
}

/**
 * 更新员工考勤财务档案（工号、财务分组、免打卡、备注）
 */
export function updateWecomAttendanceProfile(data = {}, config = {}) {
  return request({
    url: '/tk_custom/wecomAttendance/profile',
    method: 'put',
    data,
    ...config,
    headers: {
      silentError: 'true',
      ...(config.headers || {}),
    },
  })
}

/**
 * 手动触发企微考勤归档同步（单次区间最多 93 天）
 */
export function syncWecomAttendanceArchive(data = {}, config = {}) {
  return request({
    url: '/tk_custom/wecomAttendance/archiveSync',
    method: 'post',
    data,
    ...config,
    headers: {
      silentError: 'true',
      repeatSubmit: 'false',
      ...(config.headers || {}),
    },
  })
}

/**
 * 导出财务考勤核算 Excel
 */
export function exportWecomAttendanceReport(params = {}, filename, config = {}) {
  return download('tk_custom/wecomAttendance/export', params, filename, config)
}
