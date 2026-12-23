<template>
  <div class="absolute inset-0 overflow-y-auto bg-slate-50 p-4 text-slate-950 dark:bg-slate-950 dark:text-white sm:p-6">
    <div class="mx-auto flex min-h-full max-w-[1680px] flex-col gap-4 pb-8">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-bold">全厂考勤核算与财务导出</h1>
          <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
            自动整合考勤机打卡、企业微信审批与财务分组核算（时薪/计件双休加班、10分钟迟到早退分档、夜班8h补贴门槛）
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <UButton
            color="neutral"
            variant="outline"
            icon="i-lucide-refresh-cw"
            :loading="syncingArchive"
            @click="openSyncModal"
          >
            同步归档
          </UButton>
          <UButton color="success" icon="i-lucide-file-spreadsheet" :loading="exporting" @click="handleExport">
            导出财务考勤表（Excel）
          </UButton>
        </div>
      </header>

      <!-- Filter Bar -->
      <section class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div class="flex flex-wrap items-end gap-3">
          <UFormField label="统计日期">
            <TkDateRangePicker v-model="dateRange" :clearable="false" class="w-64" />
          </UFormField>

          <UFormField label="统计范围">
            <USelect v-model="filters.scope" :items="scopeItems" class="w-44" />
          </UFormField>

          <UFormField label="财务分组">
            <USelect v-model="filters.financeGroup" :items="financeGroupFilterItems" class="w-40" />
          </UFormField>

          <UFormField label="工号 / 姓名 / 部门">
            <UInput
              v-model="filters.keyword"
              placeholder="输入工号、姓名或部门"
              class="w-48"
              @keyup.enter="loadReport"
            />
          </UFormField>

          <UFormField label="时薪调周末">
            <div class="flex h-8 items-center gap-2">
              <USwitch v-model="filters.swapWeekend" @update:model-value="loadReport" />
              <span class="text-xs text-slate-500 dark:text-slate-400">
                {{ filters.swapWeekend ? '开启' : '关闭' }}
              </span>
            </div>
          </UFormField>

          <div class="flex items-center gap-2">
            <UButton color="primary" icon="i-lucide-search" :loading="loading" @click="loadReport">查询核算</UButton>
            <UButton color="neutral" variant="outline" @click="resetFilters">本月重置</UButton>
            <span v-if="hasUnappliedFilters" class="text-xs text-amber-600 dark:text-amber-400">
              筛选条件已变更，点击「查询核算」刷新列表
            </span>
          </div>
        </div>
        <p class="mt-3 text-xs text-slate-400">
          核算口径：时薪/计件周一至周五8h正班+平加（上限3.5h），周六日全计周末加班；月薪11小时（周一至周六）不计平加；夜班首卡≤19:50且满8h计1次补贴；迟到1分钟宽限，迟到/早退按1~10分及11~59分分档。
        </p>
      </section>

      <!-- KPI Cards -->
      <section class="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div class="text-xs text-slate-500">统计人数</div>
          <div class="mt-1 text-2xl font-bold">{{ summary.employeeCount }}</div>
          <div class="mt-1 text-xs text-slate-400">车间 {{ summary.workshopCount }} / 固定及保安 {{ summary.officeCount }}</div>
        </div>
        <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div class="text-xs text-slate-500">正班总工时</div>
          <div class="mt-1 text-2xl font-bold text-blue-600 dark:text-blue-400">{{ summary.totalRegularHours }} <span class="text-sm font-normal">h</span></div>
          <div class="mt-1 text-xs text-slate-400">
            平加 {{ summary.totalWeekdayOvertimeHours }}h / 周末 {{ summary.totalWeekendOvertimeHours }}h / 节假 {{ summary.totalHolidayOvertimeHours }}h
          </div>
        </div>
        <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div class="text-xs text-slate-500">夜班补贴达标（≤19:50且≥8h）</div>
          <div class="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">{{ summary.totalNightAllowanceCount }} <span class="text-sm font-normal">次</span></div>
          <div class="mt-1 text-xs text-slate-400">未达标 {{ summary.totalNightAllowanceMissCount }} 次</div>
        </div>
        <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div class="text-xs text-slate-500">企微请假 / 补卡</div>
          <div class="mt-1 text-2xl font-bold text-indigo-600 dark:text-indigo-400">{{ summary.totalLeaveCount }} <span class="text-sm font-normal">人</span></div>
          <div class="mt-1 text-xs text-slate-400">审批补卡合计 {{ summary.totalBukaCount }} 次</div>
        </div>
        <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div class="text-xs text-slate-500">旷工 / 待核漏卡</div>
          <div class="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">{{ summary.totalAnomalyDays }} <span class="text-sm font-normal">天待核</span></div>
          <div class="mt-1 text-xs text-slate-400">旷工 {{ summary.totalAbsentDays }} 天（可在「漏卡与异常」复核）</div>
        </div>
      </section>

      <!-- Tabs & Data Table -->
      <section class="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div class="flex items-center gap-2">
            <UButton
              :color="activeTab === 'summary' ? 'primary' : 'neutral'"
              :variant="activeTab === 'summary' ? 'solid' : 'ghost'"
              size="sm"
              @click="activeTab = 'summary'"
            >
              全厂考勤汇总（{{ employees.length }}）
            </UButton>
            <UButton
              :color="activeTab === 'daily' ? 'primary' : 'neutral'"
              :variant="activeTab === 'daily' ? 'solid' : 'ghost'"
              size="sm"
              @click="activeTab = 'daily'"
            >
              每日考勤明细（{{ dailyDetails.length }}）
            </UButton>
            <UButton
              :color="activeTab === 'anomalies' ? 'warning' : 'neutral'"
              :variant="activeTab === 'anomalies' ? 'solid' : 'ghost'"
              size="sm"
              @click="activeTab = 'anomalies'"
            >
              漏卡与异常待核（{{ anomalies.length }}）
            </UButton>
          </div>
          <span v-if="meta.generatedAt" class="text-xs text-slate-400">
            统计区间：{{ meta.startDate }} ~ {{ meta.endDate }}
          </span>
        </div>

        <div
          v-if="loadError"
          class="mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-800/80 dark:bg-rose-950/50 dark:text-rose-300"
        >
          <span>考勤核算查询失败：{{ loadError }}</span>
          <UButton size="xs" color="error" variant="soft" icon="i-lucide-rotate-cw" :loading="loading" @click="loadReport">
            重试
          </UButton>
        </div>

        <div v-if="loading" class="px-4 py-16 text-center text-sm text-slate-400">
          正在拉取考勤机与企业微信审批数据并核算工时，请稍候…
        </div>

        <!-- Tab 1: Employee Summary -->
        <div v-else-if="activeTab === 'summary'" class="overflow-x-auto">
          <table class="w-full min-w-[1440px] border-collapse text-sm">
            <thead class="bg-slate-50 text-xs text-slate-600 dark:bg-slate-950 dark:text-slate-300">
              <tr>
                <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">工号</th>
                <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">姓名</th>
                <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">部门</th>
                <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">财务分组</th>
                <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">应出/正班/周末/总天</th>
                <th class="border-b border-slate-200 px-3 py-3 text-right font-semibold dark:border-slate-800">正班(h)</th>
                <th class="border-b border-slate-200 px-3 py-3 text-right font-semibold dark:border-slate-800">平加 / 周末 / 节加(h)</th>
                <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">夜班(可补/总天)</th>
                <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">迟到(1-10/超10)</th>
                <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">早退(1-10/超10)</th>
                <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">请假(事/病/带薪)</th>
                <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">旷工 / 补卡 / 待核</th>
                <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in employees"
                :key="row.userid"
                class="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60"
                @click="openEmployeeDetail(row)"
              >
                <td class="border-b border-slate-100 px-3 py-2 font-mono text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                  {{ row.employeeCode || '-' }}
                </td>
                <td class="border-b border-slate-100 px-3 py-2 font-medium dark:border-slate-800">
                  <div>{{ row.name }}</div>
                  <div class="text-[11px] font-normal text-slate-400">{{ row.groupName }}</div>
                </td>
                <td class="border-b border-slate-100 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">{{ row.dept }}</td>
                <td class="border-b border-slate-100 px-3 py-2 text-center dark:border-slate-800">
                  <button type="button" class="inline-flex cursor-pointer flex-wrap items-center justify-center gap-1" title="点击编辑工号与财务分组" @click.stop="openEditProfile(row)">
                    <UBadge :color="financeGroupBadgeColor(row.financeGroup)" variant="subtle" size="xs">
                      {{ row.financeGroup || '-' }}
                    </UBadge>
                    <UBadge v-if="row.isExempt" color="success" variant="subtle" size="xs">
                      免打卡
                    </UBadge>
                  </button>
                </td>
                <td class="border-b border-slate-100 px-3 py-2 text-center font-mono text-xs dark:border-slate-800">
                  <span class="text-slate-400">{{ row.shouldAttendDays }}</span>
                  <span class="mx-0.5 text-slate-300">/</span>
                  <span>{{ row.regularDays }}</span>
                  <span class="mx-0.5 text-slate-300">/</span>
                  <span class="text-blue-600 dark:text-blue-400">{{ row.weekendOvertimeDays }}</span>
                  <span class="mx-0.5 text-slate-300">/</span>
                  <span class="font-semibold">{{ row.totalAttendDays }}</span>
                </td>
                <td class="border-b border-slate-100 px-3 py-2 text-right font-mono dark:border-slate-800">{{ row.regularHours }}</td>
                <td class="border-b border-slate-100 px-3 py-2 text-right font-mono text-xs dark:border-slate-800">
                  <span class="text-blue-600 dark:text-blue-400">{{ row.weekdayOvertimeHours }}</span>
                  <span class="mx-0.5 text-slate-300">/</span>
                  <span class="text-emerald-600 dark:text-emerald-400">{{ row.weekendOvertimeHours }}</span>
                  <span class="mx-0.5 text-slate-300">/</span>
                  <span class="text-amber-600 dark:text-amber-400">{{ row.holidayOvertimeHours }}</span>
                </td>
                <td class="border-b border-slate-100 px-3 py-2 text-center text-xs dark:border-slate-800">
                  <span v-if="row.nightShiftDays > 0 || row.nightAllowanceCount > 0">
                    <span class="font-semibold text-emerald-600 dark:text-emerald-400">{{ row.nightAllowanceCount }}</span>
                    <span class="text-slate-400"> / {{ row.nightShiftDays }}</span>
                    <span v-if="row.nightAllowanceMissCount > 0" class="ml-1 text-[11px] text-amber-500">
                      (缺{{ row.nightAllowanceMissCount }})
                    </span>
                  </span>
                  <span v-else class="text-slate-300">-</span>
                </td>
                <td class="border-b border-slate-100 px-3 py-2 text-center font-mono text-xs dark:border-slate-800">
                  <span v-if="row.late1to10Count > 0 || row.lateOver10Count > 0" class="text-rose-600 dark:text-rose-400">
                    {{ row.late1to10Count }} / {{ row.lateOver10Count }}
                    <span class="block text-[11px] text-slate-400">{{ row.lateMinutes }}分</span>
                  </span>
                  <span v-else class="text-slate-300">-</span>
                </td>
                <td class="border-b border-slate-100 px-3 py-2 text-center font-mono text-xs dark:border-slate-800">
                  <span v-if="row.early1to10Count > 0 || row.earlyOver10Count > 0" class="text-orange-600 dark:text-orange-400">
                    {{ row.early1to10Count }} / {{ row.earlyOver10Count }}
                    <span class="block text-[11px] text-slate-400">{{ row.earlyMinutes }}分</span>
                  </span>
                  <span v-else class="text-slate-300">-</span>
                </td>
                <td class="border-b border-slate-100 px-3 py-2 text-xs dark:border-slate-800" :title="row.leaveSummary || ''">
                  <div v-if="row.personalLeaveHours > 0 || row.sickLeaveHours > 0 || otherUnpaidLeaveHours(row) > 0" class="text-rose-600 dark:text-rose-400">
                    <span v-if="row.personalLeaveHours > 0">事{{ row.personalLeaveHours }}h</span>
                    <span v-if="row.personalLeaveHours > 0 && row.sickLeaveHours > 0"> / </span>
                    <span v-if="row.sickLeaveHours > 0">病{{ row.sickLeaveHours }}h</span>
                    <span v-if="(row.personalLeaveHours > 0 || row.sickLeaveHours > 0) && otherUnpaidLeaveHours(row) > 0"> / </span>
                    <span v-if="otherUnpaidLeaveHours(row) > 0">其他无薪{{ otherUnpaidLeaveHours(row) }}h</span>
                  </div>
                  <div v-if="row.paidLeaveHours > 0" class="text-indigo-600 dark:text-indigo-400">
                    带薪{{ row.paidLeaveHours }}h
                  </div>
                  <div
                    v-if="!row.personalLeaveHours && !row.sickLeaveHours && !otherUnpaidLeaveHours(row) && !row.paidLeaveHours && row.leaveSummary"
                    class="max-w-[160px] truncate text-indigo-600 dark:text-indigo-400"
                  >
                    {{ row.leaveSummary }}
                  </div>
                  <div
                    v-if="!row.personalLeaveHours && !row.sickLeaveHours && !otherUnpaidLeaveHours(row) && !row.paidLeaveHours && !row.leaveSummary"
                    class="text-slate-300"
                  >
                    -
                  </div>
                </td>
                <td class="border-b border-slate-100 px-3 py-2 text-center font-mono text-xs dark:border-slate-800">
                  <span :class="row.absentDays > 0 ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-slate-300'">{{ row.absentDays }}</span>
                  <span class="mx-0.5 text-slate-300">/</span>
                  <span :class="row.bukaCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-300'">{{ row.bukaCount }}</span>
                  <span class="mx-0.5 text-slate-300">/</span>
                  <UBadge v-if="row.anomalyDays > 0" color="warning" variant="subtle" size="xs">{{ row.anomalyDays }}</UBadge>
                  <span v-else class="text-slate-300">0</span>
                </td>
                <td class="border-b border-slate-100 px-3 py-2 text-center dark:border-slate-800">
                  <div class="inline-flex items-center gap-1">
                    <UButton size="xs" color="primary" variant="ghost" icon="i-lucide-clock" @click.stop="openEmployeeDetail(row)">
                      明细
                    </UButton>
                    <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-pencil" @click.stop="openEditProfile(row)">
                      档案
                    </UButton>
                  </div>
                </td>
              </tr>
              <tr v-if="!employees.length">
                <td colspan="13" class="px-4 py-12 text-center text-slate-400">
                  {{ loadError ? '考勤核算加载失败，请点击上方「重试」按钮重新加载' : '暂无考勤数据' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Tab 2: Daily Details -->
        <div v-else-if="activeTab === 'daily'">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
            <div class="flex flex-wrap items-center gap-2">
              <UInput
                v-model="dailyKeyword"
                placeholder="快速筛选姓名 / 工号 / 部门 / 日期"
                icon="i-lucide-search"
                size="xs"
                class="w-60"
              />
              <UButton
                size="xs"
                :color="dailyFilterMode === 'all' ? 'primary' : 'neutral'"
                :variant="dailyFilterMode === 'all' ? 'solid' : 'ghost'"
                @click="dailyFilterMode = 'all'"
              >
                全部明细（{{ dailyDetails.length }}）
              </UButton>
              <UButton
                size="xs"
                :color="dailyFilterMode === 'anomaly' ? 'warning' : 'neutral'"
                :variant="dailyFilterMode === 'anomaly' ? 'solid' : 'ghost'"
                @click="dailyFilterMode = 'anomaly'"
              >
                仅异常/漏卡（{{ dailyAnomalyCount }}）
              </UButton>
            </div>
            <div class="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>每页</span>
              <USelect v-model="dailyPageSize" :items="dailyPageSizeItems" size="xs" class="w-24" />
              <span>共 {{ filteredDailyDetails.length }} 条</span>
            </div>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full min-w-[1540px] border-collapse text-sm">
              <thead class="bg-slate-50 text-xs text-slate-600 dark:bg-slate-950 dark:text-slate-300">
                <tr>
                  <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">日期</th>
                  <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">工号</th>
                  <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">姓名</th>
                  <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">部门</th>
                  <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">财务分组</th>
                  <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">班别</th>
                  <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">当天打卡记录</th>
                  <th class="border-b border-slate-200 px-3 py-3 text-right font-semibold dark:border-slate-800">正班(h)</th>
                  <th class="border-b border-slate-200 px-3 py-3 text-right font-semibold dark:border-slate-800">平/周/节加(h)</th>
                  <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">迟到/早退(分)</th>
                  <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">夜班补贴</th>
                  <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">企微请假/补卡</th>
                  <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">状态</th>
                  <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(d, idx) in pagedDailyDetails"
                  :key="`${d.userid}-${d.date}-${idx}`"
                  class="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  @click="openDayDetail(d)"
                >
                  <td class="border-b border-slate-100 px-3 py-2 font-mono text-xs dark:border-slate-800">{{ d.date }}</td>
                  <td class="border-b border-slate-100 px-3 py-2 font-mono text-xs text-slate-500 dark:border-slate-800">{{ d.employeeCode || '-' }}</td>
                  <td class="border-b border-slate-100 px-3 py-2 font-medium dark:border-slate-800">{{ d.name }}</td>
                  <td class="border-b border-slate-100 px-3 py-2 text-xs text-slate-500 dark:border-slate-800">{{ d.dept }}</td>
                  <td class="border-b border-slate-100 px-3 py-2 text-center text-xs dark:border-slate-800">{{ d.financeGroup || '-' }}</td>
                  <td class="border-b border-slate-100 px-3 py-2 text-center text-xs dark:border-slate-800">{{ d.shiftType }}</td>
                  <td class="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                    <div v-if="Array.isArray(d.allPunches) && d.allPunches.length" class="flex max-w-[360px] flex-wrap gap-1">
                      <span
                        v-for="(p, pIdx) in d.allPunches"
                        :key="`${d.userid}-${d.date}-p-${pIdx}`"
                        class="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[11px] leading-tight"
                        :class="punchChipClass(p)"
                        :title="punchChipTitle(p)"
                      >
                        <template v-if="p.status === 'missing'">
                          <span>{{ formatMissingChipLabel(p) }}</span>
                        </template>
                        <template v-else-if="p.status === 'normal'">
                          <span class="font-medium">{{ p.time || '-' }}</span>
                          <span v-if="p.schTime" class="text-[10px] opacity-70">{{ p.schTime }}{{ punchShortType(p.checkinType) }}</span>
                        </template>
                        <template v-else>
                          <span class="font-medium">{{ p.time || p.schTime || '-' }}</span>
                          <span class="text-[10px] font-sans">{{ p.label || '异常' }}</span>
                        </template>
                      </span>
                    </div>
                    <span v-else class="font-mono text-xs text-slate-600 dark:text-slate-300">{{ d.punchesText || '-' }}</span>
                  </td>
                  <td class="border-b border-slate-100 px-3 py-2 text-right font-mono dark:border-slate-800">{{ d.regularHours }}</td>
                  <td class="border-b border-slate-100 px-3 py-2 text-right font-mono text-xs text-blue-600 dark:border-slate-800 dark:text-blue-400">
                    {{ d.weekdayOvertimeHours }} / {{ d.weekendOvertimeHours }} / {{ d.holidayOvertimeHours }}
                  </td>
                  <td class="border-b border-slate-100 px-3 py-2 text-center font-mono text-xs dark:border-slate-800">
                    <span :class="d.lateMinutes > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-300'">{{ d.lateMinutes || 0 }}</span>
                    <span class="mx-0.5 text-slate-300">/</span>
                    <span :class="d.earlyMinutes > 0 ? 'text-orange-600 dark:text-orange-400' : 'text-slate-300'">{{ d.earlyMinutes || 0 }}</span>
                  </td>
                  <td class="border-b border-slate-100 px-3 py-2 text-center text-xs dark:border-slate-800">
                    <span v-if="d.nightAllowance === 1" class="font-medium text-emerald-600 dark:text-emerald-400">{{ d.nightAllowanceNote }}</span>
                    <span v-else-if="d.nightAllowanceNote" class="text-slate-400">{{ d.nightAllowanceNote }}</span>
                    <span v-else class="text-slate-300">-</span>
                  </td>
                  <td class="border-b border-slate-100 px-3 py-2 text-xs text-indigo-600 dark:border-slate-800 dark:text-indigo-400">{{ d.leaveText || '-' }}</td>
                  <td class="border-b border-slate-100 px-3 py-2 text-center dark:border-slate-800">
                    <div class="flex flex-col items-center gap-1">
                      <UBadge :color="dayStatusBadgeColor(d.status)" variant="subtle" size="xs">
                        {{ d.status }}
                      </UBadge>
                      <span
                        v-if="d.missingSlotsText"
                        class="max-w-[160px] truncate rounded bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                        :title="d.missingSlotsText"
                      >
                        {{ d.missingSlotsText }}
                      </span>
                    </div>
                  </td>
                  <td class="border-b border-slate-100 px-3 py-2 text-center dark:border-slate-800">
                    <UButton size="xs" color="primary" variant="ghost" icon="i-lucide-eye" @click.stop="openDayDetail(d)">
                      详情
                    </UButton>
                  </td>
                </tr>
                <tr v-if="!pagedDailyDetails.length">
                  <td colspan="14" class="px-4 py-12 text-center text-slate-400">
                    {{ loadError ? '考勤核算加载失败，请点击上方「重试」按钮重新加载' : (dailyDetails.length ? '当前筛选条件下无匹配明细' : '暂无明细记录') }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div
            v-if="filteredDailyDetails.length > dailyPageSize"
            class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400"
          >
            <span>
              当前显示第 {{ dailyPageRangeText }} 条，共 {{ filteredDailyDetails.length }} 条
            </span>
            <UPagination
              v-model:page="dailyPage"
              :total="filteredDailyDetails.length"
              :items-per-page="dailyPageSize"
              size="sm"
            />
          </div>
        </div>

        <!-- Tab 3: Anomalies -->
        <div v-else class="overflow-x-auto">
          <table class="w-full min-w-[1360px] border-collapse text-sm">
            <thead class="bg-slate-50 text-xs text-slate-600 dark:bg-slate-950 dark:text-slate-300">
              <tr>
                <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">日期</th>
                <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">工号</th>
                <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">姓名</th>
                <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">部门</th>
                <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">财务分组</th>
                <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">考勤组</th>
                <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">班别</th>
                <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">异常说明</th>
                <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">漏卡节点</th>
                <th class="border-b border-slate-200 px-3 py-3 text-left font-semibold dark:border-slate-800">当天全部打卡记录</th>
                <th class="border-b border-slate-200 px-3 py-3 text-center font-semibold dark:border-slate-800">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(d, idx) in anomalies"
                :key="`anom-${d.userid}-${d.date}-${idx}`"
                class="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60"
                @click="openDayDetail(d)"
              >
                <td class="border-b border-slate-100 px-3 py-2 font-mono text-xs dark:border-slate-800">{{ d.date }}</td>
                <td class="border-b border-slate-100 px-3 py-2 font-mono text-xs text-slate-500 dark:border-slate-800">{{ d.employeeCode || '-' }}</td>
                <td class="border-b border-slate-100 px-3 py-2 font-medium dark:border-slate-800">{{ d.name }}</td>
                <td class="border-b border-slate-100 px-3 py-2 text-xs text-slate-500 dark:border-slate-800">{{ d.dept }}</td>
                <td class="border-b border-slate-100 px-3 py-2 text-center text-xs dark:border-slate-800">{{ d.financeGroup || '-' }}</td>
                <td class="border-b border-slate-100 px-3 py-2 text-xs text-slate-500 dark:border-slate-800">{{ d.groupName }}</td>
                <td class="border-b border-slate-100 px-3 py-2 text-center text-xs dark:border-slate-800">{{ d.shiftType }}</td>
                <td class="border-b border-slate-100 px-3 py-2 text-center dark:border-slate-800">
                  <UBadge :color="dayStatusBadgeColor(d.status)" variant="subtle" size="xs">{{ d.status }}</UBadge>
                </td>
                <td class="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                  <div v-if="splitMissingSlots(d.missingSlotsText).length" class="flex flex-wrap gap-1">
                    <UBadge
                      v-for="(slot, sIdx) in splitMissingSlots(d.missingSlotsText)"
                      :key="`${d.userid}-${d.date}-slot-${sIdx}`"
                      color="error"
                      variant="subtle"
                      size="xs"
                    >
                      {{ slot }}
                    </UBadge>
                  </div>
                  <span v-else class="text-xs text-slate-400">-</span>
                </td>
                <td class="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                  <div v-if="Array.isArray(d.allPunches) && d.allPunches.length" class="flex max-w-[380px] flex-wrap gap-1">
                    <span
                      v-for="(p, pIdx) in d.allPunches"
                      :key="`anom-${d.userid}-${d.date}-p-${pIdx}`"
                      class="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[11px] leading-tight"
                      :class="punchChipClass(p)"
                      :title="punchChipTitle(p)"
                    >
                      <template v-if="p.status === 'missing'">
                        <span>{{ formatMissingChipLabel(p) }}</span>
                      </template>
                      <template v-else-if="p.status === 'normal'">
                        <span class="font-medium">{{ p.time || '-' }}</span>
                        <span v-if="p.schTime" class="text-[10px] opacity-70">{{ p.schTime }}{{ punchShortType(p.checkinType) }}</span>
                      </template>
                      <template v-else>
                        <span class="font-medium">{{ p.time || p.schTime || '-' }}</span>
                        <span class="text-[10px] font-sans">{{ p.label || '异常' }}</span>
                      </template>
                    </span>
                  </div>
                  <span v-else class="font-mono text-xs text-slate-600 dark:text-slate-300">{{ d.punchesText || '-' }}</span>
                </td>
                <td class="border-b border-slate-100 px-3 py-2 text-center dark:border-slate-800">
                  <UButton size="xs" color="primary" variant="ghost" icon="i-lucide-eye" @click.stop="openDayDetail(d)">
                    详情
                  </UButton>
                </td>
              </tr>
              <tr v-if="!anomalies.length">
                <td colspan="11" class="px-4 py-12 text-center text-slate-400">当前区间无漏卡或异常记录</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <!-- Single-Day & Employee Punch Detail Modal -->
    <UModal v-model:open="detailModalOpen" :title="detailModalTitle" :ui="{ content: 'sm:max-w-4xl' }">
      <template #body>
        <div v-if="detailEmployeeInfo" class="space-y-4">
          <!-- Employee & Selected Day Summary -->
          <div class="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-base font-semibold text-slate-900 dark:text-white">{{ detailEmployeeInfo.name }}</span>
                <span v-if="detailEmployeeInfo.employeeCode" class="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-xs text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                  {{ detailEmployeeInfo.employeeCode }}
                </span>
                <UBadge :color="financeGroupBadgeColor(detailEmployeeInfo.financeGroup)" variant="subtle" size="xs">
                  {{ detailEmployeeInfo.financeGroup || '-' }}
                </UBadge>
                <span class="text-xs text-slate-500 dark:text-slate-400">
                  {{ detailEmployeeInfo.dept || '-' }} · {{ detailEmployeeInfo.groupName || '-' }}
                </span>
              </div>
              <div v-if="selectedDayRow" class="flex flex-wrap items-center gap-2 text-xs">
                <span class="font-mono font-medium text-slate-700 dark:text-slate-200">{{ selectedDayRow.date }}</span>
                <span class="rounded bg-slate-200/70 px-1.5 py-0.5 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                  {{ selectedDayRow.shiftType || '-' }}
                </span>
                <span class="rounded bg-slate-200/70 px-1.5 py-0.5 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                  {{ selectedDayRow.calcMode || '-' }}
                </span>
                <UBadge :color="dayStatusBadgeColor(selectedDayRow.status)" variant="subtle" size="xs">
                  {{ selectedDayRow.status }}
                </UBadge>
              </div>
            </div>

            <div
              v-if="selectedDayRow?.missingSlotsText"
              class="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-800/80 dark:bg-rose-950/50 dark:text-rose-300"
            >
              <span class="font-semibold">漏卡节点：</span>
              <UBadge
                v-for="(slot, sIdx) in splitMissingSlots(selectedDayRow.missingSlotsText)"
                :key="`modal-slot-${sIdx}`"
                color="error"
                variant="subtle"
                size="xs"
              >
                {{ slot }}
              </UBadge>
            </div>

            <div v-if="selectedDayRow" class="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>正班 <strong class="font-mono text-slate-800 dark:text-slate-200">{{ selectedDayRow.regularHours }}h</strong></span>
              <span>
                加班 <strong class="font-mono text-blue-600 dark:text-blue-400">{{ selectedDayRow.weekdayOvertimeHours }} / {{ selectedDayRow.weekendOvertimeHours }} / {{ selectedDayRow.holidayOvertimeHours }}h</strong>
              </span>
              <span v-if="selectedDayRow.lateMinutes || selectedDayRow.earlyMinutes">
                迟到/早退 <strong class="font-mono text-rose-600 dark:text-rose-400">{{ selectedDayRow.lateMinutes || 0 }} / {{ selectedDayRow.earlyMinutes || 0 }}分</strong>
              </span>
              <span v-if="selectedDayRow.leaveText">
                请假/补卡 <strong class="text-indigo-600 dark:text-indigo-400">{{ selectedDayRow.leaveText }}</strong>
              </span>
            </div>
          </div>

          <!-- Selected Day Timeline -->
          <div>
            <div class="mb-2 flex items-center justify-between">
              <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">
                当天全部打卡时间线
                <span v-if="selectedDayRow" class="ml-1 font-mono text-xs font-normal text-slate-400">({{ selectedDayRow.date }})</span>
              </h3>
              <span v-if="selectedDayRow" class="text-xs text-slate-400">
                共 {{ selectedDayPunches.length }} 个打卡节点
              </span>
            </div>

            <div
              v-if="selectedDayRow && selectedDayPunches.length"
              class="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
            >
              <ol class="relative space-y-2.5 border-l border-slate-200 pl-4 dark:border-slate-700">
                <li
                  v-for="(p, pIdx) in selectedDayPunches"
                  :key="`timeline-${selectedDayRow.date}-${pIdx}`"
                  class="relative rounded-lg border px-3 py-2 text-xs transition-colors"
                  :class="timelineCardClass(p)"
                >
                  <span
                    class="absolute -left-[21px] top-3 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-slate-900"
                    :class="timelineDotClass(p)"
                  />
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-mono text-xs font-semibold text-slate-700 dark:text-slate-200">
                        应打 {{ p.schTime || '自由班' }}
                      </span>
                      <span class="text-slate-500 dark:text-slate-400">{{ p.checkinType || '打卡' }}</span>
                      <span class="text-slate-300 dark:text-slate-600">→</span>
                      <span
                        class="font-mono text-sm font-semibold"
                        :class="p.status === 'missing' ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'"
                      >
                        {{ p.time || '未打卡' }}
                      </span>
                    </div>
                    <UBadge :color="punchStatusBadgeColor(p.status)" variant="subtle" size="xs">
                      {{ p.label || (p.status === 'missing' ? '缺卡' : '正常') }}
                    </UBadge>
                  </div>
                  <p v-if="p.note" class="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    备注：{{ p.note }}
                  </p>
                </li>
              </ol>
            </div>
            <div
              v-else-if="selectedDayRow"
              class="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-400 dark:border-slate-800"
            >
              原始打卡文本：{{ selectedDayRow.punchesText || '当天无打卡记录' }}
            </div>
            <div
              v-else
              class="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-400 dark:border-slate-800"
            >
              当前统计区间内暂无该员工的每日考勤明细
            </div>
          </div>

          <!-- Employee Period Daily Records -->
          <div v-if="detailEmployeeDays.length">
            <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">
                本区间全部每日记录（{{ detailEmployeeDays.length }} 天，异常/漏卡 {{ detailEmployeeAnomalyCount }} 天）
              </h3>
              <div class="flex items-center gap-1">
                <UButton
                  size="xs"
                  :color="detailDaysFilter === 'all' ? 'primary' : 'neutral'"
                  :variant="detailDaysFilter === 'all' ? 'solid' : 'ghost'"
                  @click="detailDaysFilter = 'all'"
                >
                  全部（{{ detailEmployeeDays.length }}）
                </UButton>
                <UButton
                  size="xs"
                  :color="detailDaysFilter === 'anomaly' ? 'warning' : 'neutral'"
                  :variant="detailDaysFilter === 'anomaly' ? 'solid' : 'ghost'"
                  @click="detailDaysFilter = 'anomaly'"
                >
                  仅看异常/漏卡（{{ detailEmployeeAnomalyCount }}）
                </UButton>
              </div>
            </div>

            <div class="max-h-72 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table class="w-full border-collapse text-xs">
                <thead class="sticky top-0 bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300">
                  <tr>
                    <th class="border-b border-slate-200 px-2.5 py-2 text-left font-semibold dark:border-slate-800">日期</th>
                    <th class="border-b border-slate-200 px-2.5 py-2 text-center font-semibold dark:border-slate-800">班别</th>
                    <th class="border-b border-slate-200 px-2.5 py-2 text-center font-semibold dark:border-slate-800">状态</th>
                    <th class="border-b border-slate-200 px-2.5 py-2 text-left font-semibold dark:border-slate-800">漏卡节点</th>
                    <th class="border-b border-slate-200 px-2.5 py-2 text-left font-semibold dark:border-slate-800">打卡记录</th>
                    <th class="border-b border-slate-200 px-2.5 py-2 text-right font-semibold dark:border-slate-800">正班(h)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="item in filteredDetailEmployeeDays"
                    :key="`emp-day-${item.userid}-${item.date}`"
                    class="cursor-pointer transition-colors"
                    :class="selectedDayRow?.date === item.date
                      ? 'bg-blue-50/80 dark:bg-blue-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'"
                    @click="selectedDayDate = item.date"
                  >
                    <td class="border-b border-slate-100 px-2.5 py-2 font-mono dark:border-slate-800">{{ item.date }}</td>
                    <td class="border-b border-slate-100 px-2.5 py-2 text-center dark:border-slate-800">{{ item.shiftType }}</td>
                    <td class="border-b border-slate-100 px-2.5 py-2 text-center dark:border-slate-800">
                      <UBadge :color="dayStatusBadgeColor(item.status)" variant="subtle" size="xs">{{ item.status }}</UBadge>
                    </td>
                    <td class="border-b border-slate-100 px-2.5 py-2 dark:border-slate-800">
                      <span v-if="item.missingSlotsText" class="font-medium text-rose-600 dark:text-rose-400">{{ item.missingSlotsText }}</span>
                      <span v-else class="text-slate-400">-</span>
                    </td>
                    <td class="border-b border-slate-100 px-2.5 py-2 dark:border-slate-800">
                      <div v-if="Array.isArray(item.allPunches) && item.allPunches.length" class="flex flex-wrap gap-1">
                        <span
                          v-for="(p, pIdx) in item.allPunches"
                          :key="`sub-${item.date}-${pIdx}`"
                          class="inline-flex items-center gap-0.5 rounded border px-1 py-0.5 font-mono text-[10px] leading-tight"
                          :class="punchChipClass(p)"
                        >
                          <template v-if="p.status === 'missing'">{{ formatMissingChipLabel(p) }}</template>
                          <template v-else>{{ p.time || '-' }}</template>
                        </span>
                      </div>
                      <span v-else class="font-mono text-slate-500 dark:text-slate-400">{{ item.punchesText || '-' }}</span>
                    </td>
                    <td class="border-b border-slate-100 px-2.5 py-2 text-right font-mono dark:border-slate-800">{{ item.regularHours }}</td>
                  </tr>
                  <tr v-if="!filteredDetailEmployeeDays.length">
                    <td colspan="6" class="px-3 py-6 text-center text-slate-400">当前筛选下无记录</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full items-center justify-between gap-2">
          <span class="text-xs text-slate-400">点击下方任意日期行可切换查看该日完整打卡时间线</span>
          <div class="flex items-center gap-2">
            <UButton
              v-if="detailEmployeeSummaryRow"
              color="neutral"
              variant="outline"
              size="sm"
              icon="i-lucide-pencil"
              @click="openEditFromDetail"
            >
              编辑财务档案
            </UButton>
            <UButton color="primary" size="sm" @click="detailModalOpen = false">关闭</UButton>
          </div>
        </div>
      </template>
    </UModal>

    <!-- Edit Employee Finance Profile Modal -->
    <UModal v-model:open="profileModalOpen" title="编辑员工财务档案" :ui="{ content: 'sm:max-w-md' }">
      <template #body>
        <div class="space-y-4">
          <div class="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
            <div class="flex justify-between">
              <span class="text-slate-400">员工姓名</span>
              <span class="font-medium">{{ editProfile.employeeName }}</span>
            </div>
            <div class="mt-1 flex justify-between">
              <span class="text-slate-400">企微账号</span>
              <span class="font-mono text-xs">{{ editProfile.userid }}</span>
            </div>
            <div class="mt-1 flex justify-between">
              <span class="text-slate-400">当前企微组</span>
              <span class="text-xs">{{ editProfile.groupName }}</span>
            </div>
          </div>

          <UFormField label="员工工号">
            <UInput v-model="editProfile.employeeCode" maxlength="32" placeholder="例如：003911" class="w-full font-mono" />
          </UFormField>

          <UFormField label="财务分组">
            <USelect v-model="editProfile.financeGroup" :items="financeGroupEditItems" class="w-full" />
          </UFormField>

          <UFormField label="免打卡" hint="开启后自动按满勤核算，不计缺卡与旷工">
            <div class="flex items-center gap-2 pt-1">
              <USwitch v-model="editProfile.isExempt" />
              <span class="text-xs text-slate-500 dark:text-slate-400">
                {{ editProfile.isExempt ? '免打卡满勤' : '正常考勤打卡' }}
              </span>
            </div>
          </UFormField>

          <UFormField label="备注">
            <UInput v-model="editProfile.remark" maxlength="255" placeholder="可选，记录分组调整说明" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton variant="outline" @click="profileModalOpen = false">取消</UButton>
          <UButton color="primary" :loading="savingProfile" @click="saveProfile">保存并重新核算</UButton>
        </div>
      </template>
    </UModal>

    <!-- Archive Sync Confirmation Modal -->
    <UModal v-model:open="syncModalOpen" title="同步企业微信考勤归档" :ui="{ content: 'sm:max-w-md' }">
      <template #body>
        <div class="space-y-3 text-sm text-slate-600 dark:text-slate-300">
          <p>
            将从企业微信拉取以下日期区间的打卡流水与日报并幂等写入归档表（单次最多支持 93 天）：
          </p>
          <div class="rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800 dark:bg-slate-800/70 dark:text-slate-200">
            {{ filters.startDate }} ~ {{ filters.endDate }}
          </div>
          <p class="text-xs text-slate-400">
            同步完成后将自动重新核算当前报表。归档用于保留离职人员考勤记录及补刷延迟审批。
          </p>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton variant="outline" :disabled="syncingArchive" @click="syncModalOpen = false">取消</UButton>
          <UButton color="primary" :loading="syncingArchive" @click="handleArchiveSync">开始同步</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>

<script setup>
import {
  exportWecomAttendanceReport,
  getWecomAttendanceReport,
  syncWecomAttendanceArchive,
  updateWecomAttendanceProfile,
} from '@/api/tk_custom/wecomAttendance'

function defaultMonthRange(now = new Date()) {
  let y = now.getFullYear()
  let m = now.getMonth() + 1
  let d = now.getDate()
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now)
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]))
    if (map.year && map.month && map.day) {
      y = Number(map.year)
      m = Number(map.month)
      d = Number(map.day)
    }
  } catch {
    // Fallback to local clock when Intl timeZone is unavailable
  }
  const mm = String(m).padStart(2, '0')
  const endDay = d > 1 ? d - 1 : 1
  const dd = String(endDay).padStart(2, '0')
  return { startDate: `${y}-${mm}-01`, endDate: `${y}-${mm}-${dd}` }
}

