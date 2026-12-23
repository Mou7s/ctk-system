<template>
  <USlideover
    v-model:open="open"
    side="right"
    :ui="{ content: '!w-[95vw] !max-w-5xl rounded-l-2xl rounded-r-none' }"
  >
    <template #content>
      <div class="flex h-full min-h-0 flex-col bg-[var(--app-surface)]">
        <!-- Header -->
        <header class="flex shrink-0 items-start justify-between gap-4 border-b border-default px-5 py-4">
          <div class="min-w-0 space-y-2">
            <div class="flex flex-wrap items-center gap-2">
              <h3 class="text-base font-bold text-highlighted sm:text-lg">
                {{ isCreate ? '新建样单（表格1 · 业务申请）' : (form.sampleNo || `样单 #${form.id}`) }}
              </h3>
              <UBadge
                :color="form.sampleSource === 'outsource' ? 'warning' : (form.sampleSource === 'inhouse' ? 'info' : 'neutral')"
                variant="soft"
                size="sm"
              >
                {{ getSampleSourceLabel(form.sampleSource) }}
              </UBadge>
              <UBadge
                :color="stageMeta.color"
                variant="subtle"
                size="sm"
              >
                {{ stageMeta.label }}
              </UBadge>
              <UBadge v-if="!isCreate" color="neutral" variant="outline" size="sm">
                第 {{ form.roundNo || 1 }} 轮
              </UBadge>
              <UBadge
                v-if="liveOnTimeMeta"
                :color="liveOnTimeMeta.color"
                variant="soft"
                size="sm"
              >
                {{ liveOnTimeMeta.label }}
              </UBadge>
              <UBadge
                v-if="effectiveOverallResult"
                :color="effectiveOverallResult === 'Pass' ? 'success' : 'error'"
                variant="soft"
                size="sm"
              >
                综合结果：{{ effectiveOverallResult }}
              </UBadge>
            </div>
            <p class="text-xs text-muted">
              各部门仅填写对应的<span class="font-medium text-amber-700 dark:text-amber-300">黄色高亮区域</span>；附件走受保护私有通道上传与下载，不会暴露直链。
            </p>
          </div>
          <UButton
            color="neutral"
            variant="ghost"
            icon="i-lucide-x"
            aria-label="关闭抽屉"
            @click="open = false"
          />
        </header>

        <!-- 4-Stage Visual Stepper -->
        <div class="shrink-0 border-b border-default bg-elevated/40 px-5 py-3">
          <ol class="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <li
              v-for="(step, idx) in workflowSteps"
              :key="step.key"
              class="relative flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors"
              :class="stepCardClass(step.state)"
            >
              <span
                class="flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold"
                :class="stepDotClass(step.state)"
              >
                <UIcon v-if="step.state === 'completed'" name="i-lucide-check" class="size-3.5" />
                <UIcon v-else-if="step.state === 'skipped'" name="i-lucide-minus" class="size-3.5" />
                <UIcon v-else-if="step.state === 'rework'" name="i-lucide-rotate-ccw" class="size-3" />
                <UIcon v-else-if="step.state === 'cancelled'" name="i-lucide-ban" class="size-3" />
                <template v-else>{{ idx + 1 }}</template>
              </span>
              <div class="min-w-0">
                <div class="truncate font-semibold leading-tight">{{ step.title }}</div>
                <div class="truncate text-[11px] opacity-80 leading-tight">{{ step.subtitle }}</div>
              </div>
            </li>
          </ol>
        </div>

        <!-- Scrollable Body -->
        <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <div v-if="detailLoading" class="flex items-center justify-center gap-2 py-12 text-sm text-muted">
            <UIcon name="i-lucide-loader-circle" class="size-5 animate-spin" />
            <span>正在加载样单详情与轮次记录…</span>
          </div>

          <template v-else>
            <!-- Customer masking notice -->
            <div
              v-if="!canViewCustomer"
              class="flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200"
              role="status"
            >
              <UIcon name="i-lucide-shield-check" class="mt-0.5 size-4 shrink-0" />
              <span>客户信息已按权限脱敏；仅支持脱敏规格书。</span>
            </div>

            <!-- 表格1 · 业务申请 -->
            <section
              class="rounded-xl border p-4 transition-colors"
              :class="sectionClass('table1')"
            >
              <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <UIcon name="i-lucide-file-pen-line" class="size-4 text-amber-600 dark:text-amber-400" />
                  <h4 class="text-sm font-semibold text-highlighted">表格1 · 业务申请</h4>
                  <UBadge v-if="editableSections.table1" color="warning" variant="soft" size="xs">
                    当前可填写
                  </UBadge>
                  <UBadge v-else color="neutral" variant="subtle" size="xs">只读</UBadge>
                </div>
                <span class="text-[11px] text-muted">
                  提交后统一推送跟单员，由跟单员根据实际情况判定自产或外协
                </span>
              </div>

              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <UFormField label="交期要求日期" required>
                  <UPopover v-model:open="datePopovers.sampleRequiredDate">
                    <UButton
                      color="neutral"
                      variant="outline"
                      icon="i-lucide-calendar"
                      class="w-full justify-start font-normal"
                      :disabled="!editableSections.table1"
                    >
                      <span :class="form.sampleRequiredDate ? 'font-mono text-highlighted' : 'text-dimmed'">
                        {{ form.sampleRequiredDate || '选择交期要求日期' }}
                      </span>
                    </UButton>
                    <template #content>
                      <div class="p-2">
                        <div class="flex justify-end pb-1">
                          <UButton
                            v-if="form.sampleRequiredDate"
                            size="xs"
                            color="neutral"
                            variant="ghost"
                            @click="setSingleDate('sampleRequiredDate', null)"
                          >
                            清除
                          </UButton>
                        </div>
                        <UCalendar
                          :model-value="dateStringToCalendar(form.sampleRequiredDate)"
                          locale="zh-CN"
                          @update:model-value="(val) => setSingleDate('sampleRequiredDate', val)"
                        />
                      </div>
                    </template>
                  </UPopover>
                </UFormField>

                <UFormField label="产品型号 (CTK part NO)" required>
                  <UInput
                    v-model="form.partNo"
                    placeholder="必填"
                    class="w-full font-mono"
                    :disabled="!editableSections.table1"
                  />
                </UFormField>

                <template v-if="canViewCustomer">
                  <UFormField label="客户编号">
                    <UInput
                      v-model="form.customerCode"
                      placeholder="如 C-0001"
                      class="w-full font-mono"
                      :disabled="!editableSections.table1"
                    />
                  </UFormField>
                  <UFormField label="客户名称">
                    <UInput
                      v-model="form.customerName"
                      placeholder="客户名称"
                      class="w-full"
                      :disabled="!editableSections.table1"
                    />
                  </UFormField>
                </template>

                <UFormField label="产品应用">
                  <UInput
                    v-model="form.productApplication"
                    placeholder="例如：电源适配器 / 车灯"
                    class="w-full"
                    :disabled="!editableSections.table1"
                  />
                </UFormField>

                <UFormField label="封装">
                  <UInput
                    v-model="form.packageName"
                    placeholder="例如：SOT-23 / TO-252"
                    class="w-full"
                    :disabled="!editableSections.table1"
                  />
                </UFormField>

                <UFormField label="数量" required>
                  <UInput
                    v-model="form.quantity"
                    placeholder="例如：100"
                    class="w-full"
                    :disabled="!editableSections.table1"
                  />
                </UFormField>

                <UFormField label="单位">
                  <UInput
                    v-model="form.unit"
                    placeholder="PCS"
                    class="w-full"
                    :disabled="!editableSections.table1"
                  />
                </UFormField>

                <UFormField label="其他（芯片尺寸、脚的尺寸）" class="sm:col-span-2 lg:col-span-3">
                  <UInput
                    v-model="form.otherSpec"
                    placeholder="如：46mil、脚距/脚长要求等"
                    class="w-full"
                    :disabled="!editableSections.table1"
                  />
                </UFormField>
              </div>

              <!-- Datasheet Private Attachments -->
              <div class="mt-3 grid grid-cols-1 gap-3 border-t border-default/60 pt-3 sm:grid-cols-2">
                <div
                  v-if="canViewCustomer"
                  class="flex flex-col justify-between gap-2 rounded-lg border border-default bg-[var(--app-surface)]/80 p-3"
                >
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5 text-xs font-semibold text-highlighted">
                      <UIcon name="i-lucide-file-lock-2" class="size-3.5 text-amber-600 dark:text-amber-400" />
                      <span>规格书原件</span>
                      <UBadge color="warning" variant="soft" size="2xs">支持加密直传</UBadge>
                    </div>
                    <p class="mt-0.5 text-[11px] text-muted truncate">
                      {{ form.datasheetName || '暂未上传（可直接上传公司绿盾加密文件，无需提前解密）' }}
                    </p>
                  </div>
                  <div class="flex flex-wrap items-center gap-2">
                    <input
                      ref="datasheetInputRef"
                      type="file"
                      :accept="SAMPLE_FILE_ACCEPT"
                      class="hidden"
                      @change="(e) => handleFileUpload(e, 'datasheet')"
                    />
                    <UButton
                      v-if="editableSections.table1 || canEditOriginalDatasheet"
                      size="xs"
                      color="neutral"
                      variant="outline"
                      icon="i-lucide-upload"
                      :loading="uploadingKind === 'datasheet'"
                      @click="datasheetInputRef?.click()"
                    >
                      {{ form.datasheetName ? '重新上传' : '上传原件' }}
                    </UButton>
                    <UButton
                      v-if="!isCreate && form.datasheetName"
                      size="xs"
                      color="primary"
                      variant="soft"
                      icon="i-lucide-download"
                      :loading="downloadingKind === 'datasheet'"
                      @click="handleFileDownload('datasheet', form.datasheetName)"
                    >
                      下载原件
                    </UButton>
                  </div>
                </div>

                <div class="flex flex-col justify-between gap-2 rounded-lg border border-default bg-[var(--app-surface)]/80 p-3">
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5 text-xs font-semibold text-highlighted">
                      <UIcon name="i-lucide-file-check-2" class="size-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>脱敏规格书</span>
                      <UBadge color="success" variant="soft" size="2xs">去客户标识</UBadge>
                    </div>
                    <p class="mt-0.5 text-[11px] text-muted truncate">
                      {{ form.datasheetSanitizedName || '暂未上传（仅需去掉客户名称/Logo，非绿盾解密）' }}
                    </p>
                  </div>
                  <div class="flex flex-wrap items-center gap-2">
                    <input
                      ref="datasheetSanitizedInputRef"
                      type="file"
                      :accept="SAMPLE_FILE_ACCEPT"
                      class="hidden"
                      @change="(e) => handleFileUpload(e, 'datasheet_sanitized')"
                    />
                    <UButton
                      v-if="canEditSanitizedDatasheet"
                      size="xs"
                      color="neutral"
                      variant="outline"
                      icon="i-lucide-upload"
                      :loading="uploadingKind === 'datasheet_sanitized'"
                      @click="datasheetSanitizedInputRef?.click()"
                    >
                      {{ form.datasheetSanitizedName ? '重新上传' : '上传脱敏版' }}
                    </UButton>
                    <UButton
                      v-if="!isCreate && form.datasheetSanitizedName"
                      size="xs"
                      color="primary"
                      variant="soft"
                      icon="i-lucide-download"
                      :loading="downloadingKind === 'datasheet_sanitized'"
                      @click="handleFileDownload('datasheet_sanitized', form.datasheetSanitizedName)"
                    >
                      下载脱敏版
                    </UButton>
                  </div>
                </div>
              </div>
            </section>

            <!-- 表格2 · 外协采购 -->
            <section
              class="rounded-xl border p-4 transition-colors"
              :class="form.sampleSource === 'inhouse' ? 'border-dashed border-default bg-muted/20 opacity-85' : sectionClass('table2')"
            >
              <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <UIcon name="i-lucide-shopping-bag" class="size-4 text-amber-600 dark:text-amber-400" />
                  <h4 class="text-sm font-semibold text-highlighted">表格2 · 外协采购</h4>
                  <UBadge v-if="form.sampleSource === 'inhouse'" color="neutral" variant="soft" size="xs">
                    自产跳过
                  </UBadge>
                  <UBadge v-else-if="editableSections.table2" color="warning" variant="soft" size="xs">
                    当前可填写
                  </UBadge>
                  <UBadge v-else color="neutral" variant="subtle" size="xs">只读</UBadge>
                </div>
                <span class="text-[11px] text-muted">
                  {{ form.sampleSource === 'inhouse' ? '自产样单无需外协采购填写表格2' : '仅外协来源需要采购填写并带货回跟单员' }}
                </span>
              </div>

              <div v-if="form.sampleSource !== 'inhouse'" class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <template v-if="canViewSupplier">
                  <UFormField label="供应商代码">
                    <UInput
                      v-model="form.supplierCode"
                      placeholder="如 001"
                      class="w-full font-mono"
                      :disabled="!editableSections.table2"
                    />
                  </UFormField>
                  <UFormField label="供应商型号">
                    <UInput
                      v-model="form.supplierPartNo"
                      placeholder="供应商物料型号"
                      class="w-full font-mono"
                      :disabled="!editableSections.table2"
                    />
                  </UFormField>
                </template>
                <div
                  v-else
                  class="flex items-center gap-1.5 rounded-lg border border-default bg-muted/30 px-3 py-2 text-xs text-muted sm:col-span-2"
                >
                  <UIcon name="i-lucide-eye-off" class="size-3.5 shrink-0" />
                  <span>供应商代码与供应商型号已按权限隐藏</span>
                </div>

                <UFormField label="批次号">
                  <UInput
                    v-model="form.batchNo"
                    placeholder="来料批次号"
                    class="w-full font-mono"
                    :disabled="!editableSections.table2"
                  />
                </UFormField>

                <UFormField label="实际交期日">
                  <UPopover v-model:open="datePopovers.actualDeliveryDate">
                    <UButton
                      color="neutral"
                      variant="outline"
                      icon="i-lucide-calendar"
                      class="w-full justify-start font-normal"
                      :disabled="!editableSections.table2"
                    >
                      <span :class="form.actualDeliveryDate ? 'font-mono text-highlighted' : 'text-dimmed'">
                        {{ form.actualDeliveryDate || '选择实际交期日' }}
                      </span>
                    </UButton>
                    <template #content>
                      <div class="p-2">
                        <div class="flex justify-end pb-1">
                          <UButton
                            v-if="form.actualDeliveryDate"
                            size="xs"
                            color="neutral"
                            variant="ghost"
                            @click="setSingleDate('actualDeliveryDate', null)"
                          >
                            清除
                          </UButton>
                        </div>
                        <UCalendar
                          :model-value="dateStringToCalendar(form.actualDeliveryDate)"
                          locale="zh-CN"
                          @update:model-value="(val) => setSingleDate('actualDeliveryDate', val)"
                        />
                      </div>
                    </template>
                  </UPopover>
                </UFormField>
              </div>
            </section>

            <!-- 表格3 · 跟单控制 -->
            <section
              class="rounded-xl border p-4 transition-colors"
              :class="sectionClass('table3')"
            >
              <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <UIcon name="i-lucide-clipboard-check" class="size-4 text-amber-600 dark:text-amber-400" />
                  <h4 class="text-sm font-semibold text-highlighted">表格3 · 跟单控制</h4>
                  <UBadge v-if="editableSections.table3" color="warning" variant="soft" size="xs">
                    当前可填写
                  </UBadge>
                  <UBadge v-else color="neutral" variant="subtle" size="xs">只读</UBadge>
                </div>
                <div class="flex items-center gap-2">
                  <span class="text-[11px] text-muted">准时交付（自动计算）：</span>
                  <UBadge v-if="liveOnTimeMeta" :color="liveOnTimeMeta.color" variant="soft" size="xs">
                    {{ liveOnTimeMeta.label }}
                  </UBadge>
                  <span v-else class="text-[11px] text-dimmed">待补交期日期</span>
                </div>
              </div>

              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <UFormField label="样单来源（跟单判定）" required>
                  <div class="flex items-center gap-2">
                    <UButton
                      v-for="opt in SAMPLE_SOURCE_OPTIONS"
                      :key="opt.value"
                      size="sm"
                      class="flex-1 justify-center"
                      :color="form.sampleSource === opt.value ? (opt.value === 'inhouse' ? 'info' : 'warning') : 'neutral'"
                      :variant="form.sampleSource === opt.value ? 'solid' : 'outline'"
                      :disabled="!editableSections.table3"
                      @click="form.sampleSource = opt.value"
                    >
                      {{ opt.label }}
                    </UButton>
                  </div>
                </UFormField>

                <UFormField label="预计交期日">
                  <UPopover v-model:open="datePopovers.expectedDeliveryDate">
                    <UButton
                      color="neutral"
                      variant="outline"
                      icon="i-lucide-calendar"
                      class="w-full justify-start font-normal"
                      :disabled="!editableSections.table3"
                    >
                      <span :class="form.expectedDeliveryDate ? 'font-mono text-highlighted' : 'text-dimmed'">
                        {{ form.expectedDeliveryDate || '选择预计交期日' }}
                      </span>
                    </UButton>
                    <template #content>
                      <div class="p-2">
                        <div class="flex justify-end pb-1">
                          <UButton
                            v-if="form.expectedDeliveryDate"
                            size="xs"
                            color="neutral"
                            variant="ghost"
                            @click="setSingleDate('expectedDeliveryDate', null)"
                          >
                            清除
                          </UButton>
                        </div>
                        <UCalendar
                          :model-value="dateStringToCalendar(form.expectedDeliveryDate)"
                          locale="zh-CN"
                          @update:model-value="(val) => setSingleDate('expectedDeliveryDate', val)"
                        />
                      </div>
                    </template>
                  </UPopover>
                </UFormField>

                <UFormField label="外观检测要求">
                  <USelect
                    v-model="form.reqAppearance"
                    :items="TEST_REQ_OPTIONS"
                    value-key="value"
                    label-key="label"
                    placeholder="是否检测"
                    class="w-full"
                    :disabled="!editableSections.table3"
                  />
                </UFormField>

                <UFormField label="芯片尺寸检测要求">
                  <USelect
                    v-model="form.reqChipSize"
                    :items="TEST_REQ_OPTIONS"
                    value-key="value"
                    label-key="label"
                    placeholder="是否检测"
                    class="w-full"
                    :disabled="!editableSections.table3"
                  />
                </UFormField>

                <UFormField label="电性测试要求">
                  <USelect
                    v-model="form.reqElectrical"
                    :items="TEST_REQ_OPTIONS"
                    value-key="value"
                    label-key="label"
                    placeholder="是否检测"
                    class="w-full"
                    :disabled="!editableSections.table3"
                  />
                </UFormField>

                <UFormField label="雪崩测试要求">
                  <USelect
                    v-model="form.reqAvalanche"
                    :items="TEST_REQ_OPTIONS"
                    value-key="value"
                    label-key="label"
                    placeholder="是否检测"
                    class="w-full"
                    :disabled="!editableSections.table3"
                  />
                </UFormField>

                <UFormField label="其他检测要求" class="sm:col-span-2 lg:col-span-3">
                  <UInput
                    v-model="form.reqOther"
                    placeholder="匹配规格书的其他检测要求"
                    class="w-full"
                    :disabled="!editableSections.table3"
                  />
                </UFormField>
              </div>
              <p class="mt-2 text-[11px] text-muted">
                口径：优先取实际交期日，缺失时取预计交期日，与交期要求日期对比（≤0天准时，1–5天逾期1-5天，6–20天逾期5天以上，21–30天逾期20天以上，&gt;30天逾期30天以上）。
              </p>
            </section>

            <!-- 表格4 · 质检反馈 -->
            <section
              class="rounded-xl border p-4 transition-colors"
              :class="sectionClass('table4')"
            >
              <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <UIcon name="i-lucide-microscope" class="size-4 text-amber-600 dark:text-amber-400" />
                  <h4 class="text-sm font-semibold text-highlighted">表格4 · 质检反馈</h4>
                  <UBadge v-if="editableSections.table4" color="warning" variant="soft" size="xs">
                    当前可填写
                  </UBadge>
                  <UBadge v-else color="neutral" variant="subtle" size="xs">只读</UBadge>
                </div>
                <div v-if="autoOverallResult" class="flex items-center gap-2 text-[11px]">
                  <span class="text-muted">系统建议：</span>
                  <UBadge :color="autoOverallResult === 'Pass' ? 'success' : 'error'" variant="soft" size="2xs">
                    {{ autoOverallResult }}
                  </UBadge>
                  <UButton
                    v-if="editableSections.table4 && form.overallResult !== autoOverallResult"
                    size="2xs"
                    color="neutral"
                    variant="ghost"
                    @click="form.overallResult = autoOverallResult"
                  >
                    采用建议
                  </UButton>
                </div>
              </div>

              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <UFormField :label="`外观检测结果${form.reqAppearance === 'YES' ? '（必测）' : ''}`">
                  <USelect
                    v-model="form.resAppearance"
                    :items="TEST_RES_OPTIONS"
                    value-key="value"
                    label-key="label"
                    placeholder="选择结果"
                    class="w-full"
                    :disabled="!editableSections.table4"
                  />
                </UFormField>

                <UFormField :label="`芯片尺寸结果${form.reqChipSize === 'YES' ? '（必测）' : ''}`">
                  <UInput
                    v-model="form.resChipSize"
                    placeholder="例如：46mil"
                    class="w-full font-mono"
                    :disabled="!editableSections.table4"
                  />
                </UFormField>

                <UFormField :label="`电性测试结果${form.reqElectrical === 'YES' ? '（必测）' : ''}`">
                  <USelect
                    v-model="form.resElectrical"
                    :items="TEST_RES_OPTIONS"
                    value-key="value"
                    label-key="label"
                    placeholder="选择结果"
                    class="w-full"
                    :disabled="!editableSections.table4"
                  />
                </UFormField>

                <UFormField :label="`雪崩测试结果${form.reqAvalanche === 'YES' ? '（必测）' : ''}`">
                  <USelect
                    v-model="form.resAvalanche"
                    :items="TEST_RES_OPTIONS"
                    value-key="value"
                    label-key="label"
                    placeholder="选择结果"
                    class="w-full"
                    :disabled="!editableSections.table4"
                  />
                </UFormField>

                <UFormField label="其他测试结果" class="sm:col-span-2 lg:col-span-3">
                  <UInput
                    v-model="form.resOther"
                    placeholder="补充说明或实测值"
                    class="w-full"
                    :disabled="!editableSections.table4"
                  />
                </UFormField>

                <UFormField label="综合结果">
                  <USelect
                    v-model="form.overallResult"
                    :items="OVERALL_RESULT_OPTIONS"
                    value-key="value"
                    label-key="label"
                    placeholder="自动推导或手工覆写"
                    class="w-full"
                    :disabled="!editableSections.table4"
                  />
                </UFormField>
              </div>

              <div
                v-if="isOverridingOverallResult"
                class="mt-2 flex items-center gap-1.5 rounded-lg border border-warning/40 bg-warning/10 px-3 py-1.5 text-[11px] text-warning"
              >
                <UIcon name="i-lucide-triangle-alert" class="size-3.5 shrink-0" />
                <span>当前手工选择了 {{ form.overallResult }}（与系统推导 {{ autoOverallResult }} 不同），提交时请在下方备注填写原因。</span>
              </div>

              <!-- QC Report Private File -->
              <div class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-default bg-[var(--app-surface)]/80 p-3">
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 text-xs font-semibold text-highlighted">
                    <UIcon name="i-lucide-file-spreadsheet" class="size-3.5 text-primary" />
                    <span>质检报告</span>
                  </div>
                  <p class="mt-0.5 text-[11px] text-muted truncate">
                    {{ form.qcReportName || '暂未上传质检报告' }}
                  </p>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  <input
                    ref="qcReportInputRef"
                    type="file"
                    :accept="SAMPLE_FILE_ACCEPT"
                    class="hidden"
                    @change="(e) => handleFileUpload(e, 'qc_report')"
                  />
                  <UButton
                    v-if="canUploadQcReport"
                    size="xs"
                    color="neutral"
                    variant="outline"
                    icon="i-lucide-upload"
                    :loading="uploadingKind === 'qc_report'"
                    @click="qcReportInputRef?.click()"
                  >
                    {{ form.qcReportName ? '重新上传' : '上传报告' }}
                  </UButton>
                  <UButton
                    v-if="!isCreate && form.qcReportName"
                    size="xs"
                    color="primary"
                    variant="soft"
                    icon="i-lucide-download"
                    :loading="downloadingKind === 'qc_report'"
                    @click="handleFileDownload('qc_report', form.qcReportName)"
                  >
                    下载报告
                  </UButton>
                </div>
              </div>
            </section>

            <!-- NG Rework Panel -->
            <section
              v-if="allowedTransitions.canRework"
              class="rounded-xl border border-rose-300/70 bg-rose-50/60 p-4 dark:border-rose-800/60 dark:bg-rose-950/25"
            >
              <div class="mb-2 flex items-center gap-2">
                <UIcon name="i-lucide-rotate-ccw" class="size-4 text-rose-600 dark:text-rose-400" />
                <h4 class="text-sm font-semibold text-rose-800 dark:text-rose-200">NG 返工安排（跟单员 / 管理员）</h4>
              </div>
              <p class="mb-3 text-xs text-rose-700/90 dark:text-rose-300/90">
                发现 NG 或需重新送样时，可退回对应环节并自动递增轮次（保留历史记录）。
              </p>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <UButton
                  v-if="form.sampleSource === 'outsource'"
                  :color="reworkTarget === 'purchase' ? 'error' : 'neutral'"
                  :variant="reworkTarget === 'purchase' ? 'solid' : 'outline'"
                  icon="i-lucide-undo-2"
                  class="justify-center"
                  @click="reworkTarget = 'purchase'"
                >
                  退回外协采购重填表格2
                </UButton>
                <UButton
                  :color="reworkTarget === 'qc' ? 'error' : 'neutral'"
                  :variant="reworkTarget === 'qc' ? 'solid' : 'outline'"
                  icon="i-lucide-refresh-cw"
                  class="justify-center"
                  @click="reworkTarget = 'qc'"
                >
                  重新送检表格4
                </UButton>
              </div>
              <div class="mt-3 space-y-2">
                <UTextarea
                  v-model="reworkRemark"
                  :rows="2"
                  placeholder="必填：请填写 NG 原因与返工安排说明…"
                  class="w-full"
                />
                <div class="flex justify-end">
                  <UButton
                    color="error"
                    icon="i-lucide-rotate-ccw"
                    :loading="submittingAction === 'rework'"
                    :disabled="!reworkRemark.trim()"
                    @click="handleRework"
                  >
                    确认发起返工
                  </UButton>
                </div>
              </div>
            </section>

            <!-- Action Remark -->
            <section class="rounded-xl border border-default bg-[var(--app-surface)] p-4">
              <UFormField label="流转 / 审批备注" hint="提交覆写综合结果或取消样单时必填">
                <UTextarea
                  v-model="actionRemark"
                  :rows="2"
                  placeholder="可选：补充本次保存或流转说明…"
                  class="w-full"
                />
              </UFormField>
            </section>

            <!-- Round History Timeline (plain Tailwind HTML, NO UTimeline) -->
            <section v-if="!isCreate" class="rounded-xl border border-default bg-[var(--app-surface)] p-4">
              <div class="mb-3 flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <UIcon name="i-lucide-history" class="size-4 text-muted" />
                  <h4 class="text-sm font-semibold text-highlighted">轮次历史时间线</h4>
                  <UBadge color="neutral" variant="soft" size="xs">{{ rounds.length }} 条</UBadge>
                </div>
                <UButton
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  icon="i-lucide-refresh-cw"
                  :loading="roundsLoading"
                  @click="loadRounds(form.id)"
                >
                  刷新
                </UButton>
              </div>

              <div v-if="roundsLoading && !rounds.length" class="py-4 text-center text-xs text-muted">
                正在加载轮次记录…
              </div>
              <div v-else-if="!rounds.length" class="py-4 text-center text-xs text-muted">
                暂无流转历史记录
              </div>
              <ol v-else class="relative ml-2 border-l border-default pl-5 space-y-4">
                <li
                  v-for="item in rounds"
                  :key="item.id || `${item.roundNo}-${item.action}-${item.createdAt}`"
                  class="relative"
                >
                  <span
                    class="absolute -left-[25px] top-1 flex size-2.5 rounded-full ring-4 ring-[var(--app-surface)]"
                    :class="roundDotClass(item.action)"
                  />
                  <div class="flex flex-wrap items-center gap-2 text-xs">
                    <UBadge color="neutral" variant="outline" size="2xs">R{{ item.roundNo || 1 }}</UBadge>
                    <span class="font-semibold text-highlighted">{{ formatRoundActionLabel(item.action) }}</span>
                    <span v-if="item.fromStage || item.toStage" class="text-muted">
                      {{ getWorkflowStageMeta(item.fromStage).shortLabel }} → {{ getWorkflowStageMeta(item.toStage).shortLabel }}
                    </span>
                    <span class="ml-auto font-mono text-[11px] text-dimmed">{{ formatTimestamp(item.createdAt) }}</span>
                  </div>
                  <div class="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                    <span>操作人：<b class="font-medium text-default">{{ item.actorName || '-' }}</b></span>
                    <UBadge v-if="item.actorRole" color="neutral" variant="soft" size="2xs">
                      {{ formatActorRoleLabel(item.actorRole) }}
                    </UBadge>
                  </div>
                  <p v-if="item.remark" class="mt-1.5 rounded-md bg-muted/40 px-2.5 py-1.5 text-xs text-default whitespace-pre-wrap">
                    {{ item.remark }}
                  </p>
                </li>
              </ol>
            </section>
          </template>
        </div>

        <!-- Sticky Footer -->
        <footer class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-default bg-[var(--app-surface)] px-5 py-3">
          <div class="flex flex-wrap items-center gap-2">
            <UButton
              v-if="allowedTransitions.canCancel"
              color="error"
              variant="outline"
              icon="i-lucide-ban"
              :loading="submittingAction === 'cancel'"
              @click="handleCancel"
            >
              取消样单
            </UButton>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <UButton color="neutral" variant="ghost" @click="open = false">关闭</UButton>
            <UButton
              v-if="hasAnyEditableSection"
              color="neutral"
              variant="outline"
              icon="i-lucide-save"
              :loading="saving"
              @click="handleSave"
            >
              {{ isCreate ? '保存草稿' : '保存修改' }}
            </UButton>
            <UButton
              v-if="allowedTransitions.canSubmit"
              color="primary"
              icon="i-lucide-send"
              :loading="submittingAction === 'submit'"
              @click="handleStageTransition('submit', 'table1')"
            >
              提交给跟单员
            </UButton>
            <UButton
              v-if="allowedTransitions.canMerchAssignPurchase && form.sampleSource === 'outsource'"
              color="warning"
              variant="solid"
              icon="i-lucide-shopping-bag"
              :loading="submittingAction === 'merch_assign_purchase'"
              @click="handleStageTransition('merch_assign_purchase', 'table3')"
            >
              转外协采购（推表格2）
            </UButton>
            <UButton
              v-if="allowedTransitions.canPurchaseSubmit"
              color="primary"
              icon="i-lucide-send"
              :loading="submittingAction === 'purchase_submit'"
              @click="handleStageTransition('purchase_submit', 'table2')"
            >
              提交表格2给跟单
            </UButton>
            <UButton
              v-if="allowedTransitions.canMerchSubmit"
              color="primary"
              icon="i-lucide-send"
              :loading="submittingAction === 'merch_submit'"
              @click="handleStageTransition('merch_submit', 'table3')"
            >
              {{ form.sampleSource === 'inhouse' ? '自产 · 提交送检' : '提交表格3送检' }}
            </UButton>
            <UButton
              v-if="allowedTransitions.canQcSubmit"
              color="primary"
              icon="i-lucide-check-circle-2"
              :loading="submittingAction === 'qc_submit'"
              @click="handleStageTransition('qc_submit', 'table4')"
            >
              提交表格4结果
            </UButton>
          </div>
        </footer>
      </div>
    </template>
  </USlideover>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import {
  DEFAULT_RESTRICTED_SCOPE,
  OVERALL_RESULT_OPTIONS,
  SAMPLE_FILE_ACCEPT,
  SAMPLE_FILE_MAX_BYTES,
  SAMPLE_SOURCE_OPTIONS,
  TEST_REQ_OPTIONS,
  TEST_RES_OPTIONS,
  buildSamplePayloadForStage,
  buildTransitionRequestId,
  buildWorkflowSteps,
  canEditSection,
  computeOnTimeStatus,
  computeOverallResult,
  extractDownloadFilename,
  formatActorRoleLabel,
  formatRoundActionLabel,
  getAllowedTransitions,
  getOnTimeStatusMeta,
  getSampleSourceLabel,
  getWorkflowStageMeta,
} from '../shared/sampleProgressWorkflow.js'
import { calendarToDateString, dateStringToCalendar } from '../shared/dateRange.js'
import {
  addSampleProgress,
  downloadSampleProgressFile,
  getSampleProgress,
  getSampleProgressRounds,
  transitionSampleProgress,
  updateSampleProgress,
  uploadSampleProgressFile,
} from '@/api/tk_custom/sampleProgress.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  record: { type: Object, default: null },
  mode: { type: String, default: 'view' },
  scope: { type: Object, default: () => ({ ...DEFAULT_RESTRICTED_SCOPE }) },
})

