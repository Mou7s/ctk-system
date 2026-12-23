import type { AuthSession } from './auth'

export const SAMPLE_PROGRESS_QUERY_PERMISSION = 'tk_custom:sampleProgress:query'
export const SAMPLE_PROGRESS_PERM_SALES = 'tk_custom:sampleProgress:sales'
export const SAMPLE_PROGRESS_PERM_PURCHASE = 'tk_custom:sampleProgress:purchase'
export const SAMPLE_PROGRESS_PERM_MERCH = 'tk_custom:sampleProgress:merch'
export const SAMPLE_PROGRESS_PERM_QC = 'tk_custom:sampleProgress:qc'
export const SAMPLE_PROGRESS_PERM_VIEW_CUSTOMER = 'tk_custom:sampleProgress:viewCustomer'
export const SAMPLE_PROGRESS_PERM_LEGACY_EDIT = 'tk_custom:sampleProgress:edit'

export type SampleSource = 'inhouse' | 'outsource'
export type WorkflowStage =
  | 'sales_draft'
  | 'pending_purchase'
  | 'pending_merch'
  | 'pending_qc'
  | 'rework'
  | 'done'
  | 'cancelled'

export type OnTimeStatus =
  | 'on_time'
  | 'overdue_1_5'
  | 'overdue_5_20'
  | 'overdue_20_30'
  | 'overdue_30_plus'

export type WorkflowAction =
  | 'submit'
  | 'merch_assign_purchase'
  | 'purchase_submit'
  | 'merch_submit'
  | 'qc_submit'
  | 'rework'
  | 'cancel'

export type SampleFileKind = 'datasheet' | 'datasheet_sanitized' | 'qc_report'

export interface SampleProgressScope {
  isFull: boolean
  canViewCustomer: boolean
  canViewSupplier: boolean
  roles: {
    sales: boolean
    purchase: boolean
    merch: boolean
    qc: boolean
  }
  visibleFields: string[]
  hiddenFields: string[]
  editableStages: WorkflowStage[]
}

export const SAMPLE_SOURCE_LABELS: Record<SampleSource, string> = {
  inhouse: '自产',
  outsource: '外协',
}

export const WORKFLOW_STAGE_LABELS: Record<WorkflowStage, string> = {
  sales_draft: '待业务提交',
  pending_purchase: '待外协采购',
  pending_merch: '待跟单处理',
  pending_qc: '待质检反馈',
  rework: 'NG待返工',
  done: '已完成',
  cancelled: '已取消',
}

export const ON_TIME_STATUS_LABELS: Record<OnTimeStatus, string> = {
  on_time: '准时',
  overdue_1_5: '超期1-5天',
  overdue_5_20: '超期6-20天',
  overdue_20_30: '超期21-30天',
  overdue_30_plus: '超期30天以上',
}

export const WORKFLOW_STAGE_SET = new Set<string>(Object.keys(WORKFLOW_STAGE_LABELS))
export const SAMPLE_SOURCE_SET = new Set<string>(Object.keys(SAMPLE_SOURCE_LABELS))
export const ON_TIME_STATUS_SET = new Set<string>(Object.keys(ON_TIME_STATUS_LABELS))
export const WORKFLOW_ACTION_SET = new Set<string>([
  'submit',
  'merch_assign_purchase',
  'purchase_submit',
  'merch_submit',
  'qc_submit',
  'rework',
  'cancel',
])

export const SAMPLE_FILE_KIND_SET = new Set<string>(['datasheet', 'datasheet_sanitized', 'qc_report'])

export const CUSTOMER_HIDDEN_FIELDS = [
  'customerName',
  'customerCode',
  'datasheet',
  'datasheetName',
  'datasheetPath',
] as const

export const CUSTOMER_HIDDEN_SNAKE_FIELDS = [
  'customer_name',
  'customer_code',
  'datasheet',
  'datasheet_name',
  'datasheet_path',
] as const

export const SUPPLIER_HIDDEN_FIELDS = [
  'supplierCode',
  'supplierPartNo',
] as const

export const SUPPLIER_HIDDEN_SNAKE_FIELDS = [
  'supplier_code',
  'supplier_part_no',
] as const

