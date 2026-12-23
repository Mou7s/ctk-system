<template>
  <div class="space-y-3">
    <!-- 顶部统计与筛选条 -->
    <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-muted/80 bg-elevated/50 px-3 py-2">
      <div class="flex flex-wrap items-center gap-2 text-xs">
        <span class="font-semibold text-highlighted flex items-center gap-1.5">
          <UIcon name="i-lucide-history" class="size-3.5 text-primary" />
          修改与审批留痕
        </span>
        <UBadge color="neutral" variant="subtle" size="xs">共 {{ totalRounds }} 轮</UBadge>
        <UBadge color="neutral" variant="subtle" size="xs">{{ revisions.length }} 条记录</UBadge>
        <UBadge v-if="changedCount > 0" color="info" variant="soft" size="xs">{{ changedCount }} 次改数据</UBadge>
        <UBadge v-if="priceChangedCount > 0" color="warning" variant="soft" size="xs">{{ priceChangedCount }} 次调价</UBadge>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex items-center gap-0.5 rounded-lg border border-muted bg-muted/40 p-0.5" role="group" aria-label="留痕筛选">
          <button
            v-for="opt in filterOptions"
            :key="opt.value"
            type="button"
            class="cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition"
            :class="activeFilter === opt.value ? 'bg-elevated text-highlighted shadow-xs ring-1 ring-default font-semibold' : 'text-muted hover:text-default'"
            @click="activeFilter = opt.value"
          >
            {{ opt.label }}
          </button>
        </div>
        <UButton
          v-if="hasExpandableItems"
          color="neutral"
          variant="ghost"
          size="xs"
          :icon="allExpanded ? 'i-lucide-chevrons-down-up' : 'i-lucide-chevrons-up-down'"
          @click="toggleAllExpanded"
        >
          {{ allExpanded ? '收起明细' : '展开明细' }}
        </UButton>
      </div>
    </div>

    <!-- 空状态 -->
    <div v-if="!groupedRounds.length" class="flex flex-col items-center justify-center rounded-xl border border-dashed border-muted py-12 text-center">
      <UIcon name="i-lucide-file-search" class="size-8 text-muted/60" />
      <p class="mt-2 text-sm font-medium text-highlighted">当前筛选下没有匹配的记录</p>
      <p class="mt-1 text-xs text-muted">切换回「全部操作」可查看完整流程记录。</p>
    </div>

    <!-- 按轮次分组的时间线 -->
    <div v-for="group in groupedRounds" :key="group.round" class="space-y-2.5">
      <div class="flex items-center gap-2">
        <UBadge color="neutral" variant="soft" size="sm" class="font-semibold">第 {{ group.round }} 轮</UBadge>
        <div class="h-px flex-1 bg-muted/70" />
        <span class="text-[11px] text-muted">{{ group.items.length }} 条操作</span>
      </div>

      <ol class="relative space-y-2.5 pl-6 before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-px before:bg-muted/80">
        <li
          v-for="item in group.items"
          :key="item.id"
          class="relative rounded-xl border bg-default shadow-2xs transition-colors"
          :class="cardBorderClass(item)"
        >
          <!-- 节点图标 -->
          <span
            class="absolute -left-6 top-3 flex size-5 items-center justify-center rounded-full border ring-2 ring-default"
            :class="nodeClass(item)"
            aria-hidden="true"
          >
            <UIcon :name="nodeIcon(item)" class="size-3" />
          </span>

          <!-- 头部信息 -->
          <div class="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5 px-3.5 py-2.5">
            <div class="min-w-0 flex-1 space-y-1">
              <div class="flex flex-wrap items-center gap-1.5 text-xs">
                <span class="font-semibold text-highlighted">{{ item.actionLabel || item.action }}</span>
                <UBadge :color="stageBadgeColor(item.stage)" variant="soft" size="xs">{{ item.stageLabel || item.stage }}</UBadge>
                <span class="font-medium text-default">{{ item.operatorName || '系统' }}</span>
                <UBadge v-if="item.hasPriceChange" color="warning" variant="subtle" size="xs" icon="i-lucide-trending-down">含调价</UBadge>
                <UBadge v-else-if="item.changeCount > 0" color="info" variant="subtle" size="xs" icon="i-lucide-pencil">含修改</UBadge>
              </div>
              <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span>{{ item.summary || '记录已保存' }}</span>
              </div>
            </div>

            <div class="flex shrink-0 items-center gap-2">
              <time class="font-mono text-[11px] tabular-nums text-muted">{{ item.createTime || '-' }}</time>
              <UButton
                v-if="hasDiffDetail(item)"
                size="2xs"
                color="neutral"
                variant="ghost"
                :icon="isExpanded(item) ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
                @click="toggleExpand(item)"
              >
                {{ isExpanded(item) ? '收起' : `查看 ${item.changeCount} 处变更` }}
              </UButton>
            </div>
          </div>

          <!-- 审核/操作意见 -->
          <div
            v-if="item.comment"
            class="mx-3.5 mb-2.5 rounded-lg border px-2.5 py-1.5 text-xs whitespace-pre-wrap break-words"
            :class="String(item.action || '').startsWith('RETURN_') ? 'border-error/30 bg-error/5 text-error' : 'border-muted/70 bg-muted/25 text-default'"
          >
            <span class="font-semibold">{{ String(item.action || '').startsWith('RETURN_') ? '退回原因：' : '意见/备注：' }}</span>{{ item.comment }}
          </div>

          <!-- 字段与明细行 diff 面板 -->
          <div v-if="hasDiffDetail(item) && isExpanded(item)" class="space-y-2.5 border-t border-muted/70 bg-muted/15 px-3.5 py-2.5 text-xs">
            <!-- 表头变更 -->
            <div v-if="item.headerChanges?.length" class="space-y-1.5">
              <div class="text-[11px] font-semibold text-muted">单据抬头与商务条款变更（{{ item.headerChanges.length }}）</div>
              <div class="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                <div
                  v-for="change in item.headerChanges"
                  :key="change.field"
                  class="flex flex-wrap items-center gap-1.5 rounded-lg border border-muted/60 bg-default px-2.5 py-1.5"
                >
                  <span class="font-medium text-muted shrink-0">{{ change.label }}：</span>
                  <span class="line-through decoration-error/60 text-error/85 break-all">{{ change.oldValue || '（空）' }}</span>
                  <UIcon name="i-lucide-arrow-right" class="size-3 shrink-0 text-muted" />
                  <span class="font-semibold text-success break-all">{{ change.newValue || '（空）' }}</span>
                </div>
              </div>
            </div>

            <!-- 明细行变更 -->
            <div v-if="item.lineChanges?.length" class="space-y-1.5">
              <div class="text-[11px] font-semibold text-muted">报价明细行变更（{{ item.lineChanges.length }} 行）</div>
              <div class="overflow-hidden rounded-lg border border-muted/70 bg-default divide-y divide-muted/60">
                <div
                  v-for="line in item.lineChanges"
                  :key="`${item.id}-line-${line.lineNo}`"
                  class="flex flex-col gap-1.5 px-3 py-2 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div class="flex shrink-0 items-center gap-1.5 sm:w-52">
                    <span class="font-mono text-[11px] text-muted">#{{ line.lineNo }}</span>
                    <span class="truncate font-mono font-semibold text-highlighted" :title="line.ctkMpn">{{ line.ctkMpn }}</span>
                    <UBadge
                      :color="line.type === 'added' ? 'success' : line.type === 'removed' ? 'error' : line.hasPriceChange ? 'warning' : 'info'"
                      variant="soft"
                      size="2xs"
                    >
                      {{ lineTypeLabel(line) }}
                    </UBadge>
                  </div>

                  <div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
                    <div
                      v-for="field in line.fields"
                      :key="`${line.lineNo}-${field.field}`"
                      class="flex flex-wrap items-center gap-1"
                    >
                      <span class="text-muted">{{ field.label }}:</span>
                      <template v-if="line.type === 'added'">
                        <span class="font-mono font-semibold text-success">{{ formatDiffVal(field, field.newValue) }}</span>
                      </template>
                      <template v-else-if="line.type === 'removed'">
                        <span class="font-mono line-through text-error/85">{{ formatDiffVal(field, field.oldValue) }}</span>
                      </template>
                      <template v-else>
                        <span class="font-mono line-through decoration-error/60 text-error/85">{{ formatDiffVal(field, field.oldValue) || '（空）' }}</span>
                        <UIcon name="i-lucide-arrow-right" class="size-3 shrink-0 text-muted" />
                        <span class="font-mono font-semibold" :class="field.isPrice ? 'text-warning' : 'text-success'">{{ formatDiffVal(field, field.newValue) || '（空）' }}</span>
                        <span
                          v-if="field.delta != null && field.delta !== 0"
                          class="rounded px-1 py-0.2 font-mono text-[10px] font-medium tabular-nums"
                          :class="field.delta > 0 ? 'bg-success/10 text-success' : 'bg-error/10 text-error'"
                        >
                          {{ field.delta > 0 ? '+' : '' }}{{ field.delta }}<template v-if="field.deltaPct != null"> ({{ field.deltaPct > 0 ? '+' : '' }}{{ field.deltaPct }}%)</template>
                        </span>
                      </template>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </li>
      </ol>
    </div>
  </div>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'