const emit = defineEmits(['update:modelValue', 'saved', 'transitioned'])

const toast = useToast()

const open = computed({
  get: () => props.modelValue,
  set: (val) => emit('update:modelValue', val),
})

const form = reactive(createEmptyForm())
const rounds = ref([])
const detailLoading = ref(false)
const roundsLoading = ref(false)
const saving = ref(false)
const submittingAction = ref('')
const uploadingKind = ref('')
const downloadingKind = ref('')
const actionRemark = ref('')
const reworkRemark = ref('')
const reworkTarget = ref('qc')

const datasheetInputRef = ref(null)
const datasheetSanitizedInputRef = ref(null)
const qcReportInputRef = ref(null)

const datePopovers = reactive({
  sampleRequiredDate: false,
  actualDeliveryDate: false,
  expectedDeliveryDate: false,
})

function createEmptyForm() {
  return {
    id: null,
    sampleNo: '',
    sampleSource: 'outsource',
    sampleRequiredDate: null,
    customerCode: '',
    customerName: '',
    productApplication: '',
    partNo: '',
    packageName: '',
    quantity: '',
    unit: 'PCS',
    otherSpec: '',
    datasheetName: '',
    datasheetPath: '',
    datasheetSanitizedName: '',
    datasheetSanitizedPath: '',
    supplierCode: '',
    supplierPartNo: '',
    batchNo: '',
    actualDeliveryDate: null,
    expectedDeliveryDate: null,
    onTimeStatus: null,
    reqAppearance: 'NO',
    reqChipSize: 'NO',
    reqElectrical: 'NO',
    reqAvalanche: 'NO',
    reqOther: '',
    resAppearance: null,
    resChipSize: '',
    resElectrical: null,
    resAvalanche: null,
    resOther: '',
    overallResult: null,
    qcReportName: '',
    qcReportPath: '',
    workflowStage: 'sales_draft',
    roundNo: 1,
    remark: '',
  }
}