export const ALL_SAMPLE_FIELDS = [
  'id', 'sampleNo', 'sampleSource', 'sampleSourceLabel',
  'customerReceived', 'salesperson', 'country', 'city',
  'customerCode', 'customerName', 'customerType', 'productApplication',
  'brandRequirement', 'gradeRequirement', 'partNo', 'packageName', 'otherSpec',
  'quantity', 'unit', 'datasheet',
  'datasheetName', 'datasheetPath', 'datasheetSanitizedName', 'datasheetSanitizedPath',
  'sampleOrderDate', 'sampleRequiredDate',
  'buyer', 'supplierCode', 'supplierPartNo', 'chipSize', 'waferFactoryCode', 'batchNo',
  'sampleDueDate', 'merchandiser', 'actualArrivalQty', 'deliveryStatus',
  'actualDeliveryDate', 'expectedDeliveryDate', 'onTimeStatus', 'onTimeStatusLabel',
  'testQty', 'retainedQty', 'shippingStatus', 'testOwner', 'testResult', 'orderStatus',
  'reqAppearance', 'reqChipSize', 'reqElectrical', 'reqAvalanche', 'reqOther',
  'resAppearance', 'resChipSize', 'resElectrical', 'resAvalanche', 'resOther',
  'overallResult', 'qcReportName', 'qcReportPath',
  'workflowStage', 'workflowStageLabel', 'roundNo',
  'progressStatus', 'progressStatusLabel', 'remark',
  'sourceFile', 'sourceRow',
  'createdById', 'createdByName', 'createdAt',
  'updatedById', 'updatedByName', 'updatedAt',
] as const

export const STAGE_ALLOWED_FIELDS: Record<WorkflowAction, readonly string[]> = {
  submit: [
    'sampleSource', 'sampleRequiredDate', 'sampleOrderDate',
    'salesperson', 'country', 'city', 'customerCode', 'customerName', 'customerType',
    'productApplication', 'brandRequirement', 'gradeRequirement',
    'partNo', 'packageName', 'otherSpec', 'quantity', 'unit',
    'datasheet', 'datasheetName', 'datasheetPath',
    'datasheetSanitizedName', 'datasheetSanitizedPath',
    'remark',
  ],
  purchase_submit: [
    'buyer', 'supplierCode', 'supplierPartNo', 'chipSize', 'waferFactoryCode',
    'sampleDueDate', 'actualDeliveryDate', 'remark',
  ],
  merch_assign_purchase: [
    'sampleSource', 'merchandiser', 'expectedDeliveryDate',
    'datasheetSanitizedName', 'datasheetSanitizedPath',
    'reqAppearance', 'reqChipSize', 'reqElectrical', 'reqAvalanche', 'reqOther',
    'remark',
  ],
  merch_submit: [
    'sampleSource', 'merchandiser', 'actualArrivalQty', 'deliveryStatus', 'batchNo',
    'expectedDeliveryDate', 'actualDeliveryDate',
    'testQty', 'retainedQty', 'shippingStatus',
    'datasheetSanitizedName', 'datasheetSanitizedPath',
    'reqAppearance', 'reqChipSize', 'reqElectrical', 'reqAvalanche', 'reqOther',
    'remark',
  ],
  qc_submit: [
    'testOwner', 'testResult', 'expectedDeliveryDate',
    'resAppearance', 'resChipSize', 'resElectrical', 'resAvalanche', 'resOther',
    'overallResult', 'qcReportName', 'qcReportPath', 'remark',
  ],
  rework: ['remark'],
  cancel: ['remark'],
}

export function resolveSampleProgressScope(session: AuthSession | null | undefined): SampleProgressScope {
  const perms = new Set(Array.isArray(session?.permissions) ? session.permissions.map(String) : [])
  const rolesList = Array.isArray(session?.roles) ? session.roles.map(String) : []
  const userId = Number(session?.userId || 0)

  const hasFullWildcard = userId === 1
    || rolesList.includes('admin')
    || perms.has('*:*:*')
    || perms.has('*')
    || perms.has('tk_custom:sampleProgress:*')

  const hasSales = perms.has(SAMPLE_PROGRESS_PERM_SALES)
  const hasPurchase = perms.has(SAMPLE_PROGRESS_PERM_PURCHASE)
  const hasMerch = perms.has(SAMPLE_PROGRESS_PERM_MERCH)
  const hasQc = perms.has(SAMPLE_PROGRESS_PERM_QC)
  const hasViewCustomerPerm = perms.has(SAMPLE_PROGRESS_PERM_VIEW_CUSTOMER)
  const hasLegacyEdit = perms.has(SAMPLE_PROGRESS_PERM_LEGACY_EDIT)
  const hasAnyRole = hasSales || hasPurchase || hasMerch || hasQc

  // 历史兼容：管理员或仅有旧 :edit 且未配置任何部门细粒度权限的用户视为全权限
  const isFull = hasFullWildcard || (hasLegacyEdit && !hasAnyRole)

  const canViewCustomer = isFull || hasSales || hasMerch || hasViewCustomerPerm
  const canViewSupplier = isFull || hasPurchase || hasMerch || hasQc

  const hiddenSet = new Set<string>()
  if (!canViewCustomer) {
    for (const key of CUSTOMER_HIDDEN_FIELDS) hiddenSet.add(key)
  }
  if (!canViewSupplier) {
    for (const key of SUPPLIER_HIDDEN_FIELDS) hiddenSet.add(key)
  }

  const editableStages: WorkflowStage[] = []
  if (isFull || hasSales) editableStages.push('sales_draft')
  if (isFull || hasPurchase) editableStages.push('pending_purchase')
  if (isFull || hasMerch) editableStages.push('pending_merch', 'rework')
  if (isFull || hasQc) editableStages.push('pending_qc')

  return {
    isFull,
    canViewCustomer,
    canViewSupplier,
    roles: {
      sales: isFull || hasSales,
      purchase: isFull || hasPurchase,
      merch: isFull || hasMerch,
      qc: isFull || hasQc,
    },
    visibleFields: ALL_SAMPLE_FIELDS.filter((field) => !hiddenSet.has(field)),
    hiddenFields: [...hiddenSet],
    editableStages,
  }
}

