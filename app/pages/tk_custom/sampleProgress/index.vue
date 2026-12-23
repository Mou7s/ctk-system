<template>
  <div class="app-container absolute inset-0 flex min-h-0 flex-col gap-2.5 overflow-y-auto p-3.5 lg:p-4">
    <!-- Top Workspace Header: Perspective Tabs + Role/Security Badges + Actions + Unified Workflow KPI Strip -->
    <div class="shrink-0 rounded-xl border border-default bg-[var(--app-surface)] px-3.5 py-2.5 shadow-xs">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2.5">
          <TkSegmented
            v-model="activeTab"
            :items="availableTabs"
            label="样品管控视角"
            size="sm"
          />
          <div class="hidden h-4 w-px bg-default sm:block" aria-hidden="true" />
          <div class="flex flex-wrap items-center gap-1.5 text-xs">
            <UBadge
              v-if="!userScope.canViewCustomer"
              color="warning"
              variant="soft"
              size="xs"
              icon="i-lucide-shield-check"
            >
              客户信息已脱敏
            </UBadge>
            <UBadge
              v-if="userScope.isFull"
              color="primary"
              variant="subtle"
              size="xs"
            >
              全权限视图
            </UBadge>
            <UBadge
              v-for="roleBadge in activeRoleBadges"
              :key="roleBadge"
              color="neutral"
              variant="subtle"
              size="xs"
            >
              {{ roleBadge }}
            </UBadge>
          </div>
        </div>

        <!-- Single Create Entry + Restrained Utility Actions -->
        <div class="flex flex-wrap items-center gap-1.5">
          <UButton
            v-if="canCreateWorkflowSample"
            size="sm"
            color="primary"
            icon="i-lucide-file-plus-2"
            @click="openCreateDrawer"
          >
            新建样单
          </UButton>
          <UButton v-if="canImport" size="sm" color="neutral" variant="outline" icon="i-lucide-upload" :loading="importing" @click="fileInput?.click()">导入</UButton>
          <UButton v-if="canQuery" size="sm" color="neutral" variant="outline" icon="i-lucide-download" @click="handleExport">导出</UButton>
          <UButton v-if="canRemove" size="sm" color="error" variant="ghost" icon="i-lucide-trash-2" @click="removeSelectedRows">删除选中</UButton>
          <input ref="fileInput" type="file" accept=".xlsx,.xls" class="hidden" @change="handleImportFile" />
        </div>
      </div>

      <!-- Unified Workflow KPI Strip (Single Source of Truth: workflowStage + overdue) -->
      <div class="mt-2.5 grid grid-cols-2 gap-1.5 border-t border-default pt-2.5 sm:grid-cols-4 xl:grid-cols-8">
        <button
          v-for="card in workflowKpiCards"
          :key="card.key"
          type="button"
          class="group flex items-baseline justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors"
          :class="isKpiCardActive(card)
            ? 'border-primary/50 bg-primary/8 dark:bg-primary/15'
            : 'border-transparent bg-elevated/60 hover:border-default hover:bg-elevated dark:bg-white/[0.03] dark:hover:bg-white/[0.06]'"
          @click="handleKpiCardClick(card)"
        >
          <span class="truncate text-[11px] font-medium text-muted group-hover:text-default">{{ card.label }}</span>
          <span class="font-mono text-base font-semibold tabular-nums" :class="card.className">
            {{ summary[card.summaryKey] || 0 }}
          </span>
        </button>
      </div>
    </div>

    <!-- Compact Single-Row Filter Bar -->
    <div class="search-form-premium shrink-0 rounded-xl border border-default bg-[var(--app-surface)] px-3.5 py-2 shadow-xs">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <!-- Source Quick Toggle -->
          <div class="inline-flex items-center rounded-lg border border-default bg-elevated/50 p-0.5 dark:bg-white/[0.03]">
            <UButton
              v-for="opt in sourceQuickOptions"
              :key="opt.value"
              size="xs"
              :color="queryParams.sampleSource === opt.value ? opt.activeColor : 'neutral'"
              :variant="queryParams.sampleSource === opt.value ? 'soft' : 'ghost'"
              @click="queryParams.sampleSource = opt.value"
            >
              {{ opt.label }}
            </UButton>
          </div>

          <UInput
            v-model="queryParams.keyword"
            size="sm"
            icon="i-lucide-search"
            class="w-56"
            :placeholder="keywordPlaceholder"
            clearable
          />
          <USelect v-model="salespersonFilterValue" size="sm" :items="salespersonFilterItems" value-key="value" label-key="label" placeholder="业务员" class="w-32" />
          <USelect v-model="countryFilterValue" size="sm" :items="countryFilterItems" value-key="value" label-key="label" placeholder="国家" class="w-28" />

          <!-- Native UPopover + UCalendar range picker (no TkDate* wrapper) -->
          <UPopover v-model:open="dateRangeOpen" :content="{ align: 'start' }">
            <UButton
              size="sm"
              color="neutral"
              variant="outline"
              icon="i-lucide-calendar"
              trailing-icon="i-lucide-chevron-down"
              class="w-56 justify-between font-normal"
            >
              <span class="min-w-0 truncate tabular-nums" :class="sampleOrderDateRangeText ? 'text-highlighted' : 'text-dimmed'">
                {{ sampleOrderDateRangeText || '下单日期范围' }}
              </span>
            </UButton>
            <template #content>
              <div>
                <div class="flex flex-wrap gap-1 border-b border-default p-2 sm:hidden">
                  <UButton
                    v-for="preset in DATE_RANGE_PRESETS"
                    :key="preset.label"
                    :label="preset.label"
                    size="xs"
                    :color="isPresetSelected(sampleOrderDateRange, preset) ? 'primary' : 'neutral'"
                    :variant="isPresetSelected(sampleOrderDateRange, preset) ? 'soft' : 'ghost'"
                    @click="applyDatePreset(preset)"
                  />
                  <UButton
                    v-if="sampleOrderDateRange.length === 2"
                    label="清除"
                    size="xs"
                    color="error"
                    variant="ghost"
                    @click="clearDateRange"
                  />
                </div>
                <div class="flex items-stretch divide-x divide-default">
                  <div class="hidden flex-col justify-center py-2 sm:flex">
                    <UButton
                      v-for="preset in DATE_RANGE_PRESETS"
                      :key="preset.label"
                      :label="preset.label"
                      color="neutral"
                      variant="ghost"
                      class="rounded-none px-4"
                      :class="isPresetSelected(sampleOrderDateRange, preset) ? 'bg-elevated font-medium text-highlighted' : 'hover:bg-elevated/50'"
                      truncate
                      @click="applyDatePreset(preset)"
                    />
                    <UButton
                      v-if="sampleOrderDateRange.length === 2"
                      label="清除"
                      color="neutral"
                      variant="ghost"
                      class="rounded-none px-4 text-error hover:bg-elevated/50"
                      truncate
                      @click="clearDateRange"
                    />
                  </div>
                  <UCalendar
                    :model-value="dateRangeCalendar"
                    range
                    :number-of-months="calendarMonths"
                    locale="zh-CN"
                    class="p-2"
                    @update:model-value="onDateRangePick"
                  />
                </div>
              </div>
            </template>
          </UPopover>

          <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-rotate-ccw" @click="resetQuery">重置</UButton>
        </div>

        <div class="flex items-center gap-2">
          <UButton v-if="gridFilterCount > 0" color="primary" variant="soft" size="xs" icon="i-lucide-filter-x" @click="clearGridFilters">
            清除本页筛选 ({{ gridFilterCount }})
          </UButton>
          <span class="hidden text-[11px] text-dimmed 2xl:inline">
            双击行或点行尾「办理」进入审批流抽屉
          </span>
        </div>
      </div>
    </div>

    <!-- Read-Only Ledger Grid (All Mutations Go Through Workflow Drawer) -->
    <div class="table-container-premium min-h-[420px] flex-1 overflow-hidden rounded-xl border border-default bg-[var(--app-surface)] shadow-xs">
      <TkSampleProgressGrid
        ref="sampleGridRef"
        :rows="sampleList"
        :fields="visibleFieldColumns"
        :readonly="loading"
        :view-only="true"
        :can-remove="canRemove"
        :groups="visibleColumnGroups"
        @action="handleGridAction"
        @filter="handleGridFilter"
      />
    </div>

    <pagination
      v-show="total > 0"
      :total="total"
      v-model:page="pageModel"
      v-model:limit="pageSizeModel"
      class="shrink-0"
      @pagination="getList"
    />

    <!-- Batch Create Modal (Header + Multi-Row Table, similar to Quotation) -->
    <TkSampleProgressBatchModal
      v-model="batchModalOpen"
      :scope="userScope"
      :default-salesperson="defaultSalespersonName"
      :can-import="canImport"
      @saved="handleDrawerSaved"
    />

    <!-- 4-Stage Workflow Drawer (Single Entry for Edit / Transition / Files / Rework) -->
    <TkSampleProgressDrawer
      v-model="drawerOpen"
      :record="activeDrawerRow"
      :mode="drawerMode"
      :scope="userScope"
      @saved="handleDrawerSaved"
      @transitioned="handleDrawerTransitioned"
    />
  </div>