const isCreate = computed(() => props.mode === 'create' || !form.id)
const canViewCustomer = computed(() => Boolean(props.scope?.isFull || props.scope?.canViewCustomer))
const canViewSupplier = computed(() => Boolean(props.scope?.isFull || props.scope?.canViewSupplier))

const editableSections = computed(() => ({
  table1: canEditSection('table1', form, props.scope),
  table2: canEditSection('table2', form, props.scope),
  table3: canEditSection('table3', form, props.scope),
  table4: canEditSection('table4', form, props.scope),
}))

const hasAnyEditableSection = computed(() => Object.values(editableSections.value).some(Boolean))

const canEditOriginalDatasheet = computed(() => (
  canViewCustomer.value && Boolean(props.scope?.isFull || props.scope?.roles?.sales || props.scope?.roles?.merch)
))

const canEditSanitizedDatasheet = computed(() => (
  Boolean(props.scope?.isFull || props.scope?.roles?.sales || props.scope?.roles?.merch)
))

const canUploadQcReport = computed(() => (
  Boolean(editableSections.value.table4 || props.scope?.isFull || props.scope?.roles?.qc || props.scope?.roles?.merch)
))

const allowedTransitions = computed(() => getAllowedTransitions(form, props.scope))
const stageMeta = computed(() => getWorkflowStageMeta(form.workflowStage))
const workflowSteps = computed(() => buildWorkflowSteps(form))
const liveOnTimeStatus = computed(() => computeOnTimeStatus(form) || form.onTimeStatus)
const liveOnTimeMeta = computed(() => getOnTimeStatusMeta(liveOnTimeStatus.value))
const autoOverallResult = computed(() => computeOverallResult(form))
const effectiveOverallResult = computed(() => form.overallResult || autoOverallResult.value)
const isOverridingOverallResult = computed(() => (
  Boolean(autoOverallResult.value && form.overallResult && form.overallResult !== autoOverallResult.value)
))

