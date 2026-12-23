/**
 * 样品进度管控 4 表工作流共享配置与纯函数（与后端 sample-progress-policy.ts 契约一致）。
 * 无 Vue / DOM 依赖，供页面、抽屉组件及 Node 单测直接复用。
 */

export const SAMPLE_SOURCE_OPTIONS = [
  { value: 'inhouse', label: '自产' },
  { value: 'outsource', label: '外协' },
]

export const SAMPLE_SOURCE_LABELS = {
  inhouse: '自产',
  outsource: '外协',
}

export const WORKFLOW_STAGES = [
  'sales_draft',
  'pending_purchase',
  'pending_merch',
  'pending_qc',
  'rework',
  'done',
  'cancelled',
]

export const WORKFLOW_STAGE_META = {
  sales_draft: { label: '业务草稿', shortLabel: '业务草稿', color: 'neutral', step: 1 },
  pending_purchase: { label: '待外协采购', shortLabel: '待采购', color: 'warning', step: 2 },
  pending_merch: { label: '待跟单控制', shortLabel: '待跟单', color: 'info', step: 3 },
  pending_qc: { label: '待质检反馈', shortLabel: '待质检', color: 'primary', step: 4 },
  rework: { label: 'NG返工中', shortLabel: '返工中', color: 'error', step: 3 },
  done: { label: '已完成', shortLabel: '已完成', color: 'success', step: 5 },
  cancelled: { label: '已取消', shortLabel: '已取消', color: 'neutral', step: 0 },
}

export const WORKFLOW_STAGE_OPTIONS = WORKFLOW_STAGES.map((value) => ({
  value,
  label: WORKFLOW_STAGE_META[value].label,
}))

export const ON_TIME_STATUS_META = {
  on_time: { label: '准时交付', shortLabel: '准时', color: 'success' },
  overdue_1_5: { label: '逾期1-5天', shortLabel: '逾期1-5天', color: 'warning' },
  overdue_5_20: { label: '逾期6-20天', shortLabel: '逾期6-20天', color: 'warning' },
  overdue_20_30: { label: '逾期21-30天', shortLabel: '逾期21-30天', color: 'error' },
  overdue_30_plus: { label: '逾期30天以上', shortLabel: '逾期>30天', color: 'error' },
}

export const ON_TIME_STATUS_OPTIONS = Object.entries(ON_TIME_STATUS_META).map(([value, meta]) => ({
  value,
  label: meta.label,
}))

export const TEST_REQ_OPTIONS = [
  { value: 'YES', label: '是' },
  { value: 'NO', label: '否' },
]

export const TEST_RES_OPTIONS = [
  { value: 'Approval', label: 'Approval（通过）' },
  { value: 'NG', label: 'NG（不合格）' },
  { value: 'NA', label: 'NA（免检）' },
]

export const OVERALL_RESULT_OPTIONS = [
  { value: 'Pass', label: 'Pass（合格）' },
  { value: 'NG', label: 'NG（不合格）' },
]

export const SAMPLE_FILE_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.zip,.rar,.7z'
export const SAMPLE_FILE_MAX_BYTES = 50 * 1024 * 1024

export const SAMPLE_FILE_KINDS = {
  datasheet: {
    key: 'datasheet',
    label: '规格书原件',
    hint: '支持直接上传公司绿盾加密原件（无需先走解密审批）；可能包含客户名称/Logo，仅客户可见角色可访问',
    requiresCustomerScope: true,
  },
  datasheet_sanitized: {
    key: 'datasheet_sanitized',
    label: '脱敏规格书',
    hint: '去除客户名称/Logo 后的版本（非绿盾解密），供外协采购与质检下载',
    requiresCustomerScope: false,
  },
  qc_report: {
    key: 'qc_report',
    label: '质检报告',
    hint: '表格4 检测附件（支持 PDF / 图片 / Office / 压缩包，≤50MB）',
    requiresCustomerScope: false,
  },
}