export function maskSampleRow<T extends Record<string, unknown>>(row: T, scope: SampleProgressScope): T {
  const copy: Record<string, unknown> = { ...row }
  if (!scope.canViewCustomer) {
    for (const key of CUSTOMER_HIDDEN_FIELDS) delete copy[key]
    for (const key of CUSTOMER_HIDDEN_SNAKE_FIELDS) delete copy[key]
  }
  if (!scope.canViewSupplier) {
    for (const key of SUPPLIER_HIDDEN_FIELDS) delete copy[key]
    for (const key of SUPPLIER_HIDDEN_SNAKE_FIELDS) delete copy[key]
  }
  return copy as T
}

export function maskSnapshot(snapshot: unknown, scope: SampleProgressScope): Record<string, unknown> | null {
  if (!snapshot) return null
  let obj: unknown = snapshot
  if (typeof snapshot === 'string') {
    try {
      obj = JSON.parse(snapshot)
    } catch {
      return null
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null
  return maskSampleRow(obj as Record<string, unknown>, scope)
}

export function stripDisallowedWriteFields(
  fields: Record<string, unknown>,
  scope: SampleProgressScope,
): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...fields }
  if (!scope.canViewCustomer) {
    for (const key of CUSTOMER_HIDDEN_FIELDS) delete copy[key]
    for (const key of CUSTOMER_HIDDEN_SNAKE_FIELDS) delete copy[key]
  }
  if (!scope.canViewSupplier) {
    for (const key of SUPPLIER_HIDDEN_FIELDS) delete copy[key]
    for (const key of SUPPLIER_HIDDEN_SNAKE_FIELDS) delete copy[key]
  }
  return copy
}

export function parseUtcDateMs(value: unknown): number | null {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null
    return Date.UTC(value.getFullYear(), value.getMonth(), value.getDate())
  }
  const raw = String(value ?? '').trim()
  const matched = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (!matched) return null
  const year = Number(matched[1])
  const month = Number(matched[2])
  const day = Number(matched[3])
  const ms = Date.UTC(year, month - 1, day)
  const check = new Date(ms)
  if (
    check.getUTCFullYear() !== year
    || check.getUTCMonth() !== month - 1
    || check.getUTCDate() !== day
  ) {
    return null
  }
  return ms
}

/**
 * 准时交付状态：使用 COALESCE(actualDeliveryDate, expectedDeliveryDate) 对比 sampleRequiredDate
 * - diff <= 0  -> on_time
 * - 1..5       -> overdue_1_5
 * - 6..20      -> overdue_5_20
 * - 21..30     -> overdue_20_30
 * - >30        -> overdue_30_plus
 */
export function computeOnTimeStatus(input: {
  actualDeliveryDate?: unknown
  expectedDeliveryDate?: unknown
  sampleRequiredDate?: unknown
}): OnTimeStatus | null {
  const deliveryMs = parseUtcDateMs(input.actualDeliveryDate) ?? parseUtcDateMs(input.expectedDeliveryDate)
  const requiredMs = parseUtcDateMs(input.sampleRequiredDate)
  if (deliveryMs == null || requiredMs == null) return null
  const diffDays = Math.round((deliveryMs - requiredMs) / 86_400_000)
  if (diffDays <= 0) return 'on_time'
  if (diffDays <= 5) return 'overdue_1_5'
  if (diffDays <= 20) return 'overdue_5_20'
  if (diffDays <= 30) return 'overdue_20_30'
  return 'overdue_30_plus'
}