function assignFormData(data = {}) {
  const next = createEmptyForm()
  for (const key of Object.keys(next)) {
    if (data[key] !== undefined && data[key] !== null) next[key] = data[key]
  }
  if (!next.workflowStage) next.workflowStage = 'sales_draft'
  if (!next.roundNo) next.roundNo = 1
  if (!next.unit) next.unit = 'PCS'
  Object.assign(form, next)
  reworkTarget.value = form.sampleSource === 'outsource' ? 'purchase' : 'qc'
}

function sectionClass(key) {
  if (editableSections.value[key]) {
    return 'bg-amber-50/90 border-amber-300 dark:bg-amber-500/10 dark:border-amber-500/40'
  }
  return 'border-default bg-[var(--app-surface)]'
}

function stepCardClass(state) {
  if (state === 'active') return 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-100'
  if (state === 'completed') return 'border-emerald-300 bg-emerald-50/70 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-200'
  if (state === 'rework') return 'border-rose-300 bg-rose-50/80 text-rose-900 dark:border-rose-700 dark:bg-rose-950/30 dark:text-rose-200'
  if (state === 'skipped') return 'border-dashed border-default bg-muted/30 text-muted'
  if (state === 'cancelled') return 'border-default bg-muted/20 text-dimmed line-through'
  return 'border-default bg-[var(--app-surface)] text-muted'
}