</template>

<script setup name="SampleProgress">
import { useTkListQuery } from '@ctk-system/composables'
import { TkSegmented } from '@ctk-system/ui'
import {
  DEFAULT_RESTRICTED_SCOPE,
  filterGridColumnsByScopeAndTab,
  getAvailableTabs,
} from '@/packages/shared/sampleProgressWorkflow.js'
import {
  DATE_RANGE_PRESETS,
  calendarToArray,
  isPresetSelected,
  presetToArray,
  rangeArrayToCalendar,
  rangeDisplayText,
  useCalendarMonths,
} from '@/packages/shared/dateRange'
import { hasStaticPermission } from '@/router/static-navigation'
import useUserStore from '@/store/modules/user'
import TkSampleProgressGrid from '@/packages/ui/TkSampleProgressGrid.vue'
import TkSampleProgressDrawer from '@/packages/ui/TkSampleProgressDrawer.vue'
import TkSampleProgressBatchModal from '@/packages/ui/TkSampleProgressBatchModal.vue'

import {
  deleteSampleProgress,
  getSampleProgressMyScope,
  getSampleProgressOptions,
  getSampleProgressSummary,
  importSampleProgress,
  listSampleProgress,
} from '@/api/tk_custom/sampleProgress.js'

const toast = useToast()
const { proxy } = getCurrentInstance()
const userStore = useUserStore()
const fileInput = ref(null)
const sampleGridRef = ref(null)
const importing = ref(false)
const gridFilterCount = ref(0)
const activeTab = ref('all')
const userScope = ref({ ...DEFAULT_RESTRICTED_SCOPE })
const drawerOpen = ref(false)
const batchModalOpen = ref(false)
const drawerMode = ref('view')
const activeDrawerRow = ref(null)
const defaultSalespersonName = computed(() => String(userStore.nickName || userStore.name || '').trim())
const dateRangeOpen = ref(false)
const calendarMonths = useCalendarMonths()
const dateRangeCalendar = shallowRef(null)

