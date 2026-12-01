<template>
  <!-- compact 模式：表单录入 / Excel 上传预览 -->
  <template v-if="mode === 'compact'">
    <div
      v-if="hasConflict"
      class="mt-1 flex items-center justify-between gap-1.5 rounded border px-2 py-1 text-[11px] font-medium"
      :class="isHighLevel
        ? 'border-error/40 bg-error/10 text-error'
        : 'border-warning/40 bg-warning/10 text-warning'"
      role="status"
      aria-live="polite"
    >
      <div class="flex min-w-0 items-center gap-1">
        <UIcon
          :name="isHighLevel ? 'i-lucide-shield-alert' : 'i-lucide-triangle-alert'"
          class="size-3.5 shrink-0"
        />
        <span class="truncate">
          <template v-if="isHighLevel">
            确认撞单风险：已有 {{ salespersonText || '其他业务员' }} 报过该终端客户
          </template>
          <template v-else>
            疑似相似客户：与 {{ salespersonText || '其他业务员' }} 报过的终端客户相近
          </template>
        </span>
      </div>

      <UPopover :content="{ align: 'end', side: 'bottom', sideOffset: 6 }">
        <UButton
          size="2xs"
          :color="isHighLevel ? 'error' : 'warning'"
          variant="soft"
          icon="i-lucide-eye"
          class="shrink-0"
        >
          查看依据
        </UButton>
        <template #content>
          <div class="w-80 max-w-[88vw] space-y-2 p-3 text-xs">
            <div class="flex items-center justify-between gap-2 border-b border-muted pb-1.5">
              <div class="flex items-center gap-1.5 font-semibold text-highlighted">
                <UIcon
                  :name="isHighLevel ? 'i-lucide-shield-alert' : 'i-lucide-triangle-alert'"
                  class="size-3.5"
                  :class="isHighLevel ? 'text-error' : 'text-warning'"
                />
                <span>{{ isHighLevel ? '确认撞单依据' : '疑似相似依据' }}</span>
              </div>
              <UBadge :color="isHighLevel ? 'error' : 'warning'" variant="soft" size="2xs">
                共 {{ conflictCount }} 份
              </UBadge>
            </div>

            <div v-if="endUser" class="rounded bg-muted/40 px-2 py-1 text-[11px] text-muted">
              当前输入：
              <span class="font-medium text-highlighted">
                <template v-for="(seg, idx) in highlightSegments(endUser, allMatchedTokens)" :key="idx">
                  <mark
                    v-if="seg.hit"
                    class="rounded bg-warning/30 px-0.5 font-semibold text-highlighted"
                  >{{ seg.text }}</mark>
                  <template v-else>{{ seg.text }}</template>
                </template>
              </span>
            </div>

            <ul class="max-h-52 space-y-1.5 overflow-y-auto pr-0.5">
              <li
                v-for="(item, idx) in compactDisplayItems.slice(0, 8)"
                :key="itemKey(item, idx)"
                class="rounded border border-muted/70 bg-elevated/60 px-2 py-1.5 space-y-1"
              >
                <div class="flex flex-wrap items-center justify-between gap-1">
                  <span class="font-semibold text-highlighted">{{ item.salespersonName || '其他业务员' }}</span>
                  <div class="flex items-center gap-1">
                    <UBadge
                      :color="item.level === 'HIGH' ? 'error' : 'warning'"
                      variant="soft"
                      size="2xs"
                    >
                      {{ item.level === 'HIGH' ? '高确认' : '疑似' }}
                    </UBadge>
                    <UBadge
                      v-if="matchTypeMeta(item.matchType)"
                      :color="matchTypeMeta(item.matchType).color"
                      variant="subtle"
                      size="2xs"
                    >
                      {{ matchTypeMeta(item.matchType).label }}
                    </UBadge>
                  </div>
                </div>
                <div class="break-words text-[11px] text-default">
                  <template v-for="(seg, sIdx) in highlightSegments(item.endUser, item.matchedTokens)" :key="sIdx">
                    <mark
                      v-if="seg.hit"
                      class="rounded bg-warning/30 px-0.5 font-semibold text-highlighted"
                    >{{ seg.text }}</mark>
                    <template v-else>{{ seg.text }}</template>
                  </template>
                </div>
                <div v-if="item.reason" class="text-[11px] text-muted">
                  {{ item.reason }}
                </div>
              </li>
            </ul>
            <div v-if="compactDisplayItems.length > 8" class="text-right text-[11px] text-muted">
              另有 {{ compactDisplayItems.length - 8 }} 条相似记录
            </div>
          </div>
        </template>
      </UPopover>
    </div>

    <div
      v-else-if="isNoiseInput && endUser"
      class="mt-1 flex items-center gap-1 rounded border border-muted bg-muted/40 px-2 py-0.5 text-[11px] text-muted"
      role="status"
      aria-live="polite"
    >
      <UIcon name="i-lucide-info" class="size-3.5 shrink-0" />
      <span>未识别到具体终端客户名称，本次不会触发撞单检测</span>
    </div>
  </template>

  <!-- banner 模式：报价单详情 / 审核弹窗 -->
  <div
    v-else-if="hasConflict"
    class="shrink-0 border-b px-4 py-2 text-xs"
    :class="isHighLevel
      ? 'border-error/30 bg-error/10'
      : 'border-warning/30 bg-warning/10'"
    role="status"
    aria-live="polite"
  >
    <div class="flex flex-wrap items-start gap-2">
      <UIcon
        :name="isHighLevel ? 'i-lucide-shield-alert' : 'i-lucide-triangle-alert'"
        class="mt-0.5 size-4 shrink-0"
        :class="isHighLevel ? 'text-error' : 'text-warning'"
      />
      <div class="min-w-0 flex-1 space-y-1.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div
            class="font-semibold"
            :class="isHighLevel ? 'text-error' : 'text-warning'"
          >
            <template v-if="isHighLevel">
              确认撞单风险：终端客户「{{ endUser }}」已有 {{ salespersonText || '其他业务员' }} 报过价（共 {{ conflictCount }} 份报价单）
            </template>
            <template v-else>
              疑似相似客户提醒：终端客户「{{ endUser }}」与 {{ salespersonText || '其他业务员' }} 报过的终端客户相近（共 {{ conflictCount }} 份报价单）
            </template>
          </div>
          <div v-if="highCount > 0 && suspectedCount > 0" class="flex items-center gap-1 shrink-0">
            <UBadge color="error" variant="soft" size="2xs">高确认 {{ highCount }}</UBadge>
            <UBadge color="warning" variant="soft" size="2xs">疑似 {{ suspectedCount }}</UBadge>
          </div>
        </div>

        <ul v-if="bannerDisplayItems.length" class="max-h-40 space-y-1 overflow-y-auto text-default pr-1">
          <li
            v-for="(item, idx) in visibleBannerItems"
            :key="itemKey(item, idx)"
            class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded px-1.5 py-0.5 odd:bg-background/40"
          >
            <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              <UBadge
                :color="item.level === 'HIGH' ? 'error' : 'warning'"
                variant="soft"
                size="2xs"
              >
                {{ item.level === 'HIGH' ? '高确认' : '疑似' }}
              </UBadge>
              <UBadge
                v-if="matchTypeMeta(item.matchType)"
                :color="matchTypeMeta(item.matchType).color"
                variant="subtle"
                size="2xs"
              >
                {{ matchTypeMeta(item.matchType).label }}
              </UBadge>
              <span>业务员：<b class="font-semibold text-highlighted">{{ item.salespersonName || '-' }}</b></span>
              <span>
                · 终端客户：
                <b class="font-medium text-highlighted">
                  <template v-for="(seg, sIdx) in highlightSegments(item.endUser, item.matchedTokens)" :key="sIdx">
                    <mark
                      v-if="seg.hit"
                      class="rounded bg-warning/30 px-0.5 font-semibold text-highlighted"
                    >{{ seg.text }}</mark>
                    <template v-else>{{ seg.text }}</template>
                  </template>
                </b>
              </span>
              <span v-if="item.quoteNo" class="font-mono text-muted">· 单号：{{ item.quoteNo }}</span>
              <span v-if="item.quoteDate" class="font-mono text-muted">· 日期：{{ item.quoteDate }}</span>
              <UBadge v-if="item.statusLabel" color="neutral" variant="subtle" size="2xs">{{ item.statusLabel }}</UBadge>
              <span v-if="item.reason" class="text-[11px] text-muted">（{{ item.reason }}）</span>
            </div>
          </li>
        </ul>

        <div v-if="bannerDisplayItems.length > DEFAULT_VISIBLE_COUNT" class="pt-0.5">
          <UButton
            size="2xs"
            color="neutral"
            variant="ghost"
            :icon="expanded ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
            @click="expanded = !expanded"
          >
            {{ expanded ? '收起列表' : `展开全部 (共 ${bannerDisplayItems.length} 条)` }}
          </UButton>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'