function stepDotClass(state) {
  if (state === 'active') return 'bg-amber-500 text-white'
  if (state === 'completed') return 'bg-emerald-500 text-white'
  if (state === 'rework') return 'bg-rose-500 text-white'
  if (state === 'skipped') return 'bg-muted text-muted'
  if (state === 'cancelled') return 'bg-neutral-400 text-white'
  return 'bg-muted/80 text-muted'
}

function roundDotClass(action) {
  if (action === 'rework' || action === 'cancel') return 'bg-rose-500'
  if (action === 'qc_submit') return 'bg-emerald-500'
  if (action === 'submit' || action === 'purchase_submit' || action === 'merch_submit') return 'bg-primary'
  return 'bg-neutral-400'
}

function setSingleDate(field, value) {
  form[field] = calendarToDateString(value)
  datePopovers[field] = false
}

function formatTimestamp(value) {
  if (!value) return '-'
  return String(value).replace('T', ' ').slice(0, 19)
}

async function loadRounds(id) {
  if (!id) {
    rounds.value = []
    return
  }
  roundsLoading.value = true
  try {
    const res = await getSampleProgressRounds(id)
    rounds.value = Array.isArray(res?.data) ? res.data : []
  } catch (error) {
    rounds.value = []
    toast.add({ title: error?.message || '轮次历史加载失败', color: 'error' })
  } finally {
    roundsLoading.value = false
  }
}

