<template>
  <div class="absolute inset-0 flex flex-col overflow-y-auto bg-default text-default">
    <div class="mx-auto flex min-h-0 w-full max-w-[1920px] flex-1 flex-col gap-3 p-3 sm:p-4">
      <!-- 紧凑型顶栏：标题 + 视角胶囊切换 + 权限徽章 + 主次操作按钮（与外贸报价单统一） -->
      <header class="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-3">
          <div class="flex items-center gap-2">
            <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <UIcon name="i-lucide-flask-conical" class="h-4 w-4" />
            </div>
            <h1 class="text-lg font-bold tracking-tight text-highlighted sm:text-xl">客户样品进度</h1>
          </div>

          <nav class="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-muted bg-muted/50 p-0.5" aria-label="样品管控视角">
            <UButton
              v-for="tab in availableTabs"
              :key="tab.value"
              color="neutral"
              variant="ghost"
              :icon="tab.icon"
              size="xs"
              class="rounded-md px-2.5 py-1 font-medium transition"
              :class="activeTab === tab.value ? 'bg-elevated text-highlighted shadow-xs ring-1 ring-default font-semibold' : 'text-muted hover:text-default'"
              @click="activeTab = tab.value"
            >
              {{ tab.label }}
            </UButton>
          </nav>

          <div class="hidden flex-wrap items-center gap-1.5 text-xs xl:flex">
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

        <div class="flex flex-wrap items-center gap-2">
          <UButton v-if="canImport" color="neutral" variant="outline" icon="i-lucide-upload" size="sm" :loading="importing" @click="fileInput?.click()">
            导入
          </UButton>
          <UButton v-if="canQuery" color="neutral" variant="outline" icon="i-lucide-download" size="sm" @click="handleExport">
            导出
          </UButton>
          <UButton v-if="canCreateWorkflowSample" color="primary" icon="i-lucide-plus" size="sm" @click="openCreateModal">
            新建样单
          </UButton>
          <input ref="fileInput" type="file" accept=".xlsx,.xls" class="hidden" @change="handleImportFile" />
        </div>
      </header>

      <!-- 统一流程 KPI 状态条（点击一键筛选阶段或逾期） -->
      <div class="grid shrink-0 grid-cols-2 gap-1.5 sm:grid-cols-4 xl:grid-cols-8">
        <button
          v-for="card in workflowKpiCards"
          :key="card.key"
          type="button"
          class="group flex items-baseline justify-between gap-2 rounded-lg border px-3 py-1.5 text-left transition-colors"
          :class="isKpiCardActive(card)
            ? 'border-primary/50 bg-primary/10 dark:bg-primary/15'
            : 'border-muted bg-elevated/40 hover:border-default hover:bg-elevated/80'"
          @click="handleKpiCardClick(card)"
        >
          <span class="truncate text-[11px] font-medium text-muted group-hover:text-default">{{ card.label }}</span>
          <span class="font-mono text-base font-semibold tabular-nums" :class="card.className">
            {{ summary[card.summaryKey] || 0 }}
          </span>
        </button>
      </div>

      <!-- Nuxt UI 一体化高密度工作台卡片：单行筛选条 + 内部滚动 UTable + 底部分页条 -->
      <section class="flex min-h-[420px] flex-1 flex-col overflow-hidden rounded-xl border border-muted bg-elevated/30 shadow-xs">
        <!-- 紧凑单行内联筛选与操作条 -->
        <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-muted bg-elevated/60 px-3 py-2">
          <div class="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <!-- 来源快捷切换 -->
            <div class="inline-flex items-center rounded-lg border border-muted bg-muted/40 p-0.5">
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
              class="w-full sm:w-56 lg:w-64"
              :placeholder="keywordPlaceholder"
              clearable
            />

            <USelect
              v-model="salespersonFilterValue"
              size="sm"
              :items="salespersonFilterItems"
              value-key="value"
              label-key="label"
              placeholder="全部业务员"
              class="w-32"
            />

            <USelect
              v-model="countryFilterValue"
              size="sm"
              :items="countryFilterItems"
              value-key="value"
              label-key="label"
              placeholder="全部国家"
              class="w-28"
            />

            <!-- 原生 UPopover + UCalendar 日期范围选择器 -->
            <UPopover v-model:open="dateRangeOpen" :content="{ align: 'start' }">
              <UButton
                size="sm"
                color="neutral"
                variant="outline"
                icon="i-lucide-calendar"
                trailing-icon="i-lucide-chevron-down"
                class="w-full justify-between font-normal sm:w-52"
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

          <div class="flex shrink-0 items-center gap-2">
            <span class="hidden text-xs text-muted 2xl:inline">双击行或点右侧操作进入 4 阶段审批流</span>
            <UBadge color="neutral" variant="subtle" size="sm">共 {{ total }} 条</UBadge>
            <UButton
              icon="i-lucide-refresh-cw"
              :loading="loading"
              size="xs"
              color="neutral"
              variant="ghost"
              title="刷新列表"
              aria-label="刷新列表"
              @click="refreshAll"
            />
          </div>
        </div>

        <!-- 骨架屏加载态 -->
        <div v-if="loading && !sampleList.length" class="min-h-0 flex-1 space-y-2.5 overflow-hidden p-4">
          <USkeleton v-for="item in 6" :key="item" class="h-11 w-full" />
        </div>

        <!-- 桌面端：Nuxt UI 原生 UTable（表头吸顶 + 内部滚动 + 单击选中/再击取消/双击打开） -->
        <div v-else class="hidden min-h-0 flex-1 overflow-auto sm:block">
          <UTable
            :data="sampleList"
            :columns="tableColumns"
            sticky
            :ui="listTableUi"
            v-model:row-selection="listRowSelection"
            :on-select="handleListSelect"
            @dblclick="handleListDblclick"
          >
            <!-- 1. 样单号 / 来源 / 轮次 / 下单日期 -->
            <template #sampleNo-cell="{ row }">
              <div class="leading-tight">
                <div class="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    class="font-mono text-sm font-semibold text-primary hover:underline"
                    @click.stop="openRowDrawer(row.original)"
                  >
                    {{ row.original.sampleNo || `#${row.original.id}` }}
                  </button>
                  <UBadge
                    :color="row.original.sampleSource === 'inhouse' ? 'info' : (row.original.sampleSource === 'outsource' ? 'warning' : 'neutral')"
                    variant="soft"
                    size="xs"
                  >
                    {{ row.original.sampleSource ? getSampleSourceLabel(row.original.sampleSource) : '待定' }}
                  </UBadge>
                  <UBadge
                    v-if="Number(row.original.roundNo || 1) > 1"
                    color="error"
                    variant="soft"
                    size="xs"
                  >
                    第{{ row.original.roundNo }}轮
                  </UBadge>
                </div>
                <div class="mt-0.5 truncate font-mono text-[11px] text-muted">
                  下单 {{ row.original.sampleOrderDate || '-' }}
                </div>
              </div>
            </template>

            <!-- 2. 产品型号 & 规格数量 -->
            <template #partSpec-cell="{ row }">
              <div class="leading-tight">
                <div class="truncate font-mono text-sm font-semibold text-highlighted" :title="row.original.partNo">
                  {{ row.original.partNo || '-' }}
                </div>
                <div
                  class="mt-0.5 truncate text-[11px] text-muted"
                  :title="[row.original.packageName, row.original.quantity ? `${row.original.quantity} ${row.original.unit || 'PCS'}` : '', row.original.productApplication].filter(Boolean).join(' · ')"
                >
                  <span>{{ row.original.packageName || '未填封装' }}</span>
                  <span class="mx-1 text-muted/50">·</span>
                  <span class="font-mono tabular-nums text-default">{{ row.original.quantity || '-' }} {{ row.original.unit || 'PCS' }}</span>
                  <template v-if="row.original.productApplication">
                    <span class="mx-1 text-muted/50">·</span>
                    <span>{{ row.original.productApplication }}</span>
                  </template>
                </div>
              </div>
            </template>

            <!-- 3. 客户 & 业务员（仅客户可见角色渲染） -->
            <template #customerInfo-cell="{ row }">
              <div class="leading-tight">
                <div class="truncate font-medium text-highlighted" :title="row.original.customerName || '未填写'">
                  {{ row.original.customerName || '未填写' }}
                </div>
                <div class="mt-0.5 truncate text-[11px] text-muted">
                  <span v-if="row.original.customerCode" class="font-mono">{{ row.original.customerCode }} · </span>
                  <span>{{ row.original.country || '-' }}</span>
                  <span class="mx-1 text-muted/50">·</span>
                  <span>{{ row.original.salesperson || '-' }}</span>
                </div>
              </div>
            </template>

            <!-- 3b. 脱敏视角下的业务员 / 国家 -->
            <template #salespersonInfo-cell="{ row }">
              <div class="leading-tight">
                <div class="truncate text-sm text-highlighted">{{ row.original.salesperson || '-' }}</div>
                <div class="mt-0.5 truncate text-[11px] text-muted">{{ row.original.country || '-' }}</div>
              </div>
            </template>

            <!-- 4. 交期与准时状态 -->
            <template #delivery-cell="{ row }">
              <div class="leading-tight">
                <div class="flex items-center gap-1.5">
                  <span class="font-mono text-xs text-highlighted tabular-nums">
                    {{ row.original.sampleRequiredDate || '-' }}
                  </span>
                  <UBadge
                    v-if="onTimeMetaOf(row.original)"
                    :color="onTimeMetaOf(row.original).color"
                    variant="soft"
                    size="xs"
                  >
                    {{ onTimeMetaOf(row.original).shortLabel }}
                  </UBadge>
                </div>
                <div class="mt-0.5 truncate font-mono text-[11px] text-muted tabular-nums">
                  <template v-if="row.original.actualDeliveryDate">实交 {{ row.original.actualDeliveryDate }}</template>
                  <template v-else-if="row.original.expectedDeliveryDate">预交 {{ row.original.expectedDeliveryDate }}</template>
                  <template v-else>待排期</template>
                </div>
              </div>
            </template>

            <!-- 5. 环节摘要与附件标识 -->
            <template #progressDetail-cell="{ row }">
              <div class="leading-tight space-y-1">
                <div class="flex flex-wrap items-center gap-1 text-xs">
                  <UBadge
                    v-if="row.original.overallResult"
                    :color="row.original.overallResult === 'Pass' ? 'success' : 'error'"
                    variant="soft"
                    size="xs"
                  >
                    质检 {{ row.original.overallResult }}
                  </UBadge>
                  <span
                    v-if="userScope.canViewSupplier && row.original.supplierCode"
                    class="truncate font-mono text-[11px] text-muted"
                    :title="`供应商 ${row.original.supplierCode}`"
                  >
                    供:{{ row.original.supplierCode }}
                  </span>
                  <span
                    v-if="row.original.shippingStatus || row.original.deliveryStatus"
                    class="truncate text-[11px] text-muted"
                  >
                    {{ row.original.shippingStatus || row.original.deliveryStatus }}
                  </span>
                  <span
                    v-if="!row.original.overallResult && !(userScope.canViewSupplier && row.original.supplierCode) && !row.original.shippingStatus && !row.original.deliveryStatus"
                    class="text-[11px] text-dimmed"
                  >
                    —
                  </span>
                </div>
                <div class="flex flex-wrap items-center gap-1">
                  <UBadge
                    v-if="userScope.canViewCustomer && row.original.datasheetName"
                    color="warning"
                    variant="subtle"
                    size="xs"
                    icon="i-lucide-file-text"
                    :title="`规格书原件：${row.original.datasheetName}`"
                  >
                    原件
                  </UBadge>
                  <UBadge
                    v-if="row.original.datasheetSanitizedName"
                    color="success"
                    variant="subtle"
                    size="xs"
                    icon="i-lucide-file-check-2"
                    :title="`脱敏规格书：${row.original.datasheetSanitizedName}`"
                  >
                    脱敏书
                  </UBadge>
                  <UBadge
                    v-if="row.original.qcReportName"
                    color="info"
                    variant="subtle"
                    size="xs"
                    icon="i-lucide-microscope"
                    :title="`质检报告：${row.original.qcReportName}`"
                  >
                    质检报告
                  </UBadge>
                </div>
              </div>
            </template>

            <!-- 6. 管控阶段与可视化流程进度 -->
            <template #workflowStage-cell="{ row }">
              <div class="space-y-1.5">
                <UBadge :color="stageMetaOf(row.original).color" variant="soft" size="sm">
                  {{ stageMetaOf(row.original).label }}
                </UBadge>
                <div class="flex items-center gap-1" :title="workflowProgressTooltip(row.original)">
                  <span
                    v-for="step in workflowStepsOf(row.original)"
                    :key="step.key"
                    class="h-1.5 flex-1 rounded-full transition-colors"
                    :class="stepBarClass(step.state)"
                  />
                </div>
              </div>
            </template>

            <!-- 7. 操作列（与外贸报价单统一：按角色/阶段显示主按钮 + 查看 + 更多菜单收起删除） -->
            <template #actions-header>
              <div class="w-full text-right">操作</div>
            </template>
            <template #actions-cell="{ row }">
              <div class="flex flex-nowrap items-center justify-end gap-1 whitespace-nowrap" data-row-interaction="ignore" @dblclick.stop>
                <UButton
                  v-if="primaryActionFor(row.original)"
                  size="xs"
                  :color="primaryActionFor(row.original).color"
                  :variant="primaryActionFor(row.original).variant"
                  :icon="primaryActionFor(row.original).icon"
                  @click="openRowDrawer(row.original)"
                >
                  {{ primaryActionFor(row.original).label }}
                </UButton>

                <UButton
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  icon="i-lucide-eye"
                  title="查看与流转详情"
                  @click="openRowDrawer(row.original)"
                >
                  查看
                </UButton>

                <UDropdownMenu v-if="rowMenuItems(row.original).length" :items="rowMenuItems(row.original)" :content="{ align: 'end' }">
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="ghost"
                    icon="i-lucide-ellipsis"
                    title="更多操作"
                    aria-label="更多操作"
                  />
                </UDropdownMenu>
              </div>
            </template>

            <!-- 空态引导卡片（与报价单统一） -->
            <template #empty>
              <div class="flex flex-col items-center justify-center py-14 text-center">
                <div class="flex h-12 w-12 items-center justify-center rounded-2xl border border-muted bg-muted/40 text-muted">
                  <UIcon name="i-lucide-flask-conical" class="h-6 w-6" />
                </div>
                <h3 class="mt-3 text-sm font-semibold text-highlighted">暂无客户样品进度记录</h3>
                <p class="mt-1 max-w-sm text-xs text-muted">
                  支持一次为同一客户批量录入多个样品型号，并自动流转至外协采购、跟单控制与质检反馈。
                </p>
                <div class="mt-4 flex gap-2">
                  <UButton v-if="canCreateWorkflowSample" color="primary" icon="i-lucide-plus" size="sm" @click="openCreateModal">
                    新建第一批样单
                  </UButton>
                  <UButton v-if="canImport" color="neutral" variant="outline" icon="i-lucide-upload" size="sm" @click="fileInput?.click()">
                    导入 Excel
                  </UButton>
                </div>
              </div>
            </template>
          </UTable>
        </div>

        <!-- 手机 / 企微移动端卡片列表：单击直接打开办理抽屉 -->
        <div v-if="!(loading && !sampleList.length)" class="min-h-0 flex-1 overflow-y-auto sm:hidden">
          <div v-if="!sampleList.length" class="flex flex-col items-center justify-center px-4 py-12 text-center">
            <div class="flex h-12 w-12 items-center justify-center rounded-2xl border border-muted bg-muted/40 text-muted">
              <UIcon name="i-lucide-flask-conical" class="h-6 w-6" />
            </div>
            <h3 class="mt-3 text-sm font-semibold text-highlighted">暂无客户样品进度记录</h3>
            <p class="mt-1 max-w-sm text-xs text-muted">可点击下方按钮在线批量录入样单，或导入 Excel 表格。</p>
            <div class="mt-4 flex gap-2">
              <UButton v-if="canCreateWorkflowSample" color="primary" icon="i-lucide-plus" size="sm" @click="openCreateModal">
                新建样单
              </UButton>
            </div>
          </div>

          <ul v-else class="divide-y divide-muted">
            <li
              v-for="row in sampleList"
              :key="row.id"
              class="cursor-pointer px-4 py-3.5 transition active:bg-muted/40"
              @click="openRowDrawer(row)"
            >
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="font-mono text-sm font-semibold text-primary">{{ row.sampleNo || `#${row.id}` }}</span>
                    <UBadge :color="row.sampleSource === 'inhouse' ? 'info' : 'warning'" variant="soft" size="xs">
                      {{ getSampleSourceLabel(row.sampleSource) }}
                    </UBadge>
                    <UBadge v-if="Number(row.roundNo || 1) > 1" color="error" variant="soft" size="xs">
                      第{{ row.roundNo }}轮
                    </UBadge>
                  </div>
                  <div class="mt-1 truncate font-mono text-sm font-semibold text-highlighted">
                    {{ row.partNo || '-' }}
                    <span class="font-normal text-muted">· {{ row.quantity || '-' }} {{ row.unit || 'PCS' }}</span>
                  </div>
                </div>
                <UBadge :color="stageMetaOf(row).color" variant="soft" class="shrink-0">
                  {{ stageMetaOf(row).label }}
                </UBadge>
              </div>

              <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                <span v-if="userScope.canViewCustomer">{{ row.customerName || '未填客户' }}</span>
                <span>{{ row.salesperson || '-' }}</span>
                <span class="font-mono">交期 {{ row.sampleRequiredDate || '-' }}</span>
                <UBadge v-if="onTimeMetaOf(row)" :color="onTimeMetaOf(row).color" variant="soft" size="xs">
                  {{ onTimeMetaOf(row).shortLabel }}
                </UBadge>
              </div>
            </li>
          </ul>
        </div>

        <!-- 底部分页条 -->
        <div v-if="total > 0" class="flex shrink-0 items-center justify-end border-t border-muted bg-elevated/40 px-3 py-1.5">
          <pagination
            :total="total"
            v-model:page="pageModel"
            v-model:limit="pageSizeModel"
            @pagination="getList"
          />
        </div>
      </section>

      <!-- 报价单同款：宽屏单头 + 12行类 Excel 表格批量新建弹窗 -->
      <TkSampleProgressBatchModal
        v-model="batchModalOpen"
        :scope="userScope"
        :default-salesperson="defaultSalespersonName"
        :can-import="canImport"
        @saved="handleDrawerSaved"
      />

      <!-- 4 阶段审批流抽屉（单条编辑 / 流转 / 私有附件 / NG 返工） -->
      <TkSampleProgressDrawer
        v-model="drawerOpen"
        :record="activeDrawerRow"
        :mode="drawerMode"
        :scope="userScope"
        @saved="handleDrawerSaved"
        @transitioned="handleDrawerTransitioned"
      />
    </div>
  </div>