export const WORKFLOW_TABS = [
  { value: 'all', label: '全部台账', icon: 'i-lucide-table-2' },
  { value: 'table1', label: '表格1·业务申请', icon: 'i-lucide-file-pen-line', role: 'sales' },
  { value: 'table2', label: '表格2·外协采购', icon: 'i-lucide-shopping-bag', role: 'purchase' },
  { value: 'table3', label: '表格3·跟单控制', icon: 'i-lucide-clipboard-check', role: 'merch' },
  { value: 'table4', label: '表格4·质检反馈', icon: 'i-lucide-microscope', role: 'qc' },
]

/** 客户敏感字段（无 canViewCustomer 权限时严禁展示或下发筛选） */
export const CUSTOMER_SENSITIVE_KEYS = new Set([
  'customerName',
  'customerCode',
  'datasheet',
  'datasheetName',
  'datasheetPath',
])

/** 供应商敏感字段（无 canViewSupplier 权限时隐藏） */
export const SUPPLIER_SENSITIVE_KEYS = new Set([
  'supplierCode',
  'supplierPartNo',
])

export const DEFAULT_RESTRICTED_SCOPE = {
  isFull: false,
  canViewCustomer: false,
  canViewSupplier: false,
  roles: {
    sales: false,
    purchase: false,
    merch: false,
    qc: false,
  },
  visibleFields: [],
  hiddenFields: ['customerName', 'customerCode', 'datasheet', 'datasheetName', 'datasheetPath', 'supplierCode', 'supplierPartNo'],
  editableStages: [],
}

/** 表格4 测试项映射（仅枚举项参与自动汇总） */
export const REQUIRED_TEST_RESULT_PAIRS = [
  { reqKey: 'reqAppearance', resKey: 'resAppearance', label: '外观检测' },
  { reqKey: 'reqElectrical', resKey: 'resElectrical', label: '电性测试' },
  { reqKey: 'reqAvalanche', resKey: 'resAvalanche', label: '雪崩测试' },
]

/** 表格1-4 各自对应的核心列集合（按台账字段 key） */
export const TABLE_VIEW_KEYS = {
  table1: [
    'sampleNo', 'sampleSource', 'workflowStage', 'roundNo',
    'sampleRequiredDate', 'customerCode', 'customerName', 'productApplication',
    'partNo', 'packageName', 'quantity', 'unit', 'otherSpec',
    'datasheetName', 'datasheetSanitizedName', 'salesperson', 'country', 'city',
    'customerType', 'brandRequirement', 'gradeRequirement', 'sampleOrderDate', 'remark',
  ],
  table2: [
    'sampleNo', 'sampleSource', 'workflowStage', 'roundNo',
    'sampleRequiredDate', 'customerCode', 'customerName', 'productApplication',
    'partNo', 'packageName', 'quantity', 'otherSpec', 'datasheetSanitizedName',
    'supplierCode', 'supplierPartNo', 'batchNo', 'actualDeliveryDate', 'buyer', 'remark',
  ],
  table3: [
    'sampleNo', 'sampleSource', 'workflowStage', 'roundNo',
    'sampleRequiredDate', 'customerCode', 'customerName', 'productApplication',
    'partNo', 'packageName', 'otherSpec', 'supplierCode', 'supplierPartNo', 'batchNo',
    'expectedDeliveryDate', 'actualDeliveryDate', 'onTimeStatus',
    'reqAppearance', 'reqChipSize', 'reqElectrical', 'reqAvalanche', 'reqOther',
    'merchandiser', 'actualArrivalQty', 'deliveryStatus', 'testQty', 'retainedQty',
    'shippingStatus', 'remark',
  ],
  table4: [
    'sampleNo', 'sampleSource', 'workflowStage', 'roundNo',
    'sampleRequiredDate', 'customerCode', 'customerName', 'partNo', 'packageName',
    'otherSpec', 'datasheetSanitizedName', 'expectedDeliveryDate', 'onTimeStatus',
    'reqAppearance', 'reqChipSize', 'reqElectrical', 'reqAvalanche', 'reqOther',
    'resAppearance', 'resChipSize', 'resElectrical', 'resAvalanche', 'resOther',
    'overallResult', 'qcReportName', 'testOwner', 'remark',
  ],
}