async function loadDetail(id) {
  if (!id) return
  detailLoading.value = true
  try {
    const [detailRes] = await Promise.all([
      getSampleProgress(id),
      loadRounds(id),
    ])
    if (detailRes?.data) assignFormData(detailRes.data)
  } catch (error) {
    toast.add({ title: error?.message || '样单详情加载失败', color: 'error' })
  } finally {
    detailLoading.value = false
  }
}

watch(
  () => [props.modelValue, props.mode, props.record?.id],
  ([isOpen, mode, recordId]) => {
    if (!isOpen) return
    actionRemark.value = ''
    reworkRemark.value = ''
    if (mode === 'create' || !recordId) {
      assignFormData(props.record || { sampleSource: 'outsource', workflowStage: 'sales_draft', roundNo: 1 })
      rounds.value = []
    } else {
      assignFormData(props.record || {})
      loadDetail(recordId)
    }
  },
  { immediate: true },
)

watch(() => form.sampleSource, (source) => {
  if (source === 'inhouse' && reworkTarget.value === 'purchase') reworkTarget.value = 'qc'
})

function collectEditablePayload() {
  const merged = {}
  for (const key of ['table1', 'table2', 'table3', 'table4']) {
    if (!editableSections.value[key]) continue
    Object.assign(merged, buildSamplePayloadForStage(key, form, props.scope))
  }
  if (!Object.keys(merged).length && canEditOriginalDatasheet.value && form.datasheetPath) {
    merged.datasheetName = form.datasheetName
    merged.datasheetPath = form.datasheetPath
  }
  if (!Object.keys(merged).length && canEditSanitizedDatasheet.value && form.datasheetSanitizedPath) {
    merged.datasheetSanitizedName = form.datasheetSanitizedName
    merged.datasheetSanitizedPath = form.datasheetSanitizedPath
  }
  return merged
}