function createEmptySummary() {
  return {
    employeeCount: 0,
    workshopCount: 0,
    officeCount: 0,
    totalRegularHours: 0,
    totalWeekdayOvertimeHours: 0,
    totalWeekendOvertimeHours: 0,
    totalHolidayOvertimeHours: 0,
    totalOvertimeHours: 0,
    totalNightAllowanceCount: 0,
    totalNightAllowanceMissCount: 0,
    totalLeaveCount: 0,
    totalBukaCount: 0,
    totalAbsentDays: 0,
    totalAnomalyDays: 0,
  }
}

function sanitizeProfileRemark(text) {
  if (!text || typeof text !== 'string') return ''
  return text
    .split(/[；;]+/)
    .map((part) => part.trim())
    .filter((part) => part && part !== '离职归档' && !part.startsWith('【预警】'))
    .join('；')
}

const FINANCE_GROUPS = ['时薪', '计件', '月薪', '月薪加班', '月薪11小时', '月薪9.5小时', '保安']
const NORMAL_DAY_STATUSES = new Set(['正常', '请假', '免打卡', '双休(自动)'])

const toast = useToast()
const loading = ref(false)
const loadError = ref('')
const exporting = ref(false)
const syncingArchive = ref(false)
const syncModalOpen = ref(false)
const savingProfile = ref(false)
const profileModalOpen = ref(false)
const detailModalOpen = ref(false)
const detailUserId = ref('')
const detailFallbackEmployee = ref(null)
const detailFallbackDay = ref(null)
const selectedDayDate = ref('')
const detailDaysFilter = ref('all')
const activeTab = ref('summary')