const DEFAULT_VISIBLE_COUNT = 5

const MATCH_TYPE_META = {
  EXACT: { label: '精确一致', color: 'error' },
  CORE_TOKEN: { label: '核心商号', color: 'warning' },
  FUZZY: { label: '模糊相似', color: 'warning' },
}

const props = defineProps({
  mode: {
    type: String,
    default: 'compact',
    validator: (value) => ['compact', 'banner'].includes(value),
  },
  endUser: {
    type: String,
    default: '',
  },
  highestLevel: {
    type: String,
    default: 'NONE',
  },
  conflictCount: {
    type: Number,
    default: 0,
  },
  conflictSalespersons: {
    type: Array,
    default: () => [],
  },
  matchedEndUsers: {
    type: Array,
    default: () => [],
  },
  items: {
    type: Array,
    default: () => [],
  },
  conflicts: {
    type: Array,
    default: () => [],
  },
  isNoiseInput: {
    type: Boolean,
    default: false,
  },
})

const expanded = ref(false)

watch(() => props.endUser, () => {
  expanded.value = false
})

const hasConflict = computed(() => Number(props.conflictCount || 0) > 0)
const hasFullConflicts = computed(() => Array.isArray(props.conflicts) && props.conflicts.length > 0)

function normalizeLevel(level) {
  const upper = String(level || '').toUpperCase()
  if (upper === 'HIGH' || upper === 'SUSPECTED') return upper
  return 'SUSPECTED'
}