async function handleFileUpload(event, kind) {
  const file = event?.target?.files?.[0]
  if (event?.target) event.target.value = ''
  if (!file) return
  if (file.size > SAMPLE_FILE_MAX_BYTES) {
    toast.add({ title: '文件大小不能超过 50MB', color: 'warning' })
    return
  }
  uploadingKind.value = kind
  try {
    const res = await uploadSampleProgressFile(file, kind)
    const data = res?.data || {}
    if (!data.path) throw new Error('上传成功但未返回文件路径')
    if (kind === 'datasheet') {
      form.datasheetPath = data.path
      form.datasheetName = data.name || file.name
    } else if (kind === 'datasheet_sanitized') {
      form.datasheetSanitizedPath = data.path
      form.datasheetSanitizedName = data.name || file.name
    } else if (kind === 'qc_report') {
      form.qcReportPath = data.path
      form.qcReportName = data.name || file.name
    }
    toast.add({ title: `${data.name || file.name} 上传成功`, color: 'success' })
  } catch (error) {
    toast.add({ title: error?.message || '文件上传失败', color: 'error' })
  } finally {
    uploadingKind.value = ''
  }
}

async function handleFileDownload(kind, fallbackName) {
  if (!form.id) return
  downloadingKind.value = kind
  try {
    const data = await downloadSampleProgressFile(form.id, kind)
    const blob = data instanceof Blob ? data : new Blob([data])
    if (blob.type === 'application/json') {
      const text = await blob.text()
      const parsed = JSON.parse(text || '{}')
      throw new Error(parsed.msg || '无权下载该附件')
    }
    const filename = extractDownloadFilename('', fallbackName || `${kind}_${form.id}`)
    const { saveAs } = await import('file-saver')
    saveAs(blob, filename)
  } catch (error) {
    toast.add({ title: error?.message || '附件下载失败', color: 'error' })
  } finally {
    downloadingKind.value = ''
  }
}

