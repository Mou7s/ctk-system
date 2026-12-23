import { getQuery, readBody, setResponseHeader, type H3Event } from 'h3'
import { loadXlsx } from './lazy-deps'
import { querySampleProgressExportRows } from './sample-progress-read'
import { apiError } from './response'
import { withReadPermissionSession } from './read'
import {
  CUSTOMER_HIDDEN_FIELDS,
  SAMPLE_PROGRESS_QUERY_PERMISSION,
  SUPPLIER_HIDDEN_FIELDS,
  resolveSampleProgressScope,
  type SampleProgressScope,
} from './sample-progress-policy'

const exportColumns: Array<[string, string]> = [
  ['样品单号', 'sampleNo'], ['样品来源', 'sampleSourceLabel'], ['流程阶段', 'workflowStageLabel'], ['轮次', 'roundNo'],
  ['客户是否收样', 'customerReceived'], ['业务员', 'salesperson'], ['国家', 'country'], ['城市', 'city'],
  ['客户编号', 'customerCode'], ['客户名称', 'customerName'], ['客户类型', 'customerType'], ['产品应用', 'productApplication'],
  ['品牌要求', 'brandRequirement'], ['等级需求', 'gradeRequirement'], ['CTK part NO', 'partNo'],
  ['封装', 'packageName'], ['其他规格', 'otherSpec'], ['数量', 'quantity'], ['单位', 'unit'],
  ['规格书', 'datasheet'], ['规格书原件', 'datasheetName'], ['脱敏规格书', 'datasheetSanitizedName'],
  ['样品下单日期', 'sampleOrderDate'], ['样品需求日', 'sampleRequiredDate'], ['采购员', 'buyer'],
  ['供应商代码', 'supplierCode'], ['供应商型号', 'supplierPartNo'], ['芯片尺寸', 'chipSize'],
  ['晶圆厂代码', 'waferFactoryCode'], ['批次号', 'batchNo'],
  ['样品交期', 'sampleDueDate'], ['跟单员', 'merchandiser'], ['实际到样数量', 'actualArrivalQty'],
  ['样品交付情况', 'deliveryStatus'], ['实际交期', 'actualDeliveryDate'], ['预计交期', 'expectedDeliveryDate'],
  ['准时状态', 'onTimeStatusLabel'], ['测样数量', 'testQty'],
  ['留样数量', 'retainedQty'], ['发走情况', 'shippingStatus'], ['检测负责人', 'testOwner'],
  ['检测结果（与规格书比较）', 'testResult'],
  ['必检-外观', 'reqAppearance'], ['必检-芯片尺寸', 'reqChipSize'], ['必检-电性', 'reqElectrical'],
  ['必检-雪崩', 'reqAvalanche'], ['检测要求-其他', 'reqOther'],
  ['结果-外观', 'resAppearance'], ['结果-芯片尺寸', 'resChipSize'], ['结果-电性', 'resElectrical'],
  ['结果-雪崩', 'resAvalanche'], ['结果-其他', 'resOther'],
  ['综合检测结果', 'overallResult'], ['质检报告', 'qcReportName'],
  ['订单情况', 'orderStatus'], ['流程状态', 'progressStatusLabel'],
  ['备注', 'remark'],
]

const customerHiddenSet = new Set<string>(CUSTOMER_HIDDEN_FIELDS)
const supplierHiddenSet = new Set<string>(SUPPLIER_HIDDEN_FIELDS)

export function visibleExportColumns(scope: SampleProgressScope): Array<[string, string]> {
  return exportColumns.filter(([, key]) => {
    if (!scope.canViewCustomer && customerHiddenSet.has(key)) return false
    if (!scope.canViewSupplier && supplierHiddenSet.has(key)) return false
    return true
  })
}

export async function exportSampleProgress(event: H3Event) {
  const body = await readBody<Record<string, unknown>>(event).catch(() => ({}))
  const query = Object.keys(body || {}).length ? body : getQuery(event)
  return withReadPermissionSession(event, 'SampleProgressExport', SAMPLE_PROGRESS_QUERY_PERMISSION, async (session, pool) => {
    const scope = resolveSampleProgressScope(session)
    const activeColumns = visibleExportColumns(scope)
    const rows = await querySampleProgressExportRows(pool, query, scope)
    const output = rows.map((row) => Object.fromEntries(activeColumns.map(([label, key]) => [label, row[key] ?? ''])))
    const XLSX = await loadXlsx()
    const sheet = XLSX.utils.json_to_sheet(output, { header: activeColumns.map(([label]) => label) })
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, sheet, '客户样品进度')
    const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' })
    setResponseHeader(event, 'Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    setResponseHeader(event, 'Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('客户样品进度.xlsx')}`)
    setResponseHeader(event, 'Access-Control-Expose-Headers', 'Content-Disposition')
    return buffer
  }, '导出客户样品进度失败').catch((error) => apiError(error?.message || '导出客户样品进度失败', 500))
}