function sortByLevelDesc(list) {
  return [...list].sort((a, b) => {
    const rankA = normalizeLevel(a.level) === 'HIGH' ? 2 : 1
    const rankB = normalizeLevel(b.level) === 'HIGH' ? 2 : 1
    if (rankB !== rankA) return rankB - rankA
    return Number(b.score || 0) - Number(a.score || 0)
  })
}

const normalizedRawItems = computed(() => {
  if (Array.isArray(props.items) && props.items.length > 0) {
    return props.items.map((item) => ({
      ...item,
      level: normalizeLevel(item?.level),
      matchedTokens: Array.isArray(item?.matchedTokens) ? item.matchedTokens : [],
    }))
  }
  if (Array.isArray(props.conflicts) && props.conflicts.length > 0) {
    return props.conflicts.map((item) => ({
      ...item,
      level: normalizeLevel(item?.level),
      matchedTokens: Array.isArray(item?.matchedTokens) ? item.matchedTokens : [],
    }))
  }
  if (Array.isArray(props.matchedEndUsers) && props.matchedEndUsers.length > 0) {
    const fallbackName = props.conflictSalespersons?.[0] || '其他业务员'
    return props.matchedEndUsers.map((name) => ({
      endUser: String(name || ''),
      salespersonName: fallbackName,
      level: normalizeLevel(props.highestLevel === 'NONE' ? 'HIGH' : props.highestLevel),
      matchType: '',
      matchedTokens: [],
      reason: '',
    }))
  }
  return []
})