/** 额外的新流程网格列定义（放在 shared 模块以保持主页面原有 33 列结构与单测兼容） */
export const WORKFLOW_EXTRA_GRID_COLUMNS = [
  { key: 'sampleNo', header: '样单号', readonly: true, size: 138, minSize: 120, maxSize: 180 },
  {
    key: 'sampleSource',
    header: '来源',
    type: 'select',
    items: SAMPLE_SOURCE_OPTIONS,
    readonly: true,
    size: 72,
    minSize: 64,
    maxSize: 100,
  },
  {
    key: 'workflowStage',
    header: '管控阶段',
    type: 'select',
    items: WORKFLOW_STAGE_OPTIONS,
    readonly: true,
    size: 98,
    minSize: 84,
    maxSize: 130,
  },
  { key: 'roundNo', header: '轮次', type: 'number', readonly: true, size: 60, minSize: 52, maxSize: 80 },
  { key: 'customerCode', header: '客户编号', size: 104, minSize: 84, maxSize: 160 },
  { key: 'otherSpec', header: '其他(芯片/脚尺寸)', size: 136, minSize: 100, maxSize: 240 },
  { key: 'datasheetName', header: '规格书原件', readonly: true, size: 136, minSize: 100, maxSize: 220 },
  { key: 'datasheetSanitizedName', header: '脱敏规格书', readonly: true, size: 136, minSize: 100, maxSize: 220 },
  { key: 'supplierPartNo', header: '供应商型号', size: 118, minSize: 90, maxSize: 200 },
  { key: 'batchNo', header: '批次号', size: 100, minSize: 80, maxSize: 160 },
  { key: 'expectedDeliveryDate', header: '预计交期日', type: 'date', size: 106, minSize: 96, maxSize: 140 },
  {
    key: 'onTimeStatus',
    header: '准时交付',
    type: 'select',
    items: ON_TIME_STATUS_OPTIONS,
    readonly: true,
    size: 104,
    minSize: 88,
    maxSize: 140,
  },
  { key: 'reqAppearance', header: '要-外观', type: 'select', items: TEST_REQ_OPTIONS, size: 76, minSize: 66, maxSize: 100 },
  { key: 'reqChipSize', header: '要-芯片尺寸', type: 'select', items: TEST_REQ_OPTIONS, size: 92, minSize: 76, maxSize: 120 },
  { key: 'reqElectrical', header: '要-电性', type: 'select', items: TEST_REQ_OPTIONS, size: 76, minSize: 66, maxSize: 100 },
  { key: 'reqAvalanche', header: '要-雪崩', type: 'select', items: TEST_REQ_OPTIONS, size: 76, minSize: 66, maxSize: 100 },
  { key: 'reqOther', header: '要-其他', size: 110, minSize: 84, maxSize: 200 },
  { key: 'resAppearance', header: '果-外观', type: 'select', items: TEST_RES_OPTIONS, size: 102, minSize: 82, maxSize: 140 },
  { key: 'resChipSize', header: '果-芯片尺寸', size: 100, minSize: 80, maxSize: 160 },
  { key: 'resElectrical', header: '果-电性', type: 'select', items: TEST_RES_OPTIONS, size: 102, minSize: 82, maxSize: 140 },
  { key: 'resAvalanche', header: '果-雪崩', type: 'select', items: TEST_RES_OPTIONS, size: 102, minSize: 82, maxSize: 140 },
  { key: 'resOther', header: '其他测试结果', size: 128, minSize: 96, maxSize: 220 },
  { key: 'overallResult', header: '综合结果', type: 'select', items: OVERALL_RESULT_OPTIONS, size: 92, minSize: 76, maxSize: 120 },
  { key: 'qcReportName', header: '质检报告', readonly: true, size: 132, minSize: 96, maxSize: 220 },
]