const dailyKeyword = ref('')
const dailyFilterMode = ref('all')
const dailyPage = ref(1)
const dailyPageSize = ref(100)
const dailyPageSizeItems = [
  { label: '50 条', value: 50 },
  { label: '100 条', value: 100 },
  { label: '200 条', value: 200 },
]

let reportRequestSeq = 0

const filters = reactive({
  ...defaultMonthRange(),
  scope: 'all',
  financeGroup: 'all',
  keyword: '',
  swapWeekend: true,
})

const lastQueriedFilters = ref(null)

const meta = ref({ startDate: '', endDate: '', scope: 'all', generatedAt: '' })
const summary = ref(createEmptySummary())
const employees = ref([])
const dailyDetails = ref([])
const anomalies = ref([])

const scopeItems = computed(() => [
  {
    label: meta.value?.scope === 'all' && summary.value.employeeCount > 0
      ? `全厂（${summary.value.employeeCount}人）`
      : '全厂',
    value: 'all',
  },
  { label: '车间工时制（32+33）', value: 'workshop' },
  { label: '办公室/固定班（22-30）', value: 'office' },
  { label: '保安（31）', value: 'guard' },
])

const financeGroupFilterItems = [
  { label: '全部财务分组', value: 'all' },
  ...FINANCE_GROUPS.map((g) => ({ label: g, value: g })),
]