const summary = reactive({
  total: 0,
  salesDraft: 0,
  pendingPurchase: 0,
  pendingMerch: 0,
  pendingQc: 0,
  rework: 0,
  done: 0,
  overdue: 0,
})
const filterKeys = ['keyword', 'sampleSource', 'workflowStage', 'salesperson', 'country', 'sampleOrderDateFrom', 'sampleOrderDateTo', 'overdue']
let listErrorNotified = false
let filterSearchTimer = null
let suppressFilterWatch = false

const workflowKpiCards = [
  { key: 'total', label: '全部样单', summaryKey: 'total', className: 'text-primary', stage: '', overdue: false },
  { key: 'sales_draft', label: '业务草稿', summaryKey: 'salesDraft', className: 'text-sky-600 dark:text-sky-400', stage: 'sales_draft', overdue: false },
  { key: 'pending_purchase', label: '待外协采购', summaryKey: 'pendingPurchase', className: 'text-amber-600 dark:text-amber-400', stage: 'pending_purchase', overdue: false },
  { key: 'pending_merch', label: '待跟单控制', summaryKey: 'pendingMerch', className: 'text-indigo-600 dark:text-indigo-400', stage: 'pending_merch', overdue: false },
  { key: 'pending_qc', label: '待质检反馈', summaryKey: 'pendingQc', className: 'text-violet-600 dark:text-violet-400', stage: 'pending_qc', overdue: false },
  { key: 'rework', label: 'NG返工', summaryKey: 'rework', className: 'text-rose-600 dark:text-rose-400', stage: 'rework', overdue: false },
  { key: 'done', label: '已完成', summaryKey: 'done', className: 'text-emerald-600 dark:text-emerald-400', stage: 'done', overdue: false },
  { key: 'overdue', label: '逾期未完成', summaryKey: 'overdue', className: 'text-red-600 dark:text-red-400', stage: '', overdue: true },
]