const props = defineProps({
  revisions: { type: Array, default: () => [] },
  businessType: { type: String, default: 'FOREIGN' },
  defaultFilter: { type: String, default: 'all' },
})

const activeFilter = ref(props.defaultFilter)
const expandOverrides = reactive({})

const filterOptions = [
  { label: '全部操作', value: 'all' },
  { label: '仅看改动', value: 'changed' },
  { label: '仅看调价', value: 'price' },
]

const totalRounds = computed(() => props.revisions.reduce((max, item) => Math.max(max, Number(item.round || 1)), 0))
const changedCount = computed(() => props.revisions.filter((item) => Number(item.changeCount || 0) > 0).length)
const priceChangedCount = computed(() => props.revisions.filter((item) => item.hasPriceChange).length)

const filteredRevisions = computed(() => {
  if (activeFilter.value === 'price') return props.revisions.filter((item) => item.hasPriceChange)
  if (activeFilter.value === 'changed') return props.revisions.filter((item) => item.isInitial || Number(item.changeCount || 0) > 0)
  return props.revisions
})

const groupedRounds = computed(() => {
  const map = new Map()
  for (const item of filteredRevisions.value) {
    const r = Number(item.round || 1)
    if (!map.has(r)) map.set(r, [])
    map.get(r).push(item)
  }
  return Array.from(map.entries()).map(([round, items]) => ({ round, items }))
})