const financeGroupEditItems = [
  { label: '按企微规则组自动兜底', value: '__auto__' },
  ...FINANCE_GROUPS.map((g) => ({ label: g, value: g })),
]

const dateRange = computed({
  get: () => (filters.startDate && filters.endDate ? [filters.startDate, filters.endDate] : []),
  set: (val) => {
    if (Array.isArray(val) && val[0] && val[1]) {
      filters.startDate = String(val[0]).slice(0, 10)
      filters.endDate = String(val[1]).slice(0, 10)
    }
  },
})

function buildQueryParams() {
  return {
    startDate: filters.startDate,
    endDate: filters.endDate,
    scope: filters.scope,
    financeGroup: filters.financeGroup === 'all' ? '' : filters.financeGroup,
    keyword: filters.keyword,
    swapWeekend: filters.swapWeekend ? '1' : '0',
  }
}

const hasUnappliedFilters = computed(() => {
  const prev = lastQueriedFilters.value
  if (!prev) return false
  const cur = buildQueryParams()
  return (
    prev.startDate !== cur.startDate
    || prev.endDate !== cur.endDate
    || prev.scope !== cur.scope
    || prev.financeGroup !== cur.financeGroup
    || prev.keyword !== cur.keyword
    || prev.swapWeekend !== cur.swapWeekend
  )
})