export function onTimeStatusLabel(status: unknown): string | null {
  const key = String(status ?? '').trim() as OnTimeStatus
  return ON_TIME_STATUS_LABELS[key] || null
}

export function workflowStageLabel(stage: unknown): string {
  const key = String(stage ?? '').trim() as WorkflowStage
  return WORKFLOW_STAGE_LABELS[key] || key || WORKFLOW_STAGE_LABELS.sales_draft
}

export function sampleSourceLabel(source: unknown): string | null {
  const key = String(source ?? '').trim() as SampleSource
  return SAMPLE_SOURCE_LABELS[key] || null
}

function isYes(value: unknown): boolean {
  return String(value ?? '').trim().toUpperCase() === 'YES'
}

/**
 * 综合检测结果自动计算：
 * - 任意必检项（req_*='YES'）结果为 NG -> 'NG'
 * - 所有必检项均通过（Approval；芯片尺寸为非空且非 NA/N/A 且非 NG），且至少勾选一项 -> 'Pass'
 * - 其余返回 null
 */
export function computeOverallResult(input: {
  reqAppearance?: unknown
  reqChipSize?: unknown
  reqElectrical?: unknown
  reqAvalanche?: unknown
  resAppearance?: unknown
  resChipSize?: unknown
  resElectrical?: unknown
  resAvalanche?: unknown
}): 'Pass' | 'NG' | null {
  let checkedCount = 0
  let approvedCount = 0
  let hasNg = false

  const enumItems: Array<[unknown, unknown]> = [
    [input.reqAppearance, input.resAppearance],
    [input.reqElectrical, input.resElectrical],
    [input.reqAvalanche, input.resAvalanche],
  ]

  for (const [req, res] of enumItems) {
    if (!isYes(req)) continue
    checkedCount += 1
    const val = String(res ?? '').trim().toUpperCase()
    if (val === 'NG') hasNg = true
    else if (val === 'APPROVAL') approvedCount += 1
  }

  if (isYes(input.reqChipSize)) {
    checkedCount += 1
    const val = String(input.resChipSize ?? '').trim()
    const upper = val.toUpperCase()
    if (upper === 'NG') hasNg = true
    else if (val && upper !== 'NA' && upper !== 'N/A') approvedCount += 1
  }

  if (hasNg) return 'NG'
  if (checkedCount > 0 && approvedCount === checkedCount) return 'Pass'
  return null
}