export const ROUND_ACTION_LABELS = {
  create: '创建样单',
  submit: '提交表格1',
  merch_assign_purchase: '跟单转外协采购',
  purchase_submit: '提交表格2',
  merch_submit: '提交表格3送检',
  qc_submit: '提交表格4结果',
  rework: '发起NG返工',
  cancel: '取消样单',
  update: '更新信息',
}

export const ACTOR_ROLE_LABELS = {
  admin: '管理员',
  full: '全权限',
  sales: '业务员',
  purchase: '外协采购',
  merch: '跟单员',
  qc: '质检员',
}

function parseYmdUtcMs(value) {
  if (!value) return null
  const text = String(value).trim().slice(0, 10)
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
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

/** 计算两个 YYYY-MM-DD 日期之间的自然日差（actual - required） */
export function diffCalendarDays(actualYmd, requiredYmd) {
  const actualMs = parseYmdUtcMs(actualYmd)
  const requiredMs = parseYmdUtcMs(requiredYmd)
  if (actualMs == null || requiredMs == null) return null
  return Math.round((actualMs - requiredMs) / 86400000)
}

/**
 * 与后端一致的准时交付计算：
 * COALESCE(actualDeliveryDate, expectedDeliveryDate) vs sampleRequiredDate
 * diff<=0 → on_time, 1..5 → overdue_1_5, 6..20 → overdue_5_20, 21..30 → overdue_20_30, >30 → overdue_30_plus
 */
export function computeOnTimeStatus(row) {
  const deliveryDate = row?.actualDeliveryDate || row?.expectedDeliveryDate || null
  const requiredDate = row?.sampleRequiredDate || null
  const diff = diffCalendarDays(deliveryDate, requiredDate)
  if (diff == null) return null
  if (diff <= 0) return 'on_time'
  if (diff <= 5) return 'overdue_1_5'
  if (diff <= 20) return 'overdue_5_20'
  if (diff <= 30) return 'overdue_20_30'
  return 'overdue_30_plus'
}

export function getOnTimeStatusMeta(status) {
  if (!status) return null
  return ON_TIME_STATUS_META[status] || { label: String(status), shortLabel: String(status), color: 'neutral' }
}

export function getWorkflowStageMeta(stage) {
  const key = stage || 'sales_draft'
  return WORKFLOW_STAGE_META[key] || { label: String(key), shortLabel: String(key), color: 'neutral', step: 0 }
}

export function getSampleSourceLabel(source) {
  if (!source) return '待跟单判定'
  return SAMPLE_SOURCE_LABELS[source] || String(source)
}

/**
 * 与后端 sample-progress-policy.ts 完全一致的综合结果推导：
 * - 任意必检项（req_*='YES'）结果为 NG -> 'NG'
 * - 所有必检项均通过（枚举项 Approval；芯片尺寸为非空且非 NA/N/A 且非 NG），且至少勾选一项 -> 'Pass'
 * - 其余返回 null
 */
function isReqYes(value) {
  const upper = String(value ?? '').trim().toUpperCase()
  return upper === 'YES' || upper === '是' || upper === 'Y' || upper === '1' || upper === 'TRUE'
}

export function computeOverallResult(row) {
  let checkedCount = 0
  let approvedCount = 0
  let hasNg = false

  for (const { reqKey, resKey } of REQUIRED_TEST_RESULT_PAIRS) {
    if (!isReqYes(row?.[reqKey])) continue
    checkedCount += 1
    const val = String(row?.[resKey] ?? '').trim().toUpperCase()
    if (val === 'NG') hasNg = true
    else if (val === 'APPROVAL') approvedCount += 1
  }

  if (isReqYes(row?.reqChipSize)) {
    checkedCount += 1
    const val = String(row?.resChipSize ?? '').trim()
    const upper = val.toUpperCase()
    if (upper === 'NG') hasNg = true
    else if (val && upper !== 'NA' && upper !== 'N/A') approvedCount += 1
  }

  if (hasNg) return 'NG'
  if (checkedCount > 0 && approvedCount === checkedCount) return 'Pass'
  return null
}

/** 判断某字段是否在当前权限 scope 下必须隐藏 */
export function isFieldHiddenByScope(key, scope = DEFAULT_RESTRICTED_SCOPE) {
  const s = scope || DEFAULT_RESTRICTED_SCOPE
  if (s.isFull) return false
  if (Array.isArray(s.hiddenFields) && s.hiddenFields.includes(key)) return true
  if (!s.canViewCustomer && CUSTOMER_SENSITIVE_KEYS.has(key)) return true
  if (!s.canViewSupplier && SUPPLIER_SENSITIVE_KEYS.has(key)) return true
  return false
}

/** 根据用户 scope 计算可见的流程页签 */
export function getAvailableTabs(scope = DEFAULT_RESTRICTED_SCOPE) {
  const s = scope || DEFAULT_RESTRICTED_SCOPE
  if (s.isFull) return WORKFLOW_TABS
  const roles = s.roles || {}
  return WORKFLOW_TABS.filter((tab) => {
    if (tab.value === 'all') return true
    return Boolean(tab.role && roles[tab.role])
  }).map((tab) => (
    tab.value === 'all' ? { ...tab, label: '我的台账' } : tab
  ))
}

/** 构造在指定页签和权限 scope 下应渲染的网格列与分区组 */
export function filterGridColumnsByScopeAndTab({
  baseColumns = [],
  baseGroups = [],
  tab = 'all',
  scope = DEFAULT_RESTRICTED_SCOPE,
}) {
  const extraByKey = new Map(WORKFLOW_EXTRA_GRID_COLUMNS.map((col) => [col.key, col]))
  const baseByKey = new Map(baseColumns.map((col) => [col.key, col]))

  let candidateColumns
  if (tab === 'all') {
    const leadingKeys = ['sampleNo', 'sampleSource', 'workflowStage', 'roundNo']
    const leading = leadingKeys.map((key) => extraByKey.get(key)).filter(Boolean)
    const remainingExtra = WORKFLOW_EXTRA_GRID_COLUMNS.filter((col) => !leadingKeys.includes(col.key))
    candidateColumns = [...leading, ...baseColumns, ...remainingExtra]
  } else {
    const keys = TABLE_VIEW_KEYS[tab] || []
    candidateColumns = keys
      .map((key) => extraByKey.get(key) || baseByKey.get(key))
      .filter(Boolean)
  }

  const columns = candidateColumns.filter((col) => !isFieldHiddenByScope(col.key, scope))
  const visibleKeys = new Set(columns.map((col) => col.key))

  const mergedGroups = tab === 'all'
    ? [
        { name: '流程管控', tone: 'slate', color: '#f1f5f9', keys: ['sampleNo', 'sampleSource', 'workflowStage', 'roundNo'] },
        ...baseGroups,
        {
          name: '新管控扩展',
          tone: 'amber',
          color: '#fef9c3',
          keys: WORKFLOW_EXTRA_GRID_COLUMNS
            .map((col) => col.key)
            .filter((key) => !['sampleNo', 'sampleSource', 'workflowStage', 'roundNo'].includes(key)),
        },
      ]
    : []

  const groups = mergedGroups
    .map((group) => ({
      ...group,
      keys: (group.keys || []).filter((key) => visibleKeys.has(key)),
    }))
    .filter((group) => group.keys.length > 0)

  return { columns, groups }
}

/**
 * 判断抽屉内某张表（sectionKey: table1|table2|table3|table4）对当前用户与单据是否处于可填写（黄色高亮）状态。
 */
export function canEditSection(sectionKey, row, scope = DEFAULT_RESTRICTED_SCOPE) {
  const s = scope || DEFAULT_RESTRICTED_SCOPE
  const roles = s.roles || {}
  const editableStages = Array.isArray(s.editableStages) ? s.editableStages : []
  const stage = row?.workflowStage || 'sales_draft'
  const isNew = !row?.id

  if (stage === 'cancelled') return false

  if (sectionKey === 'table1') {
    if (!isNew && stage !== 'sales_draft') return false
    return Boolean(s.isFull || roles.sales || editableStages.includes('sales_draft'))
  }
  if (sectionKey === 'table2') {
    if (row?.sampleSource !== 'outsource') return false
    if (stage !== 'pending_purchase') return false
    return Boolean(s.isFull || roles.purchase || editableStages.includes('pending_purchase'))
  }
  if (sectionKey === 'table3') {
    if (!['pending_merch', 'rework'].includes(stage)) return false
    return Boolean(s.isFull || roles.merch || editableStages.includes('pending_merch'))
  }
  if (sectionKey === 'table4') {
    if (stage !== 'pending_qc') return false
    return Boolean(s.isFull || roles.qc || editableStages.includes('pending_qc'))
  }
  return false
}

/** 计算当前单据在抽屉底部可执行的流程动作 */
export function getAllowedTransitions(row, scope = DEFAULT_RESTRICTED_SCOPE) {
  const s = scope || DEFAULT_RESTRICTED_SCOPE
  const roles = s.roles || {}
  const stage = row?.workflowStage || 'sales_draft'
  const isNew = !row?.id
  const canMerchOrFull = Boolean(s.isFull || roles.merch)

  if (stage === 'cancelled') {
    return {
      canSubmit: false,
      canMerchAssignPurchase: false,
      canPurchaseSubmit: false,
      canMerchSubmit: false,
      canQcSubmit: false,
      canRework: false,
      canCancel: false,
    }
  }

  return {
    canSubmit: canEditSection('table1', row, s) && (!isNew || true),
    canMerchAssignPurchase: !isNew && canEditSection('table3', row, s),
    canPurchaseSubmit: !isNew && canEditSection('table2', row, s),
    canMerchSubmit: !isNew && canEditSection('table3', row, s),
    canQcSubmit: !isNew && canEditSection('table4', row, s),
    canRework: !isNew && canMerchOrFull && stage === 'rework',
    canCancel: !isNew && Boolean(s.isFull || roles.merch || (roles.sales && stage === 'sales_draft')) && stage !== 'done',
  }
}

/**
 * 生成 4 表流程可视化步骤条数据：
 * 业务申请 → 跟单分流（定自产/外协）→ 外协采购（自产自动跳过）→ 质检反馈 → 完成归档
 */
export function buildWorkflowSteps(row) {
  const stage = row?.workflowStage || 'sales_draft'
  const isInhouse = row?.sampleSource === 'inhouse'
  const isOutsource = row?.sampleSource === 'outsource'
  const isCancelled = stage === 'cancelled'
  const isRework = stage === 'rework'

  const stageOrder = {
    sales_draft: 1,
    pending_merch: 2,
    pending_purchase: 3,
    pending_qc: 4,
    rework: 2,
    done: 5,
    cancelled: 0,
  }
  const currentOrder = stageOrder[stage] ?? 1

  const resolveState = (stepNum, skipped = false) => {
    if (skipped) return 'skipped'
    if (isCancelled) return 'cancelled'
    if (stepNum < currentOrder) return 'completed'
    if (stepNum === currentOrder) return isRework ? 'rework' : (stage === 'done' ? 'completed' : 'active')
    return 'upcoming'
  }

  return [
    { key: 'table1', title: '1. 业务申请', subtitle: '填写样品需求', state: resolveState(1) },
    {
      key: 'table3',
      title: '2. 跟单分流',
      subtitle: isInhouse ? '跟单控制（自产）' : (isOutsource ? '跟单控制（外协）' : '定自产/外协'),
      state: resolveState(2),
    },
    {
      key: 'table2',
      title: '3. 外协采购',
      subtitle: isInhouse ? '自产跳过' : '仅外协需采购',
      state: resolveState(3, isInhouse),
    },
    { key: 'table4', title: '4. 质检反馈', subtitle: '检测并出报告', state: resolveState(4) },
    {
      key: 'done',
      title: stage === 'done' && row?.overallResult === 'NG' ? 'NG待处理' : (isRework ? 'NG返工' : '5. 完成'),
      subtitle: isCancelled ? '已取消' : (stage === 'done' ? (row?.overallResult || '已结案') : '闭环归档'),
      state: stage === 'done' ? (row?.overallResult === 'NG' ? 'rework' : 'completed') : (isRework ? 'rework' : resolveState(5)),
    },
  ]
}

/** 按表格阶段提取可提交字段，同时按 scope 过滤掉敏感隐藏字段 */
export function buildSamplePayloadForStage(stageKey, form = {}, scope = DEFAULT_RESTRICTED_SCOPE) {
  const stageFieldMap = {
    table1: [
      'sampleSource', 'sampleRequiredDate', 'customerCode', 'customerName',
      'productApplication', 'partNo', 'packageName', 'quantity', 'unit',
      'otherSpec', 'datasheetName', 'datasheetPath',
      'datasheetSanitizedName', 'datasheetSanitizedPath',
      'salesperson', 'country', 'city', 'customerType',
      'brandRequirement', 'gradeRequirement', 'remark',
    ],
    table2: [
      'supplierCode', 'supplierPartNo', 'batchNo', 'actualDeliveryDate', 'buyer', 'remark',
    ],
    table3: [
      'sampleSource', 'expectedDeliveryDate', 'reqAppearance', 'reqChipSize', 'reqElectrical',
      'reqAvalanche', 'reqOther', 'merchandiser', 'actualArrivalQty',
      'deliveryStatus', 'testQty', 'retainedQty', 'shippingStatus', 'remark',
    ],
    table4: [
      'resAppearance', 'resChipSize', 'resElectrical', 'resAvalanche', 'resOther',
      'overallResult', 'qcReportName', 'qcReportPath', 'testOwner', 'remark',
    ],
  }

  const keys = stageFieldMap[stageKey] || []
  const payload = {}
  for (const key of keys) {
    if (isFieldHiddenByScope(key, scope)) continue
    if (Object.prototype.hasOwnProperty.call(form, key)) {
      payload[key] = form[key] === '' ? null : form[key]
    }
  }
  return payload
}

/** 生成幂等 requestId */
export function buildTransitionRequestId(action, sampleId, roundNo = 1) {
  const rand = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  return `sp-${sampleId || 'new'}-r${roundNo}-${action}-${rand}`.slice(0, 80)
}

export function formatRoundActionLabel(action) {
  return ROUND_ACTION_LABELS[action] || String(action || '流转')
}

export function formatActorRoleLabel(role) {
  if (!role) return ''
  return ACTOR_ROLE_LABELS[role] || String(role)
}

export function extractDownloadFilename(contentDisposition, fallback = 'download') {
  const raw = String(contentDisposition || '')
  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(raw)
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim())
    } catch {
      return utf8Match[1].trim()
    }
  }
  const plainMatch = /filename="?([^";]+)"?/i.exec(raw)
  return plainMatch?.[1]?.trim() || fallback
}