const sourceQuickOptions = [
  { label: '全部来源', value: '', activeColor: 'primary' },
  { label: '自产', value: 'inhouse', activeColor: 'info' },
  { label: '外协', value: 'outsource', activeColor: 'warning' },
]

const statusItems = [
  { label: '已登记', value: 'registered' },
  { label: '采购中', value: 'purchasing' },
  { label: '待到样', value: 'waiting_sample' },
  { label: '已到样', value: 'received' },
  { label: '测试中', value: 'testing' },
  { label: '已寄出', value: 'shipped' },
  { label: '已转订单', value: 'converted' },
  { label: '已关闭', value: 'closed' },
  { label: '异常', value: 'abnormal' },
]
const salespersonFilterItems = ref([{ label: '全部业务员', value: '__all__' }])
const countryFilterItems = ref([{ label: '全部国家', value: '__all__' }])
const yesNoItems = [{ label: '是', value: '是' }, { label: '否', value: '否' }]
const customerTypeItems = ['分销商', '终端客户', '方案商', '品牌商', '其他'].map((value) => ({ label: value, value }))
const brandRequirementItems = ['CTK', '中性', '其他'].map((value) => ({ label: value, value }))
const gradeRequirementItems = ['消费级', '工控级', '车规级'].map((value) => ({ label: value, value }))
const testResultItems = ['OK', 'NG'].map((value) => ({ label: value, value }))
const orderStatusItems = ['YES', 'NO'].map((value) => ({ label: value, value }))

const fieldColumns = [
  { key: 'customerReceived', header: '客户是否收样', type: 'select', items: yesNoItems, size: 80, minSize: 72, maxSize: 120 },
  { key: 'salesperson', header: '业务员', size: 76, minSize: 64, maxSize: 140 },
  { key: 'country', header: '国家', size: 76, minSize: 64, maxSize: 140 },
  { key: 'city', header: '城市', size: 74, minSize: 64, maxSize: 140 },
  { key: 'customerName', header: '客户名称', size: 124, minSize: 96, maxSize: 240 },
  { key: 'customerType', header: '客户类型', type: 'select', items: customerTypeItems, size: 86, minSize: 76, maxSize: 140 },
  { key: 'productApplication', header: '产品应用', size: 98, minSize: 80, maxSize: 220 },
  { key: 'brandRequirement', header: '品牌要求', type: 'select', items: brandRequirementItems, size: 80, minSize: 72, maxSize: 130 },
  { key: 'gradeRequirement', header: '等级需求', type: 'select', items: gradeRequirementItems, size: 80, minSize: 72, maxSize: 130 },
  { key: 'partNo', header: 'CTK part NO', size: 136, minSize: 100, maxSize: 240 },
  { key: 'packageName', header: '封装', size: 84, minSize: 68, maxSize: 150 },
  { key: 'quantity', header: '数量', type: 'number', size: 78, minSize: 64, maxSize: 140 },
  { key: 'unit', header: '单位', size: 66, minSize: 56, maxSize: 100 },
  { key: 'datasheet', header: '规格书', size: 128, minSize: 90, maxSize: 260 },
  { key: 'sampleOrderDate', header: '样品下单日期', type: 'date', size: 106, minSize: 96, maxSize: 140 },
  { key: 'sampleRequiredDate', header: '样品需求日', type: 'date', size: 106, minSize: 96, maxSize: 140 },
  { key: 'buyer', header: '采购员', size: 76, minSize: 64, maxSize: 140 },
  { key: 'supplierCode', header: '供应商代码(001)', size: 108, minSize: 80, maxSize: 180 },
  { key: 'chipSize', header: '芯片尺寸', size: 92, minSize: 72, maxSize: 160 },
  { key: 'waferFactoryCode', header: '晶圆厂代码', size: 98, minSize: 76, maxSize: 180 },
  { key: 'sampleDueDate', header: '样品交期', type: 'date', size: 106, minSize: 96, maxSize: 140 },
  { key: 'merchandiser', header: '跟单员', size: 76, minSize: 64, maxSize: 140 },
  { key: 'actualArrivalQty', header: '实际到样数量', type: 'number', size: 96, minSize: 74, maxSize: 150 },
  { key: 'deliveryStatus', header: '样品交付情况', size: 112, minSize: 84, maxSize: 220 },
  { key: 'actualDeliveryDate', header: '实际交期', type: 'date', size: 106, minSize: 96, maxSize: 140 },
  { key: 'testQty', header: '测样数量', type: 'number', size: 82, minSize: 68, maxSize: 140 },
  { key: 'retainedQty', header: '留样数量', type: 'number', size: 82, minSize: 68, maxSize: 140 },
  { key: 'shippingStatus', header: '发走情况', size: 104, minSize: 80, maxSize: 220 },
  { key: 'testOwner', header: '检测负责人', size: 88, minSize: 70, maxSize: 150 },
  { key: 'testResult', header: '检测结果（与规格书比较）', type: 'select', items: testResultItems, size: 106, minSize: 80, maxSize: 180 },
  { key: 'orderStatus', header: '订单情况', type: 'select', items: orderStatusItems, size: 86, minSize: 72, maxSize: 140 },
  { key: 'remark', header: '备注', type: 'textarea', size: 168, minSize: 110, maxSize: 300 },
  { key: 'progressStatus', header: '旧流程状态', type: 'select', items: statusItems, size: 94, minSize: 80, maxSize: 150 },
]