const compactDisplayItems = computed(() => {
  const sorted = sortByLevelDesc(normalizedRawItems.value)
  const seen = new Set()
  const deduped = []
  for (const item of sorted) {
    const key = `${String(item.salespersonName || '').trim()}::${String(item.endUser || '').trim().toUpperCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    deduped.push(item)
  }
  return deduped
})

const bannerDisplayItems = computed(() => {
  if (hasFullConflicts.value) {
    return sortByLevelDesc(
      props.conflicts.map((item) => ({
        ...item,
        level: normalizeLevel(item?.level),
        matchedTokens: Array.isArray(item?.matchedTokens) ? item.matchedTokens : [],
      })),
    )
  }
  return compactDisplayItems.value
})

const visibleBannerItems = computed(() => (
  expanded.value ? bannerDisplayItems.value : bannerDisplayItems.value.slice(0, DEFAULT_VISIBLE_COUNT)
))

const resolvedHighestLevel = computed(() => {
  const explicit = String(props.highestLevel || '').toUpperCase()
  if (explicit === 'HIGH' || explicit === 'SUSPECTED') return explicit
  if (!hasConflict.value) return 'NONE'
  if (bannerDisplayItems.value.some((item) => item.level === 'HIGH')) return 'HIGH'
  if (bannerDisplayItems.value.some((item) => item.level === 'SUSPECTED')) return 'SUSPECTED'
  return 'HIGH'
})

const isHighLevel = computed(() => resolvedHighestLevel.value === 'HIGH')

const highCount = computed(() => bannerDisplayItems.value.filter((item) => item.level === 'HIGH').length)
const suspectedCount = computed(() => bannerDisplayItems.value.filter((item) => item.level === 'SUSPECTED').length)

const salespersonText = computed(() => {
  const names = Array.isArray(props.conflictSalespersons) && props.conflictSalespersons.length
    ? props.conflictSalespersons
    : bannerDisplayItems.value.map((item) => item?.salespersonName)
  const unique = Array.from(new Set(names.map((name) => String(name || '').trim()).filter(Boolean)))
  if (!unique.length) return ''
  if (unique.length <= 3) return unique.join('、')
  return `${unique.slice(0, 3).join('、')} 等 ${unique.length} 位业务员`
})

const allMatchedTokens = computed(() => {
  const set = new Set()
  for (const item of compactDisplayItems.value) {
    for (const token of item.matchedTokens || []) {
      const text = String(token || '').trim()
      if (text) set.add(text)
    }
  }
  return Array.from(set)
})

function matchTypeMeta(matchType) {
  return MATCH_TYPE_META[String(matchType || '').toUpperCase()] || null
}

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function highlightSegments(rawText, tokens) {
  const text = String(rawText || '')
  if (!text) return []
  const cleanedTokens = Array.from(
    new Set(
      (Array.isArray(tokens) ? tokens : [])
        .map((t) => String(t || '').trim())
        .filter((t) => t.length >= 2),
    ),
  ).sort((a, b) => b.length - a.length)

  if (!cleanedTokens.length) return [{ text, hit: false }]

  const pattern = new RegExp(`(${cleanedTokens.map(escapeRegExp).join('|')})`, 'giu')
  const parts = text.split(pattern)
  const lowerSet = new Set(cleanedTokens.map((t) => t.toLowerCase()))
  return parts
    .filter((part) => part.length > 0)
    .map((part) => ({
      text: part,
      hit: lowerSet.has(part.toLowerCase()),
    }))
}

function itemKey(item, idx) {
  return item?.id ? `conflict-${item.id}` : `item-${idx}-${item?.salespersonName || ''}-${item?.endUser || ''}`
}
</script>