</template>

<script setup name="SampleProgress">
import { useTkListQuery } from '@ctk-system/composables'
import {
  DEFAULT_RESTRICTED_SCOPE,
  buildWorkflowSteps,
  computeOnTimeStatus,
  getAllowedTransitions,
  getAvailableTabs,
  getOnTimeStatusMeta,
  getSampleSourceLabel,
  getWorkflowStageMeta,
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
const importing = ref(false)
const activeTab = ref('all')
const userScope = ref({ ...DEFAULT_RESTRICTED_SCOPE })
const drawerOpen = ref(false)
const batchModalOpen = ref(false)
const drawerMode = ref('view')
const activeDrawerRow = ref(null)
const dateRangeOpen = ref(false)
const calendarMonths = useCalendarMonths()
const dateRangeCalendar = shallowRef(null)
const listRowSelection = ref({})
const defaultSalespersonName = computed(() => String(userStore.nickName || userStore.name || '').trim())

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
  { label: '全部', value: '', activeColor: 'primary' },
  { label: '自产', value: 'inhouse', activeColor: 'info' },
  { label: '外协', value: 'outsource', activeColor: 'warning' },
]

const salespersonFilterItems = ref([{ label: '全部业务员', value: '__all__' }])
const countryFilterItems = ref([{ label: '全部国家', value: '__all__' }])