async function handleSave() {
  if (isCreate.value && (!String(form.partNo || '').trim() || !String(form.quantity || '').trim())) {
    toast.add({ title: '请先填写产品型号和数量', color: 'warning' })
    return
  }
  saving.value = true
  try {
    const payload = isCreate.value
      ? buildSamplePayloadForStage('table1', form, props.scope)
      : { id: form.id, ...collectEditablePayload() }
    if (isCreate.value) {
      const res = await addSampleProgress(payload)
      const newId = res?.data?.id
      if (!newId) throw new Error('创建成功但未返回记录 ID')
      form.id = newId
      if (res?.data?.sampleNo) form.sampleNo = res.data.sampleNo
      if (res?.data?.workflowStage) form.workflowStage = res.data.workflowStage
      toast.add({ title: '样单草稿已创建', color: 'success' })
      emit('saved', { id: newId, isCreate: true })
      await loadDetail(newId)
    } else {
      await updateSampleProgress(payload)
      toast.add({ title: '样单修改已保存', color: 'success' })
      emit('saved', { id: form.id, isCreate: false })
      await loadDetail(form.id)
    }
  } catch (error) {
    toast.add({ title: error?.message || '保存失败', color: 'error' })
  } finally {
    saving.value = false
  }
}

async function ensureCreatedBeforeTransition() {
  if (form.id) return form.id
  if (!String(form.partNo || '').trim() || !String(form.quantity || '').trim()) {
    toast.add({ title: '请先填写产品型号和数量', color: 'warning' })
    return null
  }
  const createPayload = buildSamplePayloadForStage('table1', form, props.scope)
  const res = await addSampleProgress(createPayload)
  const newId = res?.data?.id
  if (!newId) throw new Error('创建样单失败，无法提交流转')
  form.id = newId
  if (res?.data?.sampleNo) form.sampleNo = res.data.sampleNo
  return newId
}

async function handleStageTransition(action, stageKey) {
  if (action === 'submit' && (!String(form.partNo || '').trim() || !String(form.quantity || '').trim())) {
    toast.add({ title: '提交表格1前请填写产品型号和数量', color: 'warning' })
    return
  }
  if ((action === 'merch_submit' || action === 'merch_assign_purchase') && !form.sampleSource) {
    toast.add({ title: '请先在表格3选择样单来源（自产或外协）', color: 'warning' })
    return
  }
  if (action === 'merch_assign_purchase' && form.sampleSource !== 'outsource') {
    toast.add({ title: '仅「外协」样单可推送外协采购', color: 'warning' })
    return
  }
  if (action === 'qc_submit' && isOverridingOverallResult.value && !actionRemark.value.trim()) {
    toast.add({ title: '手工覆写综合结果时必须填写备注原因', color: 'warning' })
    return
  }
  submittingAction.value = action
  try {
    const id = action === 'submit' ? await ensureCreatedBeforeTransition() : form.id
    if (!id) return
    const fields = buildSamplePayloadForStage(stageKey, form, props.scope)
    if (action === 'qc_submit' && !fields.overallResult && autoOverallResult.value) {
      fields.overallResult = autoOverallResult.value
    }
    const res = await transitionSampleProgress(id, {
      action,
      fields,
      remark: actionRemark.value.trim() || undefined,
      requestId: buildTransitionRequestId(action, id, form.roundNo),
    })
    const result = res?.data || {}
    if (result.workflowStage) form.workflowStage = result.workflowStage
    if (result.roundNo) form.roundNo = result.roundNo
    if (result.onTimeStatus) form.onTimeStatus = result.onTimeStatus
    if (result.overallResult) form.overallResult = result.overallResult
    actionRemark.value = ''
    toast.add({ title: `${formatRoundActionLabel(action)}成功`, color: 'success' })
    emit('transitioned', { id, action, result })
    await loadDetail(id)
  } catch (error) {
    toast.add({ title: error?.message || '流程流转失败', color: 'error' })
  } finally {
    submittingAction.value = ''
  }
}

async function handleRework() {
  if (!form.id) return
  if (!reworkRemark.value.trim()) {
    toast.add({ title: '请填写 NG 返工原因与安排说明', color: 'warning' })
    return
  }
  if (reworkTarget.value === 'purchase' && form.sampleSource !== 'outsource') {
    toast.add({ title: '自产样单只能重新送检表格4', color: 'warning' })
    return
  }
  submittingAction.value = 'rework'
  try {
    const res = await transitionSampleProgress(form.id, {
      action: 'rework',
      reworkTarget: reworkTarget.value,
      remark: reworkRemark.value.trim(),
      fields: {},
      requestId: buildTransitionRequestId('rework', form.id, form.roundNo),
    })
    const result = res?.data || {}
    reworkRemark.value = ''
    toast.add({ title: '已发起 NG 返工', color: 'warning' })
    emit('transitioned', { id: form.id, action: 'rework', result })
    await loadDetail(form.id)
  } catch (error) {
    toast.add({ title: error?.message || '发起返工失败', color: 'error' })
  } finally {
    submittingAction.value = ''
  }
}

async function handleCancel() {
  if (!form.id) return
  if (!actionRemark.value.trim()) {
    toast.add({ title: '请在流转备注中填写取消原因', color: 'warning' })
    return
  }
  if (!window.confirm(`确认取消样单 ${form.sampleNo || form.id} 吗？取消后流程终止。`)) return
  submittingAction.value = 'cancel'
  try {
    const res = await transitionSampleProgress(form.id, {
      action: 'cancel',
      remark: actionRemark.value.trim(),
      fields: {},
      requestId: buildTransitionRequestId('cancel', form.id, form.roundNo),
    })
    actionRemark.value = ''
    toast.add({ title: '样单已取消', color: 'neutral' })
    emit('transitioned', { id: form.id, action: 'cancel', result: res?.data || {} })
    await loadDetail(form.id)
  } catch (error) {
    toast.add({ title: error?.message || '取消样单失败', color: 'error' })
  } finally {
    submittingAction.value = ''
  }
}
</script>