const editProfile = reactive({
  userid: '',
  employeeName: '',
  groupName: '',
  employeeCode: '',
  financeGroup: '__auto__',
  isExempt: false,
  remark: '',
})

function financeGroupBadgeColor(fg) {
  if (fg === '时薪' || fg === '计件') return 'primary'
  if (fg === '月薪加班' || fg === '月薪11小时' || fg === '月薪9.5小时') return 'info'
  if (fg === '保安') return 'warning'
  return 'neutral'
}

function dayStatusBadgeColor(status) {
  if (status === '正常' || status === '免打卡') return 'success'
  if (status === '请假') return 'info'
  if (status === '双休(自动)') return 'neutral'
  if (typeof status === 'string' && (status.includes('缺卡') || status.includes('旷工'))) return 'error'
  return 'warning'
}

function punchStatusBadgeColor(status) {
  if (status === 'missing') return 'error'
  if (status === 'late' || status === 'early' || status === 'anomaly') return 'warning'
  return 'success'
}

function punchShortType(checkinType) {
  if (!checkinType) return ''
  if (checkinType.includes('上班')) return '上班'
  if (checkinType.includes('下班')) return '下班'
  return checkinType === '打卡' ? '' : checkinType
}

function formatMissingChipLabel(punch) {
  const shortType = punchShortType(punch?.checkinType)
  const label = punch?.label || '缺卡'
  const schPrefix = punch?.schTime ? `${punch.schTime} ` : ''
  if (shortType && !label.includes(shortType)) {
    return `${schPrefix}${shortType}${label}`
  }
  return `${schPrefix}${label}`
}