// 表头分区带，对应 Excel「样品客户进度表」的填写人分组；tone 控制明暗双主题自适应配色。
const sampleColumnGroups = [
  { name: '业务员填写', tone: 'indigo', color: '#eef2ff', keys: ['salesperson', 'country', 'city', 'customerName', 'customerType', 'productApplication', 'brandRequirement', 'gradeRequirement', 'partNo', 'packageName', 'quantity', 'unit', 'datasheet', 'sampleOrderDate', 'sampleRequiredDate'] },
  { name: '采购填写', tone: 'emerald', color: '#ecfdf5', keys: ['buyer', 'supplierCode', 'chipSize', 'waferFactoryCode', 'sampleDueDate'] },
  { name: '跟单填写', tone: 'rose', color: '#fff1f2', keys: ['merchandiser', 'actualArrivalQty', 'deliveryStatus', 'actualDeliveryDate', 'testQty', 'retainedQty', 'shippingStatus', 'testOwner'] },
  { name: '技术/服务部填写', tone: 'amber', color: '#fffbeb', keys: ['testResult', 'orderStatus'] },
]

const queryParams = ref({
  pageNum: 1,
  pageSize: 100,
  keyword: '',
  sampleSource: '',
  workflowStage: '',
  salesperson: '',
  country: '',
  sampleOrderDateFrom: '',
  sampleOrderDateTo: '',
  overdue: false,
})

const availableTabs = computed(() => getAvailableTabs(userScope.value))

watch(availableTabs, (tabs) => {
  if (!tabs.some((tab) => tab.value === activeTab.value)) {
    activeTab.value = tabs[0]?.value || 'all'
  }
})

const activeRoleBadges = computed(() => {
  if (userScope.value?.isFull) return []
  const roles = userScope.value?.roles || {}
  const list = []
  if (roles.sales) list.push('业务员')
  if (roles.purchase) list.push('外协采购')
  if (roles.merch) list.push('跟单员')
  if (roles.qc) list.push('质检员')
  return list
})

const keywordPlaceholder = computed(() => (
  userScope.value?.canViewCustomer
    ? '客户/样单号/物料/业务员/国家'
    : '样单号/物料/业务员/国家'
))

const gridView = computed(() => filterGridColumnsByScopeAndTab({
  baseColumns: fieldColumns,
  baseGroups: sampleColumnGroups,
  tab: activeTab.value,
  scope: userScope.value,
}))
const visibleFieldColumns = computed(() => gridView.value.columns)
const visibleColumnGroups = computed(() => gridView.value.groups)

const salespersonFilterValue = computed({
  get: () => queryParams.value.salesperson || '__all__',
  set: (value) => { queryParams.value.salesperson = value === '__all__' ? '' : value },
})
const countryFilterValue = computed({
  get: () => queryParams.value.country || '__all__',
  set: (value) => { queryParams.value.country = value === '__all__' ? '' : value },
})
const sampleOrderDateRange = computed({
  get() {
    const { sampleOrderDateFrom, sampleOrderDateTo } = queryParams.value
    return sampleOrderDateFrom && sampleOrderDateTo ? [sampleOrderDateFrom, sampleOrderDateTo] : []
  },
  set(value) {
    queryParams.value.sampleOrderDateFrom = value?.[0] || ''
    queryParams.value.sampleOrderDateTo = value?.[1] || ''
  },
})
const sampleOrderDateRangeText = computed(() => rangeDisplayText(sampleOrderDateRange.value))

