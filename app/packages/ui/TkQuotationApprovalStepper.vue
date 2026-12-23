<template>
  <div class="rounded-xl border border-muted/80 bg-elevated/50 px-3 py-2.5 sm:px-4">
    <ol class="flex flex-wrap items-center gap-x-1 gap-y-2 sm:flex-nowrap sm:justify-between">
      <li
        v-for="(step, idx) in steps"
        :key="step.key"
        class="flex min-w-0 items-center"
        :class="idx < steps.length - 1 ? 'sm:flex-1' : 'shrink-0'"
      >
        <div class="flex min-w-0 items-center gap-2">
          <!-- 状态圆点 -->
          <span
            class="flex size-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold transition-colors"
            :class="circleClass(step.state)"
          >
            <UIcon v-if="step.state === 'done'" name="i-lucide-check" class="size-3.5" />
            <UIcon v-else-if="step.state === 'returned'" name="i-lucide-corner-up-left" class="size-3.5" />
            <UIcon v-else-if="step.state === 'current'" name="i-lucide-clock" class="size-3.5" />
            <span v-else>{{ idx + 1 }}</span>
          </span>

          <!-- 标签与经手人 -->
          <div class="min-w-0 leading-tight">
            <div class="flex items-center gap-1">
              <span
                class="whitespace-nowrap text-xs font-semibold"
                :class="labelClass(step.state)"
              >
                {{ step.label }}
              </span>
              <UBadge
                v-if="step.priceChanged"
                color="warning"
                variant="subtle"
                size="2xs"
                class="shrink-0 px-1 py-0 text-[10px]"
                title="该环节调整过单价"
              >
                调价
              </UBadge>
              <UBadge
                v-else-if="step.dataChanged"
                color="info"
                variant="subtle"
                size="2xs"
                class="shrink-0 px-1 py-0 text-[10px]"
                title="该环节修改过数据"
              >
                改数据
              </UBadge>
            </div>
            <div class="mt-0.5 flex items-center gap-1 truncate text-[11px] text-muted">
              <span v-if="step.actor" class="truncate text-default/80">{{ step.actor }}</span>
              <span v-else-if="step.state === 'current'" class="text-primary font-medium">待处理</span>
              <span v-else-if="step.state === 'returned'" class="text-error font-medium">已退回</span>
              <span v-else class="text-muted/70">未开始</span>
              <span v-if="step.shortTime" class="hidden font-mono text-[10px] text-muted/80 xl:inline">· {{ step.shortTime }}</span>
            </div>
          </div>
        </div>

        <!-- 连接线 -->
        <div
          v-if="idx < steps.length - 1"
          class="mx-2 hidden h-px flex-1 sm:block"
          :class="step.state === 'done' ? 'bg-success/50' : 'bg-muted'"
          aria-hidden="true"
        />
      </li>
    </ol>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  detail: { type: Object, default: null },
  businessType: { type: String, default: 'FOREIGN' },
})

function shortTime(value) {
  if (!value) return ''
  return String(value).slice(5, 16)
}

const steps = computed(() => {
  const d = props.detail
  if (!d) return []
  const status = String(d.status || '')
  const priceChanged = d.stagePriceChanged || {}
  const dataChanged = d.stageDataChanged || {}

  const stageDefs = props.businessType === 'DOMESTIC'
    ? [
        { key: 'SALES', label: '业务员', pendingStatus: 'DRAFT' },
        { key: 'INITIAL', label: '初审', pendingStatus: 'PENDING_INITIAL', reviewer: d.initialReviewerName, time: d.initialReviewTime },
        { key: 'SECOND', label: '二审', pendingStatus: 'PENDING_SECOND', reviewer: d.secondReviewerName, time: d.secondReviewTime },
        { key: 'FINAL', label: '终审', pendingStatus: 'PENDING_FINAL', reviewer: d.finalReviewerName, time: d.finalReviewTime },
      ]
    : [
        { key: 'SALES', label: '业务员', pendingStatus: 'DRAFT' },
        { key: 'PRE', label: '初审', pendingStatus: 'PENDING_PRE_REVIEW', reviewer: d.preReviewerName, time: d.preReviewTime },
        { key: 'INITIAL', label: '二审', pendingStatus: 'PENDING_INITIAL', reviewer: d.initialReviewerName, time: d.initialReviewTime },
        { key: 'SECOND', label: '三审', pendingStatus: 'PENDING_SECOND', reviewer: d.secondReviewerName, time: d.secondReviewTime },
        { key: 'FINAL', label: '终审', pendingStatus: 'PENDING_FINAL', reviewer: d.finalReviewerName, time: d.finalReviewTime },
      ]

  const activeIdx = status === 'APPROVED'
    ? stageDefs.length
    : status === 'RETURNED'
      ? 0
      : Math.max(stageDefs.findIndex((s) => s.pendingStatus === status), 0)

  const latestReturnStage = status === 'RETURNED'
    ? [...(d.revisions || [])].reverse().find((r) => String(r.action || '').startsWith('RETURN_'))?.stage || ''
    : ''

  return stageDefs.map((def, idx) => {
    let state = 'upcoming'
    if (status === 'APPROVED') {
      state = 'done'
    } else if (status === 'RETURNED') {
      if (idx === 0) state = 'current'
      else if (def.key === latestReturnStage) state = 'returned'
      else if (def.reviewer) state = 'done'
    } else if (idx < activeIdx) {
      state = 'done'
    } else if (idx === activeIdx) {
      state = 'current'
    }

    const actor = def.key === 'SALES' ? (d.salespersonName || '') : (def.reviewer || '')
    const time = def.key === 'SALES' ? (d.createTime || '') : (def.time || '')

    return {
      key: def.key,
      label: def.label,
      state,
      actor,
      shortTime: state === 'done' || def.key === 'SALES' ? shortTime(time) : '',
      priceChanged: Boolean(priceChanged[def.key] && def.key !== 'SALES'),
      dataChanged: Boolean(dataChanged[def.key] && def.key !== 'SALES'),
    }
  })
})

function circleClass(state) {
  if (state === 'done') return 'border-success/50 bg-success/15 text-success'
  if (state === 'current') return 'border-primary bg-primary text-white shadow-xs ring-4 ring-primary/15'
  if (state === 'returned') return 'border-error/60 bg-error/15 text-error'
  return 'border-muted bg-muted/40 text-muted'
}

function labelClass(state) {
  if (state === 'done') return 'text-highlighted'
  if (state === 'current') return 'text-primary'
  if (state === 'returned') return 'text-error'
  return 'text-muted'
}
</script>
