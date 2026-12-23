<template>
  <UPopover v-if="hasChanges" :content="{ align: 'end', sideOffset: 6 }">
    <button
      type="button"
      class="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning transition hover:bg-warning/25"
      :title="`点击查看 #${lineNo} ${ctkMpn} 的 ${changeCount} 次调价痕迹`"
      :aria-label="`查看第${lineNo}行调价痕迹`"
      @click.stop
      @dblclick.stop
    >
      <UIcon name="i-lucide-history" class="size-2.5" />
      <span>改{{ changeCount }}次</span>
    </button>

    <template #content>
      <div class="w-80 max-w-[92vw] space-y-2 p-3 text-xs" @click.stop @dblclick.stop>
        <div class="flex items-center justify-between gap-2 border-b border-muted pb-1.5">
          <div class="min-w-0">
            <div class="font-semibold text-highlighted flex items-center gap-1.5">
              <UIcon name="i-lucide-git-commit-horizontal" class="size-3.5 text-warning" />
              价格变更轨迹
            </div>
            <div class="truncate font-mono text-[11px] text-muted">#{{ lineNo }} {{ ctkMpn }}</div>
          </div>
          <UBadge color="warning" variant="soft" size="xs">调价 {{ changeCount }} 次</UBadge>
        </div>

        <ol class="relative space-y-2 pl-4 before:absolute before:left-[5px] before:top-1.5 before:bottom-1.5 before:w-px before:bg-muted">
          <li
            v-for="(point, idx) in trail"
            :key="`${point.revisionId}-${idx}`"
            class="relative flex items-start justify-between gap-2"
          >
            <span
              class="absolute -left-4 top-1.5 size-2.5 rounded-full ring-2 ring-default"
              :class="point.isInitial ? 'bg-primary' : idx === trail.length - 1 ? 'bg-success' : 'bg-warning'"
              aria-hidden="true"
            />
            <div class="min-w-0 leading-snug">
              <div class="flex flex-wrap items-center gap-1">
                <span class="font-semibold text-highlighted">{{ point.isInitial ? '初始填报' : point.stageLabel }}</span>
                <span class="text-muted">{{ point.operatorName }}</span>
                <UBadge v-if="idx === trail.length - 1" color="success" variant="subtle" size="2xs">当前</UBadge>
              </div>
              <div class="font-mono text-[10px] text-muted">{{ (point.createTime || '').slice(5, 16) }}</div>
            </div>

            <div class="shrink-0 text-right font-mono tabular-nums leading-snug">
              <div class="font-semibold text-highlighted">¥{{ formatRmb(point.priceRmb) }}</div>
              <div v-if="businessType === 'FOREIGN' && point.priceUsd != null" class="text-[10px] text-muted">${{ Number(point.priceUsd).toFixed(2) }}</div>
              <div
                v-if="!point.isInitial && point.deltaRmb != null"
                class="text-[10px] font-medium"
                :class="point.deltaRmb > 0 ? 'text-success' : 'text-error'"
              >
                {{ point.deltaRmb > 0 ? '+' : '' }}{{ point.deltaRmb }}<template v-if="point.deltaPct != null"> ({{ point.deltaPct > 0 ? '+' : '' }}{{ point.deltaPct }}%)</template>
              </div>
            </div>
          </li>
        </ol>
      </div>
    </template>
  </UPopover>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  trail: { type: Array, default: () => [] },
  businessType: { type: String, default: 'FOREIGN' },
  lineNo: { type: [Number, String], default: '' },
  ctkMpn: { type: String, default: '' },
})

const hasChanges = computed(() => Array.isArray(props.trail) && props.trail.length > 1)
const changeCount = computed(() => Math.max(0, (props.trail?.length || 0) - 1))

function formatRmb(value) {
  if (value == null || !Number.isFinite(Number(value))) return '-'
  const num = Number(value)
  if (props.businessType === 'DOMESTIC') return String(Number(num.toFixed(5)))
  return num.toFixed(2)
}
</script>