function punchChipClass(punch) {
  if (punch?.status === 'missing') {
    return 'border-dashed border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-700/80 dark:bg-rose-950/50 dark:text-rose-300'
  }
  if (punch?.status === 'late' || punch?.status === 'early' || punch?.status === 'anomaly') {
    return 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/80 dark:bg-amber-950/50 dark:text-amber-300'
  }
  return 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300'
}

function punchChipTitle(punch) {
  if (!punch) return ''
  const parts = []
  if (punch.schTime) parts.push(`应打 ${punch.schTime}`)
  if (punch.checkinType) parts.push(punch.checkinType)
  parts.push(`实际 ${punch.time || '未打卡'}`)
  if (punch.label) parts.push(punch.label)
  if (punch.note) parts.push(`备注：${punch.note}`)
  return parts.join(' | ')
}

function timelineCardClass(punch) {
  if (punch?.status === 'missing') {
    return 'border-dashed border-rose-300 bg-rose-50/60 dark:border-rose-800/80 dark:bg-rose-950/30'
  }
  if (punch?.status === 'late' || punch?.status === 'early' || punch?.status === 'anomaly') {
    return 'border-amber-200 bg-amber-50/60 dark:border-amber-800/70 dark:bg-amber-950/30'
  }
  return 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/40'
}