export function resolveTransitionTarget(params: {
  action: WorkflowAction
  fromStage: WorkflowStage
  sampleSource: SampleSource | null
  overallResult?: 'Pass' | 'NG' | null
  reworkTarget?: 'purchase' | 'qc' | null
  currentRoundNo: number
  scope: SampleProgressScope
}): { ok: true; toStage: WorkflowStage; roundNo: number; actorRole: string } | { ok: false; statusCode: number; message: string } {
  const { action, fromStage, sampleSource, overallResult, reworkTarget, currentRoundNo, scope } = params

  switch (action) {
    case 'submit': {
      if (!scope.roles.sales && !scope.isFull) return { ok: false, statusCode: 403, message: '无权提交表格1（业务申请）' }
      if (fromStage !== 'sales_draft') return { ok: false, statusCode: 400, message: `当前阶段「${workflowStageLabel(fromStage)}」不允许执行提交` }
      // 业务提交后统一先推送跟单员，由跟单员根据实际情况判定自产或外协
      return {
        ok: true,
        toStage: 'pending_merch',
        roundNo: currentRoundNo,
        actorRole: scope.isFull ? 'admin' : 'sales',
      }
    }
    case 'merch_assign_purchase': {
      if (!scope.roles.merch && !scope.isFull) return { ok: false, statusCode: 403, message: '无权分派外协采购' }
      if (fromStage !== 'pending_merch' && fromStage !== 'rework') {
        return { ok: false, statusCode: 400, message: `当前阶段「${workflowStageLabel(fromStage)}」不允许转外协采购` }
      }
      if (sampleSource !== 'outsource') {
        return { ok: false, statusCode: 400, message: '请先将样单来源选择为「外协」，再推送外协采购' }
      }
      return {
        ok: true,
        toStage: 'pending_purchase',
        roundNo: currentRoundNo,
        actorRole: scope.isFull ? 'admin' : 'merch',
      }
    }
    case 'purchase_submit': {
      if (!scope.roles.purchase && !scope.isFull) return { ok: false, statusCode: 403, message: '无权提交表格2（外协采购）' }
      if (fromStage !== 'pending_purchase') return { ok: false, statusCode: 400, message: `当前阶段「${workflowStageLabel(fromStage)}」不允许提交外协采购` }
      if (sampleSource === 'inhouse') return { ok: false, statusCode: 400, message: '自产样品跳过外协采购环节' }
      return {
        ok: true,
        toStage: 'pending_merch',
        roundNo: currentRoundNo,
        actorRole: scope.isFull ? 'admin' : 'purchase',
      }
    }
    case 'merch_submit': {
      if (!scope.roles.merch && !scope.isFull) return { ok: false, statusCode: 403, message: '无权提交表格3（跟单控制）' }
      if (fromStage !== 'pending_merch' && fromStage !== 'rework') {
        return { ok: false, statusCode: 400, message: `当前阶段「${workflowStageLabel(fromStage)}」不允许提交跟单控制` }
      }
      if (sampleSource !== 'inhouse' && sampleSource !== 'outsource') {
        return { ok: false, statusCode: 400, message: '请先在跟单环节选择样品来源（自产或外协）' }
      }
      return {
        ok: true,
        toStage: 'pending_qc',
        roundNo: currentRoundNo,
        actorRole: scope.isFull ? 'admin' : 'merch',
      }
    }
    case 'qc_submit': {
      if (!scope.roles.qc && !scope.isFull) return { ok: false, statusCode: 403, message: '无权提交表格4（质检反馈）' }
      if (fromStage !== 'pending_qc') return { ok: false, statusCode: 400, message: `当前阶段「${workflowStageLabel(fromStage)}」不允许提交质检结果` }
      if (overallResult !== 'Pass' && overallResult !== 'NG') {
        return { ok: false, statusCode: 400, message: '请完成必检项或指定综合检测结果（Pass/NG）' }
      }
      return {
        ok: true,
        toStage: overallResult === 'Pass' ? 'done' : 'rework',
        roundNo: currentRoundNo,
        actorRole: scope.isFull ? 'admin' : 'qc',
      }
    }
    case 'rework': {
      if (!scope.roles.merch && !scope.isFull) return { ok: false, statusCode: 403, message: '仅跟单员或管理员可发起NG返工' }
      if (fromStage !== 'rework') return { ok: false, statusCode: 400, message: '仅「NG待返工」状态可发起返工' }
      if (reworkTarget !== 'purchase' && reworkTarget !== 'qc') {
        return { ok: false, statusCode: 400, message: '请选择返工目标（外协采购或质检）' }
      }
      if (reworkTarget === 'purchase' && sampleSource === 'inhouse') {
        return { ok: false, statusCode: 400, message: '自产样品不可退回外协采购' }
      }
      return {
        ok: true,
        toStage: reworkTarget === 'purchase' ? 'pending_purchase' : 'pending_qc',
        roundNo: currentRoundNo + 1,
        actorRole: scope.isFull ? 'admin' : 'merch',
      }
    }
    case 'cancel': {
      const canCancel = scope.isFull || scope.roles.merch || (scope.roles.sales && fromStage === 'sales_draft')
      if (!canCancel) return { ok: false, statusCode: 403, message: '当前角色无权取消该样品单' }
      if (fromStage === 'done' || fromStage === 'cancelled') {
        return { ok: false, statusCode: 400, message: `当前阶段「${workflowStageLabel(fromStage)}」不可取消` }
      }
      return {
        ok: true,
        toStage: 'cancelled',
        roundNo: currentRoundNo,
        actorRole: scope.isFull ? 'admin' : scope.roles.merch ? 'merch' : 'sales',
      }
    }
    default:
      return { ok: false, statusCode: 400, message: '不支持的流程操作' }
  }
}

export function canUploadFileKind(scope: SampleProgressScope, kind: SampleFileKind): boolean {
  if (kind === 'datasheet') return scope.canViewCustomer && (scope.isFull || scope.roles.sales || scope.roles.merch)
  if (kind === 'datasheet_sanitized') return scope.isFull || scope.roles.sales || scope.roles.merch
  if (kind === 'qc_report') return scope.isFull || scope.roles.qc || scope.roles.merch
  return false
}

export function qcNotifyRoleTargets(sampleSource: SampleSource | null): Array<'sales' | 'merch' | 'purchase'> {
  if (sampleSource === 'inhouse') return ['sales', 'merch']
  return ['sales', 'merch', 'purchase']
}