const queryParams = ref({
  pageNum: 1,
  pageSize: 50,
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

// 切换顶部角色视角时自动联动对应阶段筛选（点「全部台账」则清空阶段筛选）
const TAB_STAGE_MAP = {
  all: '',
  table1: 'sales_draft',
  table2: 'pending_purchase',
  table3: 'pending_merch',
  table4: 'pending_qc',
}

watch(activeTab, (tab) => {
  if (!Object.prototype.hasOwnProperty.call(TAB_STAGE_MAP, tab)) return
  queryParams.value.overdue = false
  queryParams.value.workflowStage = TAB_STAGE_MAP[tab]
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
    ? '搜索样单号、客户、型号或业务员'
    : '搜索样单号、型号或业务员'
))

// 与外贸报价单一致的原生 UTable 列宽与格式
const listTableUi = {
  base: 'w-full min-w-[1080px] table-fixed',
  th: 'px-4 py-2.5 text-xs font-semibold text-muted bg-muted/40',
  td: 'px-4 py-2.5 align-middle overflow-hidden text-ellipsis text-sm',
  tr: 'cursor-pointer transition-colors hover:bg-elevated/40',
}

const tableColumns = computed(() => {
  const showCustomer = Boolean(userScope.value?.canViewCustomer)
  return [
    { id: 'sampleNo', header: '样单号 / 日期', meta: { class: { th: 'w-[18%]' } } },
    { id: 'partSpec', header: '产品型号 / 规格数量', meta: { class: { th: 'w-[21%]' } } },
    showCustomer
      ? { id: 'customerInfo', header: '客户 / 业务员', meta: { class: { th: 'w-[17%]' } } }
      : { id: 'salespersonInfo', header: '业务员 / 国家', meta: { class: { th: 'w-[12%]' } } },
    { id: 'delivery', header: '交期 / 准时状态', meta: { class: { th: 'w-[13%]' } } },
    { id: 'progressDetail', header: '环节进展 / 附件', meta: { class: { th: showCustomer ? 'w-[13%]' : 'w-[18%]' } } },
    { id: 'workflowStage', header: '管控阶段', meta: { class: { th: 'w-[8%]' } } },
    { id: 'actions', header: '操作', meta: { class: { th: 'w-[10%] min-w-[168px]', td: 'overflow-visible px-3 whitespace-nowrap' } } },
  ]
})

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
  if (card.key === 'total') return !queryParams.value.workflowStage && !queryParams.value.overdue
  if (card.key === 'overdue') return Boolean(queryParams.value.overdue)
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

function stageMetaOf(row) {
  return getWorkflowStageMeta(row?.workflowStage)
}

function workflowStepsOf(row) {
  return buildWorkflowSteps(row)
}

function stepBarClass(state) {
  if (state === 'completed') return 'bg-emerald-500'
  if (state === 'active') return 'bg-primary'
  if (state === 'rework') return 'bg-error'
  if (state === 'skipped') return 'bg-muted/40'
  if (state === 'cancelled') return 'bg-muted/30'
  return 'bg-muted/60'
}

function workflowProgressTooltip(row) {
  return buildWorkflowSteps(row)
    .map((s) => `${s.title}(${s.state === 'completed' ? '已完成' : s.state === 'active' ? '当前' : s.state === 'skipped' ? '跳过' : s.state === 'rework' ? '返工' : '待进行'})`)
    .join(' → ')
}

function onTimeMetaOf(row) {
  const code = row?.onTimeStatus || computeOnTimeStatus(row)
  return getOnTimeStatusMeta(code)
}

function primaryActionFor(row) {
  const allowed = getAllowedTransitions(row, userScope.value)
  if (allowed.canPurchaseSubmit) return { label: '采购办理', color: 'primary', variant: 'solid', icon: 'i-lucide-shopping-bag' }
  if (allowed.canMerchSubmit) return { label: '跟单办理', color: 'primary', variant: 'solid', icon: 'i-lucide-clipboard-check' }
  if (allowed.canQcSubmit) return { label: '质检反馈', color: 'primary', variant: 'solid', icon: 'i-lucide-microscope' }
  if (allowed.canRework) return { label: 'NG返工', color: 'error', variant: 'soft', icon: 'i-lucide-rotate-ccw' }
  if (allowed.canSubmit) return { label: '提交', color: 'primary', variant: 'soft', icon: 'i-lucide-send' }
  return null
}

function rowMenuItems(row) {
  const items = []
  if (canRemove.value && row?.id != null) {
    items.push([
      {
        label: '删除该样单',
        icon: 'i-lucide-trash-2',
        color: 'error',
        onSelect: () => handleDelete(row),
      },
    ])
  }
  return items
}

// 行交互：单击选中、再击取消、双击打开办理抽屉（与外贸报价单一致）
const ROW_IGNORE_SELECTOR = '[data-row-interaction="ignore"], button, a, input, select, textarea'
let lastClickedRow = null
let lastClickedTr = null

function handleListSelect(event, row) {
  if (event?.detail >= 2) return
  if (event?.target?.closest?.(ROW_IGNORE_SELECTOR)) return
  const rowKey = String(row.id)
  const selectedKeys = Object.keys(listRowSelection.value || {}).filter((key) => listRowSelection.value[key])
  listRowSelection.value = selectedKeys.length === 1 && selectedKeys[0] === rowKey ? {} : { [rowKey]: true }
  lastClickedRow = row
  lastClickedTr = event?.currentTarget ?? null
}

function handleListDblclick(event) {
  if (event?.target?.closest?.(ROW_IGNORE_SELECTOR)) return
  const tr = event.target?.closest?.('tbody tr[data-slot="tr"]')
  if (!tr) return
  if (lastClickedRow && lastClickedTr === tr) {
    openRowDrawer(lastClickedRow.original || lastClickedRow)
    return
  }
  const domIndex = Array.from(tr.parentElement?.children || [])
    .filter((el) => el.matches?.('tr[data-slot="tr"]'))
    .indexOf(tr)
  const target = sampleList.value?.[domIndex]
  if (target) openRowDrawer(target)
}

function openCreateModal() {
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

async function refreshAll() {
  await Promise.all([getList(), loadSummary(), loadFilterOptions()])
}

async function handleDelete(row) {
  if (!row?.id || !canRemove.value || !window.confirm(`确认删除样单 ${row.sampleNo || row.partNo || row.id} 吗？`)) return
  try {
    await deleteSampleProgress(row.id)
    toast.add({ title: '样品进度已删除', color: 'success' })
    sampleList.value = sampleList.value.filter((item) => item.id !== row.id)
    total.value = Math.max(0, total.value - 1)
    await loadSummary()
  } catch (error) {
    toast.add({ title: error?.message || '删除失败', color: 'error' })
  }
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
    activeTab.value = 'all'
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
