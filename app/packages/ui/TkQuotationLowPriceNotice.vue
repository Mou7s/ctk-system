<template>
  <div
    v-if="loading || error || warnings.length"
    class="shrink-0 overflow-hidden rounded-lg border border-warning/35 bg-warning/[0.06] text-xs shadow-2xs"
    role="status"
    aria-live="polite"
  >
    <!-- 加载中 -->
    <div v-if="loading" class="flex items-center gap-2 px-3 py-1.5 text-muted">
      <svg class="size-3.5 shrink-0 animate-spin text-warning" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path d="M21 12a9 9 0 1 1-6.219-8.56" />
      </svg>
      <span class="truncate">正在核对同一客户、同一业务员的历史报价…</span>
    </div>

    <!-- 查询报错 -->
    <div v-else-if="error" class="flex items-center justify-between gap-2 px-3 py-1.5 text-error">
      <div class="flex min-w-0 items-center gap-1.5">
        <svg class="size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" x2="12" y1="8" y2="12" />
          <line x1="12" x2="12.01" y1="16" y2="16" />
        </svg>
        <span class="truncate">{{ error }}</span>
      </div>
      <button
        type="button"
        class="shrink-0 rounded-md border border-error/30 bg-elevated/80 px-2 py-0.5 text-[11px] font-medium text-error transition hover:bg-error/10"
        @click="load"
      >
        重试
      </button>
    </div>

    <!-- 低价提醒：默认紧凑单行摘要，点击展开明细，避免挤压下方明细表格 -->
    <template v-else>
      <button
        type="button"
        class="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-left transition hover:bg-warning/10"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        <div class="flex min-w-0 flex-1 items-center gap-2">
          <svg class="size-4 shrink-0 text-warning" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
            <path d="M12 9v4" />
            <path d="M12 17h.01" />
          </svg>
          <span class="shrink-0 font-semibold text-warning">低价提醒</span>
          <span class="shrink-0 rounded-full bg-warning/15 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-warning">
            {{ warnings.length }} 行
          </span>
          <span class="min-w-0 truncate text-muted" :title="summaryPreview">
            低于同型号、同封装最近一次终审价格（同一客户、同一业务员）<template v-if="summaryPreview"> · {{ summaryPreview }}</template>
          </span>
        </div>
        <span class="inline-flex shrink-0 items-center gap-1 rounded-md border border-warning/30 bg-elevated/80 px-2 py-0.5 text-[11px] font-medium text-warning">
          <span>{{ expanded ? '收起明细' : '查看明细' }}</span>
          <svg
            class="size-3 transition-transform duration-150"
            :class="expanded ? 'rotate-180' : ''"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>

      <ul
        v-if="expanded"
        class="max-h-44 divide-y divide-warning/15 overflow-y-auto border-t border-warning/20 bg-elevated/85"
      >
        <li
          v-for="(warning, index) in warnings"
          :key="index"
          class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1.5 transition-colors hover:bg-warning/[0.04]"
          :title="quotationLowPriceText(warning)"
        >
          <div class="flex min-w-0 flex-wrap items-center gap-1.5">
            <span class="rounded bg-warning/15 px-1.5 py-0.5 font-mono text-[11px] font-medium text-warning">
              第{{ warning.lineNo }}行
            </span>
            <span class="font-semibold text-highlighted">{{ warning.ctkMpn }}</span>
            <span class="tabular-nums text-default">本次 ¥{{ formatPrice(warning.currentPrice) }}/KPCS</span>
            <span class="tabular-nums text-muted">历史 ¥{{ formatPrice(warning.previousPrice) }}/KPCS</span>
            <span class="rounded bg-error/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-error">
              降低 {{ warning.decreasePercent }}%
            </span>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-[11px] text-muted">
            <span class="max-w-52 truncate">客户：{{ warning.customerName || '—' }}</span>
            <span class="font-mono">单号：{{ warning.quoteNo || '—' }}</span>
          </div>
        </li>
      </ul>
    </template>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { fetchQuotationLowPrices, quotationLowPriceText } from '@/utils/quotationLowPrice'

const props = defineProps({ customerName: { type: String, default: '' }, lines: { type: Array, default: () => [] }, id: { type: Number, default: 0 }, businessType: { type: String, default: 'FOREIGN' } })
const loading = ref(false)
const error = ref('')
const warnings = ref([])
const expanded = ref(false)
let timer
let version = 0

function formatPrice(value) {
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric.toFixed(2) : '0.00'
}

const summaryPreview = computed(() => {
  if (!warnings.value.length) return ''
  const head = warnings.value.slice(0, 2).map(item => `第${item.lineNo}行 ${item.ctkMpn} (-${item.decreasePercent}%)`).join('、')
  return warnings.value.length > 2 ? `${head} 等` : head
})

async function load() {
  const current = ++version
  loading.value = true
  error.value = ''
  try {
    const result = await fetchQuotationLowPrices({ customerName: props.customerName, lines: props.lines, id: props.id, businessType: props.businessType })
    if (current === version) {
      warnings.value = result
      if (!result.length) expanded.value = false
    }
  } catch (failure) {
    if (current === version) { warnings.value = []; expanded.value = false; error.value = failure?.message || '历史价格查询失败' }
  } finally { if (current === version) loading.value = false }
}
watch(() => JSON.stringify([props.lines, props.id, props.businessType, props.customerName]), () => {
  clearTimeout(timer)
  version++
  warnings.value = []
  error.value = ''
  loading.value = false
  expanded.value = false
  if (!props.lines.some(line => String(line.ctkMpn || '').trim())) return
  timer = setTimeout(load, 500)
}, { immediate: true })
onBeforeUnmount(() => { clearTimeout(timer); version++ })
</script>