function timelineDotClass(punch) {
  if (punch?.status === 'missing') return 'bg-rose-500'
  if (punch?.status === 'late' || punch?.status === 'early' || punch?.status === 'anomaly') return 'bg-amber-500'
  return 'bg-emerald-500'
}

function splitMissingSlots(text) {
  if (!text || typeof text !== 'string') return []
  return text
    .split(/[、，,]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function isAnomalyDayRow(row) {
  if (!row) return false
  return Boolean(row.missingSlotsText) || (Boolean(row.status) && !NORMAL_DAY_STATUSES.has(row.status))
}

function otherUnpaidLeaveHours(row) {
  const unpaid = Number(row?.unpaidLeaveHours || 0)
  const personal = Number(row?.personalLeaveHours || 0)
  const sick = Number(row?.sickLeaveHours || 0)
  const diff = Math.round((unpaid - personal - sick) * 100) / 100
  return diff > 0 ? diff : 0
}

const dailyAnomalyCount = computed(() => {
  return dailyDetails.value.filter(isAnomalyDayRow).length
})

const filteredDailyDetails = computed(() => {
  const kw = dailyKeyword.value.trim().toLowerCase()
  return dailyDetails.value.filter((d) => {
    if (dailyFilterMode.value === 'anomaly' && !isAnomalyDayRow(d)) {
      return false
    }
    if (!kw) return true
    return (
      String(d.name || '').toLowerCase().includes(kw)
      || String(d.employeeCode || '').toLowerCase().includes(kw)
      || String(d.dept || '').toLowerCase().includes(kw)
      || String(d.date || '').toLowerCase().includes(kw)
      || String(d.shiftType || '').toLowerCase().includes(kw)
    )
  })
})

const pagedDailyDetails = computed(() => {
  const size = Number(dailyPageSize.value) || 100
  const start = (dailyPage.value - 1) * size
  return filteredDailyDetails.value.slice(start, start + size)
})

const dailyPageRangeText = computed(() => {
  const total = filteredDailyDetails.value.length
  if (!total) return '0 - 0'
  const size = Number(dailyPageSize.value) || 100
  const start = (dailyPage.value - 1) * size + 1
  const end = Math.min(total, start + size - 1)
  return `${start} - ${end}`
})

watch([dailyKeyword, dailyFilterMode, dailyPageSize], () => {
  dailyPage.value = 1
})

const detailEmployeeSummaryRow = computed(() => {
  if (!detailUserId.value) return null
  return employees.value.find((emp) => emp.userid === detailUserId.value) || null
})

const detailEmployeeDays = computed(() => {
  if (!detailUserId.value) return []
  return dailyDetails.value.filter((d) => d.userid === detailUserId.value)
})

const detailEmployeeAnomalyCount = computed(() => {
  return detailEmployeeDays.value.filter(isAnomalyDayRow).length
})

const filteredDetailEmployeeDays = computed(() => {
  if (detailDaysFilter.value === 'anomaly') {
    return detailEmployeeDays.value.filter(isAnomalyDayRow)
  }
  return detailEmployeeDays.value
})

const selectedDayRow = computed(() => {
  if (detailEmployeeDays.value.length) {
    if (selectedDayDate.value) {
      const matched = detailEmployeeDays.value.find((d) => d.date === selectedDayDate.value)
      if (matched) return matched
    }
    return detailEmployeeDays.value[0] || null
  }
  return detailFallbackDay.value || null
})

const selectedDayPunches = computed(() => {
  const list = selectedDayRow.value?.allPunches
  return Array.isArray(list) ? list : []
})

const detailEmployeeInfo = computed(() => {
  return detailEmployeeSummaryRow.value || selectedDayRow.value || detailFallbackEmployee.value
})

const detailModalTitle = computed(() => {
  const emp = detailEmployeeInfo.value
  if (!emp) return '打卡记录详情'
  return `${emp.name} — 当天打卡与区间明细`
})

function openDayDetail(dayRow) {
  if (!dayRow?.userid) return
  detailUserId.value = dayRow.userid
  detailFallbackEmployee.value = dayRow
  detailFallbackDay.value = dayRow
  selectedDayDate.value = dayRow.date || ''
  detailDaysFilter.value = 'all'
  detailModalOpen.value = true
}

function openEmployeeDetail(empRow) {
  if (!empRow?.userid) return
  detailUserId.value = empRow.userid
  detailFallbackEmployee.value = empRow
  const empDays = dailyDetails.value.filter((d) => d.userid === empRow.userid)
  const empFallbackAnomaly = empDays.length
    ? null
    : (anomalies.value.find((d) => d.userid === empRow.userid) || null)
  detailFallbackDay.value = empFallbackAnomaly
  const firstAnomaly = empDays.find(isAnomalyDayRow)
  selectedDayDate.value = firstAnomaly?.date || empDays[0]?.date || empFallbackAnomaly?.date || ''
  detailDaysFilter.value = firstAnomaly ? 'anomaly' : 'all'
  detailModalOpen.value = true
}

function openEditFromDetail() {
  const row = detailEmployeeSummaryRow.value
  if (!row) return
  detailModalOpen.value = false
  openEditProfile(row)
}

function openEditProfile(row) {
  editProfile.userid = row.userid
  editProfile.employeeName = row.name
  editProfile.groupName = row.groupName
  editProfile.employeeCode = row.employeeCode || ''
  if (typeof row.rawFinanceGroup === 'string') {
    const rawFg = row.rawFinanceGroup.trim()
    editProfile.financeGroup = rawFg && FINANCE_GROUPS.includes(rawFg) ? rawFg : '__auto__'
  } else {
    editProfile.financeGroup = FINANCE_GROUPS.includes(row.financeGroup) ? row.financeGroup : '__auto__'
  }
  editProfile.isExempt = Boolean(row.isExempt)
  editProfile.remark = typeof row.rawProfileRemark === 'string'
    ? row.rawProfileRemark
    : sanitizeProfileRemark(row.profileRemark)
  profileModalOpen.value = true
}

async function saveProfile() {
  if (savingProfile.value || !editProfile.userid) return
  savingProfile.value = true
  try {
    const res = await updateWecomAttendanceProfile({
      userid: editProfile.userid,
      employeeCode: editProfile.employeeCode,
      employeeName: editProfile.employeeName,
      financeGroup: editProfile.financeGroup === '__auto__' ? '' : editProfile.financeGroup,
      isExempt: Boolean(editProfile.isExempt),
      remark: editProfile.remark,
    })
    if (res?.code !== 200) {
      throw new Error(res?.msg || '保存员工财务档案失败')
    }
    toast.add({ title: '财务档案已更新，正在重新核算', color: 'success' })
    profileModalOpen.value = false
    await loadReport()
  } catch (error) {
    toast.add({ title: error?.message || '保存员工财务档案失败', color: 'error' })
  } finally {
    savingProfile.value = false
  }
}

function openSyncModal() {
  syncModalOpen.value = true
}

async function handleArchiveSync() {
  if (syncingArchive.value) return
  syncingArchive.value = true
  try {
    const res = await syncWecomAttendanceArchive({
      startDate: filters.startDate,
      endDate: filters.endDate,
    })
    if (res?.code !== 200) {
      throw new Error(res?.msg || '企微考勤归档同步失败')
    }
    syncModalOpen.value = false
    const punchCount = res?.punchRows ?? res?.data?.punchRows
    const dailyCount = res?.dailyRows ?? res?.data?.dailyRows
    const detailText = (punchCount !== undefined || dailyCount !== undefined)
      ? `（日报 ${dailyCount ?? 0} 条，打卡 ${punchCount ?? 0} 条）`
      : ''
    toast.add({ title: `企微考勤归档同步完成${detailText}，正在重新核算`, color: 'success' })
    await loadReport()
  } catch (error) {
    toast.add({ title: error?.message || '企微考勤归档同步失败', color: 'error' })
  } finally {
    syncingArchive.value = false
  }
}

async function loadReport() {
  const seq = ++reportRequestSeq
  loading.value = true
  loadError.value = ''
  const queryParams = buildQueryParams()
  try {
    const res = await getWecomAttendanceReport(queryParams)
    if (seq !== reportRequestSeq) return
    if (res?.code !== 200 || !res?.data) {
      throw new Error(res?.msg || '查询考勤核算失败')
    }
    meta.value = res.data.meta || {}
    summary.value = res.data.summary || createEmptySummary()
    employees.value = res.data.employees || []
    dailyDetails.value = res.data.dailyDetails || []
    anomalies.value = res.data.anomalies || []
    lastQueriedFilters.value = { ...queryParams }
    dailyPage.value = 1
  } catch (error) {
    if (seq !== reportRequestSeq) return
    const msg = error?.message || '查询考勤核算失败'
    loadError.value = msg
    toast.add({ title: msg, color: 'error' })
  } finally {
    if (seq === reportRequestSeq) {
      loading.value = false
    }
  }
}

function resetFilters() {
  Object.assign(filters, defaultMonthRange(), {
    scope: 'all',
    financeGroup: 'all',
    keyword: '',
    swapWeekend: true,
  })
  loadReport()
}

async function handleExport() {
  if (exporting.value) return
  exporting.value = true
  try {
    if (hasUnappliedFilters.value) {
      toast.add({
        title: `当前筛选条件尚未重新查询，将按当前条件（${filters.startDate} ~ ${filters.endDate}）导出`,
        color: 'info',
      })
    }
    const scopeLabel = filters.scope === 'workshop' ? '车间' : filters.scope === 'office' ? '办公室' : filters.scope === 'guard' ? '保安' : '全厂'
    await exportWecomAttendanceReport(
      {
        startDate: filters.startDate,
        endDate: filters.endDate,
        scope: filters.scope,
        financeGroup: filters.financeGroup === 'all' ? '' : filters.financeGroup,
        keyword: filters.keyword,
        swapWeekend: filters.swapWeekend,
      },
      `财务考勤核算_${scopeLabel}_${filters.startDate}_${filters.endDate}.xlsx`,
    )
  } catch (error) {
    toast.add({ title: error?.message || '导出表格失败', color: 'error' })
  } finally {
    exporting.value = false
  }
}

onMounted(() => {
  loadReport()
})
</script>