function hasDiffDetail(item) {
  return Boolean((item.headerChanges && item.headerChanges.length) || (item.lineChanges && item.lineChanges.length))
}

const expandableItems = computed(() => filteredRevisions.value.filter(hasDiffDetail))
const hasExpandableItems = computed(() => expandableItems.value.length > 0)

function isExpanded(item) {
  if (Object.prototype.hasOwnProperty.call(expandOverrides, item.id)) {
    return Boolean(expandOverrides[item.id])
  }
  // 默认展开所有包含实际数据改动的节点，方便业务员一眼看清谁改了什么
  return hasDiffDetail(item)
}

const allExpanded = computed(() => hasExpandableItems.value && expandableItems.value.every(isExpanded))

function toggleExpand(item) {
  expandOverrides[item.id] = !isExpanded(item)
}

function toggleAllExpanded() {
  const next = !allExpanded.value
  for (const item of expandableItems.value) {
    expandOverrides[item.id] = next
  }
}

function lineTypeLabel(line) {
  if (line.type === 'added') return '新增'
  if (line.type === 'removed') return '删除'
  if (line.hasPriceChange) return '调价'
  return '修改'
}

function formatDiffVal(field, value) {
  if (!value) return ''
  if (field.field === 'effectivePriceRmb') return `¥${value}`
  if (field.field === 'effectivePriceUsd') return `$${value}`
  return value
}

function stageBadgeColor(stage) {
  const key = String(stage || '').toUpperCase()
  if (key === 'SALES' || key === 'SYSTEM') return 'neutral'
  if (key === 'FINAL') return 'warning'
  return 'primary'
}

function cardBorderClass(item) {
  if (String(item.action || '').startsWith('RETURN_')) return 'border-error/40'
  if (item.hasPriceChange) return 'border-warning/40'
  if (item.changeCount > 0) return 'border-info/40'
  return 'border-muted/80'
}

function nodeClass(item) {
  const action = String(item.action || '')
  if (action.startsWith('RETURN_')) return 'border-error/50 bg-error/15 text-error'
  if (item.hasPriceChange) return 'border-warning/50 bg-warning/15 text-warning'
  if (action === 'APPROVE_FINAL') return 'border-success/50 bg-success/15 text-success'
  if (action.startsWith('APPROVE_')) return 'border-success/40 bg-success/10 text-success'
  if (action.startsWith('UNDO_') || action === 'WITHDRAW_TO_DRAFT') return 'border-warning/40 bg-warning/10 text-warning'
  return 'border-primary/40 bg-primary/10 text-primary'
}

function nodeIcon(item) {
  const action = String(item.action || '')
  if (action.startsWith('RETURN_')) return 'i-lucide-corner-up-left'
  if (item.hasPriceChange) return 'i-lucide-pencil'
  if (action.startsWith('APPROVE_')) return 'i-lucide-check'
  if (action.startsWith('UNDO_') || action === 'WITHDRAW_TO_DRAFT') return 'i-lucide-undo-2'
  if (action === 'UPLOAD') return 'i-lucide-upload'
  return 'i-lucide-send'
}
</script>