function normalizeBatchPasteDate(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return ''
  const m = /(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/.exec(s)
  if (!m) return ''
  const normalized = `${m[1]}-${String(Number(m[2])).padStart(2, '0')}-${String(Number(m[3])).padStart(2, '0')}`
  return parseYmdUtcMs(normalized) != null ? normalized : ''
}

const BATCH_PASTE_HEADER_MAP = {
  partno: 'partNo',
  ctkpartno: 'partNo',
  产品型号: 'partNo',
  型号: 'partNo',
  料号: 'partNo',
  封装: 'packageName',
  package: 'packageName',
  数量: 'quantity',
  qty: 'quantity',
  单位: 'unit',
  unit: 'unit',
  产品应用: 'productApplication',
  应用: 'productApplication',
  application: 'productApplication',
  其他: 'otherSpec',
  其他要求: 'otherSpec',
  芯片尺寸: 'otherSpec',
  交期: 'sampleRequiredDate',
  交期要求: 'sampleRequiredDate',
  交期要求日期: 'sampleRequiredDate',
  样品需求日: 'sampleRequiredDate',
  规格书: 'datasheet',
  datasheet: 'datasheet',
  备注: 'remark',
  remark: 'remark',
  来源: 'sampleSource',
  样单来源: 'sampleSource',
}

const BATCH_PASTE_DEFAULT_ORDER = [
  'partNo',
  'packageName',
  'quantity',
  'unit',
  'productApplication',
  'otherSpec',
  'sampleRequiredDate',
  'datasheet',
]

function normalizePastedSource(raw) {
  const s = String(raw ?? '').trim().toLowerCase()
  if (!s) return ''
  if (s === 'inhouse' || s.includes('自产') || s.includes('自制')) return 'inhouse'
  if (s === 'outsource' || s.includes('外协') || s.includes('外购')) return 'outsource'
  return ''
}

/**
 * 解析从 Excel/表格复制的制表符多行文本为批量新建样单的明细行。
 * - 自动识别首行是否为表头（含 型号/封装/数量 等关键词），若为表头按表头列映射；
 * - 否则按默认列顺序映射：[产品型号, 封装, 数量, 单位, 产品应用, 其他要求, 交期要求, 规格书]。
 */
export function parseSampleBatchPasteText(rawText, defaults = {}) {
  const text = String(rawText ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const rawLines = text
    .split('\n')
    .map((line) => line.split('\t').map((cell) => cell.trim()))
    .filter((cells) => cells.some(Boolean))

  if (!rawLines.length) return []

  const firstLineMapped = rawLines[0].map((cell) => {
    const key = cell.toLowerCase().replace(/[\s()（）_/-]+/g, '')
    return BATCH_PASTE_HEADER_MAP[key] || null
  })
  const matchedHeaderCount = firstLineMapped.filter(Boolean).length
  const hasHeader = matchedHeaderCount >= 2 && firstLineMapped.includes('partNo')
  const columnKeys = hasHeader ? firstLineMapped : BATCH_PASTE_DEFAULT_ORDER
  const dataLines = hasHeader ? rawLines.slice(1) : rawLines

  const defaultSource = defaults.sampleSource || ''
  const defaultUnit = defaults.unit || 'PCS'
  const defaultRequiredDate = defaults.sampleRequiredDate || ''

  return dataLines
    .map((cells) => {
      const row = {
        sampleSource: defaultSource,
        partNo: '',
        packageName: '',
        quantity: '',
        unit: defaultUnit,
        productApplication: '',
        otherSpec: '',
        sampleRequiredDate: defaultRequiredDate,
        datasheet: '',
        datasheetName: '',
        datasheetPath: '',
        remark: '',
      }
      columnKeys.forEach((fieldKey, idx) => {
        if (!fieldKey) return
        const val = cells[idx] ?? ''
        if (!val) return
        if (fieldKey === 'sampleRequiredDate') {
          const d = normalizeBatchPasteDate(val)
          if (d) row.sampleRequiredDate = d
        } else if (fieldKey === 'sampleSource') {
          const src = normalizePastedSource(val)
          if (src) row.sampleSource = src
        } else {
          row[fieldKey] = val
        }
      })
      return row
    })
    .filter((row) => row.partNo || row.packageName || row.quantity || row.productApplication || row.datasheet)
}