watch(dateRangeOpen, (isOpen) => {
  if (isOpen) dateRangeCalendar.value = rangeArrayToCalendar(sampleOrderDateRange.value)
})

function onDateRangePick(range) {
  dateRangeCalendar.value = range ?? null
  if (!range?.start || !range?.end) return
  sampleOrderDateRange.value = calendarToArray(range, 'date')
  dateRangeOpen.value = false
}

function applyDatePreset(preset) {
  const next = presetToArray(preset, 'date')
  dateRangeCalendar.value = rangeArrayToCalendar(next)
  sampleOrderDateRange.value = next
  dateRangeOpen.value = false
}

function clearDateRange() {
  dateRangeCalendar.value = null
  sampleOrderDateRange.value = []
  dateRangeOpen.value = false
}

function isKpiCardActive(card) {
  if (card.key === 'total') {
    return !queryParams.value.workflowStage && !queryParams.value.overdue
  }
  if (card.key === 'overdue') {
    return Boolean(queryParams.value.overdue)
  }
  return queryParams.value.workflowStage === card.stage && !queryParams.value.overdue
}

function handleKpiCardClick(card) {
  if (card.key === 'total') {
    queryParams.value.workflowStage = ''
    queryParams.value.overdue = false
    return
  }
  if (card.key === 'overdue') {
    queryParams.value.overdue = !queryParams.value.overdue
    if (queryParams.value.overdue) queryParams.value.workflowStage = ''
    return
  }
  queryParams.value.overdue = false
  queryParams.value.workflowStage = queryParams.value.workflowStage === card.stage ? '' : card.stage
}

const can = (permission) => hasStaticPermission(userStore, permission)
const canQuery = computed(() => can('tk_custom:sampleProgress:query'))
const canAdd = computed(() => can('tk_custom:sampleProgress:add'))
const canRemove = computed(() => can('tk_custom:sampleProgress:remove'))
const canImport = computed(() => can('tk_custom:sampleProgress:import'))
const canCreateWorkflowSample = computed(() => (
  canAdd.value || Boolean(userScope.value?.isFull || userScope.value?.roles?.sales)
))

function handleGridAction({ action, row }) {
  if (action === 'delete') handleDelete(row)
  else if (action === 'detail') openRowDrawer(row)
}

function handleGridFilter(count) {
  gridFilterCount.value = Number(count) || 0
}

function clearGridFilters() {
  sampleGridRef.value?.clearAllFilters?.()
  gridFilterCount.value = 0
}

function openCreateDrawer() {
  batchModalOpen.value = true
}

function openRowDrawer(row) {
  if (!row?.id) return
  drawerMode.value = 'view'
  activeDrawerRow.value = row
  drawerOpen.value = true
}

async function handleDrawerSaved() {
  await getList()
  await loadSummary()
  await loadFilterOptions()
}

async function handleDrawerTransitioned() {
  await getList()
  await loadSummary()
}

async function handleDelete(row) {
  if (!row?.id || !canRemove.value || !window.confirm(`确认删除 ${row.sampleNo || row.partNo || row.id} 吗？`)) return
  try {
    await deleteSampleProgress(row.id)
    toast.add({ title: '样品进度已删除', color: 'success' })
    sampleList.value = sampleList.value.filter((item) => item !== row)
    total.value = Math.max(0, total.value - 1)
    await loadSummary()
  } catch (error) {
    toast.add({ title: error?.message || '删除失败', color: 'error' })
  }
}

async function removeSelectedRows() {
  if (!canRemove.value) {
    toast.add({ title: '你没有删除权限', color: 'warning' })
    return
  }
  const indexes = await sampleGridRef.value?.getSelectedRowIndexes?.()
  if (!indexes?.length) {
    toast.add({ title: '请先在表格中选中要删除的行', color: 'warning' })
    return
  }
  const selected = indexes.map((index) => sampleList.value[index]).filter((row) => row?.id != null)
  if (!selected.length) return
  if (!window.confirm(`确认删除选中的 ${selected.length} 行吗？`)) return

  try {
    await deleteSampleProgress(selected.map((row) => row.id))
    toast.add({ title: `已删除 ${selected.length} 行`, color: 'success' })
    const selectedSet = new Set(selected)
    sampleList.value = sampleList.value.filter((item) => !selectedSet.has(item))
    total.value = Math.max(0, total.value - selected.length)
    await loadSummary()
  } catch (error) {
    toast.add({ title: error?.message || '删除失败', color: 'error' })
  }
  sampleGridRef.value?.clearSelectedRange?.()
}

const pageModel = computed({
  get: () => queryParams.value.pageNum,
  set: (value) => { queryParams.value.pageNum = value },
})
const pageSizeModel = computed({
  get: () => queryParams.value.pageSize,
  set: (value) => { queryParams.value.pageSize = value },
})

async function loadMyScope() {
  try {
    const response = await getSampleProgressMyScope()
    if (response?.data && typeof response.data === 'object') {
      userScope.value = {
        ...DEFAULT_RESTRICTED_SCOPE,
        ...response.data,
        roles: {
          ...DEFAULT_RESTRICTED_SCOPE.roles,
          ...(response.data.roles || {}),
        },
      }
    }
  } catch (error) {
    // Fail closed on sensitive fields when scope cannot be resolved.
    userScope.value = { ...DEFAULT_RESTRICTED_SCOPE }
    toast.add({ title: error?.message || '获取字段权限范围失败，已按最小权限脱敏展示', color: 'warning' })
  }
}

async function loadSummary() {
  try {
    const response = await getSampleProgressSummary({
      ...queryParams.value,
      overdue: queryParams.value.overdue ? '1' : '',
    })
    Object.assign(summary, response?.data || {})
  } catch (_) {
    // 列表数据仍可使用，统计接口失败时保留上一次结果。
  }
}

async function loadFilterOptions() {
  try {
    const response = await getSampleProgressOptions()
    const data = response?.data || {}
    const toItems = (values, allLabel) => [
      { label: allLabel, value: '__all__' },
      ...(Array.isArray(values) ? values.filter(Boolean).map((value) => ({ label: value, value })) : []),
    ]
    salespersonFilterItems.value = toItems(data.salesperson, '全部业务员')
    countryFilterItems.value = toItems(data.country, '全部国家')
  } catch (_) {
    // 下拉选项不可用时保留“全部”选项。
  }
}

const { loading, list: sampleList, total, getList, handleQuery, resetQuery } = useTkListQuery({
  queryParams,
  fetchList: async () => {
    try {
      return await listSampleProgress({
        ...queryParams.value,
        overdue: queryParams.value.overdue ? '1' : '',
      })
    } catch (error) {
      if (import.meta.client && !listErrorNotified) {
        listErrorNotified = true
        toast.add({ title: error?.message || '样品进度列表暂时不可用，请检查查询权限', color: 'error' })
      }
      return { rows: [], total: 0 }
    }
  },
  beforeReset: () => {
    suppressFilterWatch = true
    Object.assign(queryParams.value, {
      pageNum: 1,
      keyword: '',
      sampleSource: '',
      workflowStage: '',
      salesperson: '',
      country: '',
      sampleOrderDateFrom: '',
      sampleOrderDateTo: '',
      overdue: false,
    })
    dateRangeCalendar.value = null
    nextTick(() => { suppressFilterWatch = false })
  },
  afterLoad: () => {
    loadSummary()
  },
})

watch(() => filterKeys.map((key) => queryParams.value[key]), () => {
  if (suppressFilterWatch) return
  clearTimeout(filterSearchTimer)
  filterSearchTimer = setTimeout(() => {
    filterSearchTimer = null
    handleQuery()
  }, 250)
}, { deep: true })

async function handleImportFile(event) {
  if (!canImport.value) return
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  importing.value = true
  try {
    const response = await importSampleProgress(file)
    toast.add({ title: response?.msg || '导入成功', color: 'success' })
    await getList()
    await loadSummary()
    await loadFilterOptions()
  } catch (error) {
    toast.add({ title: error?.message || '导入失败', color: 'error' })
  } finally {
    importing.value = false
  }
}

function handleExport() {
  if (!canQuery.value) return
  proxy.download('tk_custom/sample_progress/export', {
    ...queryParams.value,
    overdue: queryParams.value.overdue ? '1' : '',
  }, `客户样品进度_${Date.now()}.xlsx`)
}

onMounted(async () => {
  await loadMyScope()
  loadFilterOptions()
})
onBeforeUnmount(() => {
  clearTimeout(filterSearchTimer)
})

getList()
</script>
