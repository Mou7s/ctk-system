<template>
  <UModal
    v-model:open="open"
    title="新建样单"
    :ui="batchModalUi"
  >
    <template #body>
      <div class="flex min-h-0 flex-1 flex-col gap-2 overflow-x-hidden overflow-y-auto bg-muted/20 p-2.5 sm:overflow-hidden sm:p-3">
        <!-- 顶部 5 步流程进度条（让业务员清晰了解当前位置及后续流转） -->
        <div class="shrink-0 rounded-xl border border-default bg-elevated px-3 py-2 shadow-xs">
          <ol class="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
            <li
              v-for="(step, idx) in CREATE_FLOW_STEPS"
              :key="step.key"
              class="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs"
              :class="idx === 0
                ? 'border-primary/50 bg-primary/10 text-primary dark:bg-primary/15'
                : 'border-muted/60 bg-muted/25 text-muted'"
            >
              <span
                class="flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold"
                :class="idx === 0 ? 'bg-primary text-white' : 'bg-muted text-muted'"
              >
                {{ idx + 1 }}
              </span>
              <div class="min-w-0 leading-tight">
                <div class="truncate font-semibold" :class="idx === 0 ? 'text-primary' : 'text-highlighted'">{{ step.title }}</div>
                <div class="truncate text-[10px] opacity-80">{{ step.subtitle }}</div>
              </div>
            </li>
          </ol>
        </div>

        <!-- 顶部模式切换条（与外贸报价单一致） -->
        <div class="flex shrink-0 items-center justify-between gap-2 rounded-xl border border-default bg-elevated px-3 py-1.5 shadow-xs">
          <div class="flex items-center gap-1 rounded-lg border border-default/40 bg-muted/70 p-0.5">
            <UButton
              size="xs"
              color="neutral"
              :variant="inputMode === 'table' ? 'subtle' : 'ghost'"
              class="transition-all"
              :class="inputMode === 'table' ? 'bg-elevated text-highlighted shadow-xs ring-1 ring-border/50 font-semibold' : 'text-muted hover:text-default'"
              icon="i-lucide-table-2"
              @click="inputMode = 'table'"
            >
              在线表格录入
            </UButton>
            <UButton
              v-if="canImport"
              size="xs"
              color="neutral"
              :variant="inputMode === 'excel' ? 'subtle' : 'ghost'"
              class="transition-all"
              :class="inputMode === 'excel' ? 'bg-elevated text-highlighted shadow-xs ring-1 ring-border/50 font-semibold' : 'text-muted hover:text-default'"
              icon="i-lucide-file-up"
              @click="inputMode = 'excel'"
            >
              导入 Excel 模板
            </UButton>
          </div>

          <div class="hidden items-center gap-1.5 truncate text-xs text-muted sm:flex">
            <UIcon name="i-lucide-info" class="size-3.5 shrink-0 text-primary" />
            <span class="truncate">
              {{ inputMode === 'table'
                ? '直接在线填明细，也可以把 Excel 里的一片单元格整块粘进来'
                : '上传标准客户样品进度表 Excel，自动识别表头并批量导入' }}
            </span>
          </div>
        </div>

        <!-- ① 在线表格录入：6列单头 + 无边框类 Excel 电子表格 -->
        <template v-if="inputMode === 'table'">
          <!-- 单头公共信息栏：6 列紧凑网格，与外贸报价单对齐 -->
          <div class="shrink-0 rounded-lg border border-default/60 bg-elevated px-3 py-2 shadow-xs">
            <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
              <template v-if="canViewCustomer">
                <UFormField label="客户名称" class="text-xs">
                  <UInputMenu
                    v-model="header.customerName"
                    v-model:search-term="customerSearchTerm"
                    :items="customerNameItems"
                    :loading="customerOptionsLoading"
                    mode="autocomplete"
                    create-item="always"
                    open-on-focus
                    placeholder="搜索或输入客户名称"
                    class="w-full"
                    size="xs"
                    :ui="{ content: 'z-[10000] max-h-60' }"
                    :open="headerMenuOpen.customer"
                    @update:open="(v) => handleHeaderMenuOpen('customer', v)"
                    @update:model-value="handleCustomerSelect"
                    @create="handleCustomerCreate"
                    @blur="handleCustomerBlur"
                  />
                </UFormField>
                <UFormField label="客户编号" class="text-xs">
                  <UInput
                    v-model="header.customerCode"
                    size="xs"
                    placeholder="如 C-0001"
                    class="w-full font-mono"
                  />
                </UFormField>
              </template>

              <UFormField label="国家 / Country" class="text-xs">
                <UInputMenu
                  v-model="header.country"
                  v-model:search-term="countrySearchTerm"
                  :items="QUOTATION_COUNTRY_MENU_OPTIONS"
                  value-key="value"
                  label-key="label"
                  :filter-fields="['label', 'value']"
                  mode="combobox"
                  create-item="always"
                  open-on-focus
                  placeholder="搜索国家 / Search country"
                  icon="i-lucide-globe"
                  class="w-full"
                  size="xs"
                  :ui="{ content: 'z-[10000] max-h-60' }"
                  :open="headerMenuOpen.country"
                  @update:open="(v) => handleHeaderMenuOpen('country', v)"
                  @create="handleCountryCreate"
                />
              </UFormField>

              <UFormField label="客户性质" class="text-xs">
                <USelect
                  v-model="header.customerType"
                  size="xs"
                  :items="QUOTATION_CUSTOMER_STYLE_OPTIONS"
                  placeholder="选择客户性质"
                  class="w-full"
                />
              </UFormField>

              <UFormField label="默认交期要求" required class="text-xs">
                <UPopover v-model:open="headerDateOpen">
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="outline"
                    icon="i-lucide-calendar"
                    class="w-full justify-start font-normal"
                  >
                    <span :class="header.sampleRequiredDate ? 'font-mono text-highlighted' : 'text-dimmed'">
                      {{ header.sampleRequiredDate || 'YYYY-MM-DD' }}
                    </span>
                  </UButton>
                  <template #content>
                    <div class="p-2">
                      <div class="flex justify-end pb-1">
                        <UButton
                          v-if="header.sampleRequiredDate"
                          size="xs"
                          color="neutral"
                          variant="ghost"
                          @click="setHeaderRequiredDate(null)"
                        >
                          清除
                        </UButton>
                      </div>
                      <UCalendar
                        :model-value="dateStringToCalendar(header.sampleRequiredDate)"
                        locale="zh-CN"
                        @update:model-value="setHeaderRequiredDate"
                      />
                    </div>
                  </template>
                </UPopover>
              </UFormField>

              <UFormField label="业务员" class="text-xs">
                <UInput
                  v-model="header.salesperson"
                  size="xs"
                  placeholder="默认当前登录人"
                  class="w-full"
                />
              </UFormField>

              <!-- 第 2 行 -->
              <UFormField label="公共备注" class="text-xs sm:col-span-2 lg:col-span-6">
                <UInput
                  v-model="header.remark"
                  size="xs"
                  placeholder="可选：整批样单通用说明（提交后统一推送跟单员判定自产或外协）"
                  class="w-full"
                />
              </UFormField>
            </div>
          </div>

          <!-- 样品明细表格区：与外贸报价单完全一致的一体化高密度电子表格 -->
          <div
            class="flex h-[24rem] min-h-[24rem] shrink-0 flex-col overflow-hidden rounded-lg border border-muted bg-elevated shadow-xs sm:h-auto sm:min-h-[18rem] sm:flex-1"
            @keydown.capture="handleGridKeydown"
          >
            <!-- 36px 紧凑单行明细工具栏 -->
            <div class="flex shrink-0 items-center justify-between gap-2 border-b border-muted bg-muted/20 px-3 py-1.5">
              <div class="flex min-w-0 items-center gap-1.5">
                <h3 class="shrink-0 text-xs font-semibold text-highlighted">样品明细</h3>
                <span class="shrink-0 rounded bg-muted/50 px-1.5 py-0.5 text-[11px] text-muted">{{ filledRowsCount }} 项</span>
                <div
                  class="flex cursor-help items-center gap-1 truncate text-[11px] text-muted"
                  title="支持搜索金蝶物料型号自动带出封装，也支持从 Excel 复制整块单元格后按 Ctrl+V 粘贴；按 Enter 跳下一行；Ctrl+Z 撤销 / Ctrl+Y 重做"
                >
                  <UIcon name="i-lucide-info" class="size-3.5 shrink-0 text-primary" />
                  <span class="hidden truncate lg:inline">支持搜索型号自动带封装，也支持从 Excel 复制单元格后 Ctrl+V 粘贴</span>
                </div>
              </div>

              <div class="flex shrink-0 items-center gap-1">
                <UBadge
                  v-if="validationBanner"
                  color="error"
                  variant="soft"
                  size="xs"
                  icon="i-lucide-triangle-alert"
                >
                  {{ validationBanner }}
                </UBadge>
                <UButton
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  icon="i-lucide-undo-2"
                  title="撤销（Ctrl+Z）"
                  :disabled="!canUndo"
                  @click="undoEdit"
                >
                  撤销
                </UButton>
                <UButton
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  icon="i-lucide-redo-2"
                  title="重做（Ctrl+Y）"
                  :disabled="!canRedo"
                  @click="redoEdit"
                >
                  重做
                </UButton>
                <UButton
                  size="xs"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-rows-2"
                  title="在当前选中行之前插入一行"
                  @click="insertRowAtActive"
                >
                  插入行
                </UButton>
                <UButton
                  size="xs"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-trash-2"
                  title="删除当前选中行"
                  @click="removeActiveRow"
                >
                  删除行
                </UButton>
                <UButton
                  size="xs"
                  color="primary"
                  icon="i-lucide-plus"
                  @click="appendRow"
                >
                  新增行
                </UButton>
              </div>
            </div>

            <!-- 无边框高密度电子表格本体（100% 复用报价单视觉风格） -->
            <div class="min-h-[14rem] flex-1 overflow-auto">
              <table class="w-full min-w-[1260px] border-collapse text-xs">
                <thead class="sticky top-0 z-20 border-b border-muted bg-muted/90 backdrop-blur-sm">
                  <tr>
                    <th class="w-12 select-none border-r border-muted/50 px-2 py-2 text-center font-semibold text-muted">#</th>
                    <th
                      v-for="col in GRID_COLUMNS"
                      :key="col.prop"
                      :style="{ width: `${col.size}px`, minWidth: `${col.size}px` }"
                      class="select-none whitespace-nowrap border-r border-muted/50 px-2.5 py-2 text-left font-semibold text-muted last:border-r-0"
                    >
                      <span>{{ col.label }}</span>
                      <span v-if="col.required" class="ml-0.5 text-error">*</span>
                    </th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-muted/40 bg-surface">
                  <tr
                    v-for="(row, rowIndex) in rows"
                    :key="row._uid"
                    :class="[
                      'transition-colors',
                      rowErrors[row._uid]
                        ? 'bg-error/8'
                        : (activeRowIndex === rowIndex ? 'bg-primary/10 dark:bg-primary/15' : 'hover:bg-muted/30'),
                    ]"
                    @click="activeRowIndex = rowIndex"
                  >
                    <!-- 序号列 -->
                    <td
                      class="cursor-pointer select-none border-r border-muted/40 px-2 py-1 text-center font-mono text-muted transition-colors"
                      :class="{
                        'border-l-2 border-l-primary bg-primary/20 font-bold text-primary': activeRowIndex === rowIndex,
                      }"
                      title="点击选中此行"
                    >
                      {{ rowIndex + 1 }}
                    </td>

                    <!-- 各业务列 -->
                    <td
                      v-for="(col, colIndex) in GRID_COLUMNS"
                      :key="col.prop"
                      class="border-r border-muted/40 p-0.5 align-middle transition-colors last:border-r-0"
                      :class="{
                        'ring-1 ring-inset ring-error/70 bg-error/5': rowErrors[row._uid]?.[col.prop],
                      }"
                      :style="{ width: `${col.size}px`, minWidth: `${col.size}px`, maxWidth: `${col.size}px` }"
                    >
                      <!-- 产品型号：金蝶物料 + 历史型号下拉联想，选中自动回填封装（与报价单同款自由输入+失焦落值） -->
                      <template v-if="col.prop === 'partNo'">
                        <UInputMenu
                          :ref="(el) => setCellRef(el, rowIndex, colIndex)"
                          :model-value="row.partNo"
                          :items="getPartNoMenuItems(row.partNo)"
                          :loading="materialOptionsLoading"
                          value-key="value"
                          label-key="label"
                          description-key="description"
                          :filter-fields="['label', 'value', 'partNo', 'number', 'packageName', 'description']"
                          mode="autocomplete"
                          size="xs"
                          variant="none"
                          create-item="always"
                          open-on-click
                          open-on-focus
                          placeholder="搜索或输入型号"
                          class="w-full rounded font-mono text-xs font-normal transition-all hover:bg-muted/20 focus:bg-elevated focus-visible:ring-1 focus-visible:ring-primary"
                          :ui="{
                            content: 'z-[10000] w-max min-w-[var(--reka-combobox-trigger-width)] max-w-[380px] max-h-64',
                            itemLabel: 'font-mono text-xs',
                            itemDescription: 'text-[11px] text-muted truncate',
                          }"
                          :open="isCellMenuOpen(rowIndex, 'partNo')"
                          @update:open="(v) => handleCellMenuOpen(rowIndex, 'partNo', v)"
                          @update:search-term="handleMaterialSearch"
                          @blur="(e) => handlePartNoBlur(rowIndex, e)"
                          @update:model-value="(val) => handlePartNoSelect(rowIndex, val)"
                          @create="(val) => handlePartNoCreate(rowIndex, val)"
                          @focus="handlePartNoFocus(rowIndex, colIndex)"
                          @paste="(e) => handleCellPaste(e, rowIndex, colIndex)"
                          @keydown.enter.prevent="handleEnterKey(rowIndex, colIndex)"
                        />
                      </template>

                      <!-- 封装：历史与常用封装下拉，支持自由输入+失焦落值 -->
                      <template v-else-if="col.prop === 'packageName'">
                        <UInputMenu
                          :ref="(el) => setCellRef(el, rowIndex, colIndex)"
                          :model-value="row.packageName"
                          :items="packageOptions"
                          mode="autocomplete"
                          size="xs"
                          variant="none"
                          create-item="always"
                          open-on-click
                          open-on-focus
                          placeholder="封装"
                          class="w-full rounded text-xs font-normal transition-all hover:bg-muted/20 focus:bg-elevated focus-visible:ring-1 focus-visible:ring-primary"
                          :ui="{ content: 'z-[10000] max-h-60' }"
                          :open="isCellMenuOpen(rowIndex, 'packageName')"
                          @update:open="(v) => handleCellMenuOpen(rowIndex, 'packageName', v)"
                          @input="(e) => handlePackageInput(rowIndex, e)"
                          @blur="(e) => handlePackageBlur(rowIndex, e)"
                          @update:model-value="(val) => handlePackageSelect(rowIndex, val)"
                          @create="(val) => handlePackageCreate(rowIndex, val)"
                          @focus="handlePackageFocus(rowIndex, colIndex)"
                          @paste="(e) => handleCellPaste(e, rowIndex, colIndex)"
                          @keydown.enter.prevent="handleEnterKey(rowIndex, colIndex)"
                        />
                      </template>

                      <!-- 样单来源：无边框下拉 -->
                      <template v-else-if="col.prop === 'sampleSource'">
                        <USelect
                          :model-value="row.sampleSource"
                          :items="rowSourceOptions"
                          value-key="value"
                          label-key="label"
                          size="xs"
                          variant="none"
                          class="w-full rounded text-xs font-normal transition-all hover:bg-muted/20 focus:bg-elevated focus-visible:ring-1 focus-visible:ring-primary"
                          @update:model-value="(val) => updateCell(rowIndex, 'sampleSource', val)"
                          @focus="focusCell(rowIndex, colIndex)"
                        />
                      </template>

                      <!-- 单位：无边框下拉 -->
                      <template v-else-if="col.prop === 'unit'">
                        <USelect
                          :model-value="row.unit || 'PCS'"
                          :items="unitOptions"
                          value-key="value"
                          label-key="label"
                          size="xs"
                          variant="none"
                          class="w-full rounded text-xs font-normal transition-all hover:bg-muted/20 focus:bg-elevated focus-visible:ring-1 focus-visible:ring-primary"
                          @update:model-value="(val) => updateCell(rowIndex, 'unit', val)"
                          @focus="focusCell(rowIndex, colIndex)"
                        />
                      </template>

                      <!-- 交期要求：无边框日期选择 -->
                      <template v-else-if="col.prop === 'sampleRequiredDate'">
                        <UPopover
                          :open="rowDateOpenUid === row._uid"
                          @update:open="(v) => { rowDateOpenUid = v ? row._uid : null }"
                        >
                          <button
                            type="button"
                            class="flex h-6 w-full items-center justify-between gap-1 rounded px-2 text-left font-mono text-xs transition-colors hover:bg-muted/20 focus:bg-elevated focus:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                            @focus="focusCell(rowIndex, colIndex)"
                          >
                            <span
                              class="truncate"
                              :class="row.sampleRequiredDate ? 'text-highlighted' : (header.sampleRequiredDate ? 'text-muted' : 'text-dimmed')"
                            >
                              {{ row.sampleRequiredDate || header.sampleRequiredDate || '-' }}
                            </span>
                            <UIcon name="i-lucide-calendar" class="size-3 shrink-0 text-muted/60" />
                          </button>
                          <template #content>
                            <div class="p-2">
                              <div class="flex justify-end pb-1">
                                <UButton
                                  v-if="row.sampleRequiredDate"
                                  size="xs"
                                  color="neutral"
                                  variant="ghost"
                                  @click="setRowRequiredDate(rowIndex, null)"
                                >
                                  跟随单头
                                </UButton>
                              </div>
                              <UCalendar
                                :model-value="dateStringToCalendar(row.sampleRequiredDate || header.sampleRequiredDate)"
                                locale="zh-CN"
                                @update:model-value="(val) => setRowRequiredDate(rowIndex, val)"
                              />
                            </div>
                          </template>
                        </UPopover>
                      </template>

                      <!-- 规格书：无边框输入 + 直传绿盾加密原件 + 一键复用 -->
                      <template v-else-if="col.prop === 'datasheet'">
                        <div class="flex items-center gap-0.5 px-1">
                          <template v-if="row.datasheetPath">
                            <span
                              class="flex min-w-0 flex-1 items-center gap-1 truncate rounded bg-emerald-500/10 px-1.5 py-0.5 text-[11px] text-emerald-600 dark:text-emerald-300"
                              :title="`${row.datasheetName}（已直传加密原件）`"
                            >
                              <UIcon name="i-lucide-file-check-2" class="size-3 shrink-0" />
                              <span class="truncate">{{ row.datasheetName }}</span>
                            </span>
                            <button
                              type="button"
                              class="rounded p-0.5 text-muted transition-colors hover:bg-primary/15 hover:text-primary"
                              title="复用到其余未传规格书的有效行"
                              @click.stop="applyDatasheetToEmptyRows(row)"
                            >
                              <UIcon name="i-lucide-copy-plus" class="size-3" />
                            </button>
                            <button
                              type="button"
                              class="rounded p-0.5 text-muted transition-colors hover:bg-error/15 hover:text-error"
                              title="移除已上传规格书"
                              @click.stop="clearRowDatasheet(rowIndex)"
                            >
                              <UIcon name="i-lucide-x" class="size-3" />
                            </button>
                          </template>
                          <template v-else>
                            <UInput
                              :ref="(el) => setCellRef(el, rowIndex, colIndex)"
                              :model-value="row.datasheet"
                              size="xs"
                              variant="none"
                              placeholder="-"
                              class="min-w-0 flex-1 rounded text-xs transition-all hover:bg-muted/20 focus:bg-elevated focus-visible:ring-1 focus-visible:ring-primary"
                              @update:model-value="(val) => updateCell(rowIndex, 'datasheet', val)"
                              @focus="focusCell(rowIndex, colIndex)"
                              @paste="(e) => handleCellPaste(e, rowIndex, colIndex)"
                              @keydown.enter.prevent="handleEnterKey(rowIndex, colIndex)"
                            />
                            <button
                              v-if="canUploadDatasheet"
                              type="button"
                              class="shrink-0 rounded p-1 text-muted/70 transition-colors hover:bg-primary/15 hover:text-primary"
                              :disabled="uploadingRowUid === row._uid"
                              title="上传规格书（可直接上传公司绿盾加密原件，无需提前解密）"
                              @click.stop="triggerRowFileUpload(row)"
                            >
                              <UIcon
                                :name="uploadingRowUid === row._uid ? 'i-lucide-loader-circle' : 'i-lucide-upload'"
                                class="size-3.5"
                                :class="uploadingRowUid === row._uid ? 'animate-spin' : ''"
                              />
                            </button>
                          </template>
                        </div>
                      </template>

                      <!-- 其余普通文本/数值列：完全无边框单元格 -->
                      <template v-else>
                        <UInput
                          :ref="(el) => setCellRef(el, rowIndex, colIndex)"
                          :model-value="row[col.prop]"
                          size="xs"
                          variant="none"
                          :placeholder="col.placeholder || '-'"
                          :class="[
                            'w-full rounded text-xs transition-all hover:bg-muted/20 focus:bg-elevated focus-visible:ring-1 focus-visible:ring-primary',
                            col.mono ? 'font-mono' : '',
                          ]"
                          @update:model-value="(val) => updateCell(rowIndex, col.prop, val)"
                          @focus="focusCell(rowIndex, colIndex)"
                          @paste="(e) => handleCellPaste(e, rowIndex, colIndex)"
                          @keydown.enter.prevent="handleEnterKey(rowIndex, colIndex)"
                        />
                      </template>
                    </td>
                  </tr>
                </tbody>
              </table>

              <input
                ref="rowFileInputRef"
                type="file"
                :accept="SAMPLE_FILE_ACCEPT"
                class="hidden"
                @change="handleRowFileSelected"
              />
            </div>
          </div>
        </template>

        <!-- ② 导入 Excel 模板 -->
        <template v-else>
          <div class="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 rounded-xl border border-default bg-elevated p-8 shadow-xs">
            <div class="flex w-full max-w-xl flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-default bg-muted/20 px-6 py-10 text-center">
              <div class="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <UIcon name="i-lucide-file-spreadsheet" class="size-6" />
              </div>
              <div class="space-y-1">
                <h4 class="text-sm font-semibold text-highlighted">上传客户样品进度表 Excel（.xlsx / .xls）</h4>
                <p class="text-xs text-muted">
                  系统自动识别含「CTK part NO」的表头行并批量导入；也可切回「在线表格录入」直接粘贴多行。
                </p>
              </div>
              <input
                ref="excelInputRef"
                type="file"
                accept=".xlsx,.xls"
                class="hidden"
                @change="handleExcelFileChange"
              />
              <UButton
                color="primary"
                icon="i-lucide-upload"
                :loading="excelImporting"
                @click="excelInputRef?.click()"
              >
                选择 Excel 文件导入
              </UButton>
            </div>
          </div>
        </template>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 text-xs text-muted">
          <UIcon name="i-lucide-shield-check" class="size-3.5 shrink-0 text-emerald-500" />
          <span>规格书可直接上传公司绿盾加密原件（无需解密）；产品型号与数量为必填项</span>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <UButton color="neutral" variant="ghost" size="sm" :disabled="submitting" @click="requestClose">
            取消
          </UButton>
          <template v-if="inputMode === 'table'">
            <UButton
              color="neutral"
              variant="outline"
              size="sm"
              icon="i-lucide-save"
              :loading="submitting && submitMode === 'draft'"
              :disabled="submitting"
              @click="handleBatchSubmit(false)"
            >
              保存草稿
            </UButton>
            <UButton
              color="primary"
              size="sm"
              icon="i-lucide-send"
              :loading="submitting && submitMode === 'submit'"
              :disabled="submitting"
              @click="handleBatchSubmit(true)"
            >
              提交并推送跟单员
            </UButton>
          </template>
        </div>
      </div>
    </template>
  </UModal>
</template>

<script setup>
import { CalendarDate } from '@internationalized/date'
import {
  QUOTATION_COUNTRY_MENU_OPTIONS,
  QUOTATION_CUSTOMER_STYLE_OPTIONS,
} from '@ctk-system/shared'
import {
  DEFAULT_RESTRICTED_SCOPE,
  SAMPLE_FILE_ACCEPT,
  SAMPLE_FILE_MAX_BYTES,
  parseSampleBatchPasteText,
} from '@/packages/shared/sampleProgressWorkflow.js'
import {
  batchAddSampleProgress,
  getSampleProgressOptions,
  importSampleProgress,
  uploadSampleProgressFile,
} from '@/api/tk_custom/sampleProgress.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  scope: { type: Object, default: () => ({ ...DEFAULT_RESTRICTED_SCOPE }) },
  defaultSalesperson: { type: String, default: '' },
  canImport: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue', 'saved'])
const toast = useToast()

const batchModalUi = {
  content: 'flex h-[92vh] w-[96vw] supports-[height:100dvh]:h-[92dvh] max-w-[96vw] flex-col overflow-hidden',
  body: 'flex-1 min-h-0 flex flex-col p-0 sm:p-0 overflow-hidden',
  header: 'shrink-0 border-b border-muted bg-elevated px-4 py-2',
  footer: 'shrink-0 border-t border-muted bg-elevated px-4 py-2',
}

let skipCloseConfirm = false
const open = computed({
  get: () => props.modelValue,
  set: (val) => {
    if (!val && props.modelValue && !skipCloseConfirm && filledRowsCount.value > 0 && !submitting.value) {
      if (!window.confirm(`当前已填写 ${filledRowsCount.value} 行样品明细尚未保存，确认放弃并关闭吗？`)) {
        return
      }
    }
    skipCloseConfirm = false
    emit('update:modelValue', val)
  },
})

function requestClose() {
  open.value = false
}

const canViewCustomer = computed(() => Boolean(props.scope?.isFull || props.scope?.canViewCustomer))
const canUploadDatasheet = computed(() => Boolean(
  props.scope?.isFull || props.scope?.roles?.sales || props.scope?.canViewCustomer,
))

const INITIAL_ROW_COUNT = 12
const MAX_HISTORY = 40

const CREATE_FLOW_STEPS = [
  { key: 'sales', title: '1. 业务申请', subtitle: '当前 · 批量填报样品' },
  { key: 'merch', title: '2. 跟单分流', subtitle: '由跟单定自产/外协' },
  { key: 'purchase', title: '3. 外协采购', subtitle: '仅外协推采购填单' },
  { key: 'qc', title: '4. 质检反馈', subtitle: '检测结果与报告' },
  { key: 'done', title: '5. 完成归档', subtitle: '合格结案 / NG返工' },
]

const GRID_COLUMNS = [
  { prop: 'partNo', label: '产品型号 (CTK part NO)', size: 208, required: true, mono: true },
  { prop: 'packageName', label: '封装', size: 124 },
  { prop: 'quantity', label: '数量', size: 90, required: true, mono: true, placeholder: '0' },
  { prop: 'unit', label: '单位', size: 84 },
  { prop: 'productApplication', label: '产品应用', size: 144, placeholder: '-' },
  { prop: 'otherSpec', label: '其他要求（芯片/脚尺寸）', size: 176, placeholder: '-' },
  { prop: 'sampleRequiredDate', label: '交期要求', size: 128 },
  { prop: 'datasheet', label: '规格书', size: 204 },
  { prop: 'remark', label: '行备注', size: 144, placeholder: '-' },
]

const rowSourceOptions = [
  { label: '跟随单头', value: '' },
  { label: '外协', value: 'outsource' },
  { label: '自产', value: 'inhouse' },
]
const unitOptions = ['PCS', 'KPCS', 'EA', 'SET', 'REEL'].map((v) => ({ label: v, value: v }))
const COMMON_PACKAGES = [
  'SOT-23', 'SOT-23-3', 'SOT-23-5', 'SOT-23-6', 'SOT-89', 'SOT-223', 'SOD-123', 'SOD-323',
  'SMA', 'SMB', 'SMC', 'DO-41', 'DO-214AC', 'TO-92', 'TO-220', 'TO-220F', 'TO-252', 'TO-263',
  'SOP-8', 'DFN3x3', 'DFN5x6', 'QFN', 'ABS', 'MBF', 'MBS',
]

const inputMode = ref('table')
const headerDateOpen = ref(false)
const rowDateOpenUid = ref(null)
const activeRowIndex = ref(0)
const activeColIndex = ref(0)
const submitting = ref(false)
const submitMode = ref('submit')
const validationBanner = ref('')
const rowErrors = ref({})

// 客户、国家、物料、封装远程/本地联想选项
const headerMenuOpen = reactive({ customer: false, country: false })
const cellOpenMenuKey = ref('')

const customerSearchTerm = ref('')
const customerOptions = ref([])
const customerNameItems = computed(() => {
  const names = customerOptions.value.map((item) => item.label || item.value).filter(Boolean)
  if (header.customerName && !names.includes(header.customerName)) {
    return [header.customerName, ...names]
  }
  return names
})
const customerOptionsLoading = ref(false)
let customerSearchTimer = null

const countrySearchTerm = ref('')

const materialOptions = ref([])
const materialOptionsLoading = ref(false)
let materialSearchTimer = null
let lastMaterialQuery = null

const packageOptions = ref([...COMMON_PACKAGES])

function handleHeaderMenuOpen(field, isOpen) {
  headerMenuOpen[field] = isOpen
  if (isOpen && field === 'customer') {
    void fetchCustomerOptions(customerSearchTerm.value.trim())
  }
}

function isCellMenuOpen(rowIdx, prop) {
  return cellOpenMenuKey.value === `${rowIdx}-${prop}`
}

function handleCellMenuOpen(rowIdx, prop, isOpen) {
  const key = `${rowIdx}-${prop}`
  if (isOpen) cellOpenMenuKey.value = key
  else if (cellOpenMenuKey.value === key) cellOpenMenuKey.value = ''
}

const rowFileInputRef = ref(null)
const uploadingRowUid = ref(null)
let pendingUploadRow = null

const excelInputRef = ref(null)
const excelImporting = ref(false)

const cellRefs = new Map()
function setCellRef(el, rowIdx, colIdx) {
  const key = `${rowIdx}:${colIdx}`
  if (el) cellRefs.set(key, el)
  else cellRefs.delete(key)
}

let uidCounter = 1
function createEmptyRow(overrides = {}) {
  return {
    _uid: `sp-row-${uidCounter++}`,
    sampleSource: '',
    partNo: '',
    packageName: '',
    quantity: '',
    unit: 'PCS',
    productApplication: '',
    sampleRequiredDate: '',
    otherSpec: '',
    datasheet: '',
    datasheetName: '',
    datasheetPath: '',
    remark: '',
    ...overrides,
  }
}

const header = reactive({
  sampleSource: 'outsource',
  sampleRequiredDate: '',
  customerCode: '',
  customerName: '',
  salesperson: '',
  country: '',
  customerType: '',
  remark: '',
})

const rows = ref([])
const undoStack = ref([])
const redoStack = ref([])

const canUndo = computed(() => undoStack.value.length > 0)
const canRedo = computed(() => redoStack.value.length > 0)

function snapshotRows() {
  return rows.value.map((r) => ({ ...r }))
}

function pushUndoSnapshot() {
  undoStack.value.push(snapshotRows())
  if (undoStack.value.length > MAX_HISTORY) undoStack.value.shift()
  redoStack.value = []
}

function undoEdit() {
  if (!undoStack.value.length) return
  redoStack.value.push(snapshotRows())
  rows.value = undoStack.value.pop()
  validationBanner.value = ''
  rowErrors.value = {}
}

function redoEdit() {
  if (!redoStack.value.length) return
  undoStack.value.push(snapshotRows())
  rows.value = redoStack.value.pop()
  validationBanner.value = ''
  rowErrors.value = {}
}

async function fetchCustomerOptions(keyword = '') {
  if (!canViewCustomer.value) return
  customerOptionsLoading.value = true
  try {
    const res = await getSampleProgressOptions({ type: 'customer', keyword: String(keyword || '').trim(), limit: 50 })
    if (res?.code === 200 && Array.isArray(res.data)) {
      customerOptions.value = res.data
    }
  } catch {
    // 忽略联想加载异常，保持自由输入可用
  } finally {
    customerOptionsLoading.value = false
  }
}

async function fetchMaterialOptions(keyword = '') {
  const kw = String(keyword || '').trim()
  if (kw === lastMaterialQuery && materialOptions.value.length) return
  lastMaterialQuery = kw
  materialOptionsLoading.value = true
  try {
    const res = await getSampleProgressOptions({ type: 'material', keyword: kw, limit: 50 })
    if (res?.code === 200 && Array.isArray(res.data)) {
      materialOptions.value = res.data
    }
  } catch {
    // 忽略联想加载异常，保持自由输入可用
  } finally {
    materialOptionsLoading.value = false
  }
}

async function fetchPackageOptions() {
  try {
    const res = await getSampleProgressOptions({ type: 'package', limit: 80 })
    if (res?.code === 200 && Array.isArray(res.data)) {
      packageOptions.value = [...new Set([...res.data, ...COMMON_PACKAGES])]
    }
  } catch {
    packageOptions.value = [...COMMON_PACKAGES]
  }
}

watch(customerSearchTerm, (kw) => {
  if (!open.value) return
  clearTimeout(customerSearchTimer)
  customerSearchTimer = setTimeout(() => {
    fetchCustomerOptions(kw)
  }, 220)
})

function handleCustomerSelect(val) {
  const name = typeof val === 'string' ? val : String(val?.value || val?.label || '')
  header.customerName = name
  headerMenuOpen.customer = false
  const matched = customerOptions.value.find((item) => item.value === name || item.label === name)
  if (matched) {
    if (!header.customerCode && matched.customerCode) header.customerCode = matched.customerCode
    if (!header.country && matched.country) header.country = matched.country
    if (!header.customerType && matched.customerType) header.customerType = matched.customerType
  }
}

function handleCustomerCreate(val) {
  header.customerName = String(val || '').trim()
  headerMenuOpen.customer = false
}

function handleCustomerBlur(e) {
  const raw = e?.target?.value
  if (typeof raw === 'string') {
    const clean = raw.trim()
    if (clean !== header.customerName) {
      header.customerName = clean
    }
  }
}

function handleCountryCreate(val) {
  header.country = String(val || '').trim()
  headerMenuOpen.country = false
}

function handleMaterialSearch(kw) {
  clearTimeout(materialSearchTimer)
  materialSearchTimer = setTimeout(() => {
    fetchMaterialOptions(kw)
  }, 220)
}

function handlePartNoFocus(rowIdx, colIdx) {
  focusCell(rowIdx, colIdx)
  cellOpenMenuKey.value = `${rowIdx}-partNo`
  if (!materialOptions.value.length) {
    fetchMaterialOptions(rows.value[rowIdx]?.partNo || '')
  }
}

function getPartNoMenuItems(currentPartNo) {
  const val = String(currentPartNo || '').trim()
  if (!val) return materialOptions.value
  const exists = materialOptions.value.some((item) => item.value === val || item.partNo === val)
  if (exists) return materialOptions.value
  return [{ value: val, label: val, description: '自定义型号', partNo: val, packageName: '', number: '' }, ...materialOptions.value]
}

function handlePartNoSelect(rowIdx, val) {
  const row = rows.value[rowIdx]
  if (!row) return
  const partNo = typeof val === 'string' ? val : String(val?.partNo || val?.value || val?.label || '')
  pushUndoSnapshot()
  row.partNo = partNo
  cellOpenMenuKey.value = ''
  clearRowError(row._uid, 'partNo')
  const matched = materialOptions.value.find((item) => item.value === partNo || item.partNo === partNo)
  if (matched?.packageName && !row.packageName) {
    row.packageName = matched.packageName
  }
}

function handlePartNoCreate(rowIdx, val) {
  const clean = String(val || '').trim()
  updateCell(rowIdx, 'partNo', clean)
  cellOpenMenuKey.value = ''
}

function handlePartNoBlur(rowIdx, e) {
  const raw = e?.target?.value
  if (typeof raw === 'string') {
    const clean = raw.trim()
    const row = rows.value[rowIdx]
    if (row && clean !== String(row.partNo || '')) {
      updateCell(rowIdx, 'partNo', clean)
    }
  }
}

function handlePackageFocus(rowIdx, colIdx) {
  focusCell(rowIdx, colIdx)
  cellOpenMenuKey.value = `${rowIdx}-packageName`
}

function handlePackageInput(rowIdx, e) {
  const raw = e?.target?.value
  if (typeof raw === 'string') {
    const row = rows.value[rowIdx]
    if (row && raw !== String(row.packageName || '')) {
      row.packageName = raw
      clearRowError(row._uid, 'packageName')
    }
  }
}

function handlePackageBlur(rowIdx, e) {
  const raw = e?.target?.value
  if (typeof raw === 'string') {
    const clean = raw.trim()
    const row = rows.value[rowIdx]
    if (row && clean !== String(row.packageName || '')) {
      updateCell(rowIdx, 'packageName', clean)
    }
  }
}

function handlePackageSelect(rowIdx, val) {
  updateCell(rowIdx, 'packageName', String(val || '').trim())
  cellOpenMenuKey.value = ''
}

function handlePackageCreate(rowIdx, val) {
  updateCell(rowIdx, 'packageName', String(val || '').trim())
  cellOpenMenuKey.value = ''
}

function resetState() {
  inputMode.value = 'table'
  validationBanner.value = ''
  rowErrors.value = {}
  activeRowIndex.value = 0
  activeColIndex.value = 0
  undoStack.value = []
  redoStack.value = []
  customerSearchTerm.value = ''
  countrySearchTerm.value = ''
  cellOpenMenuKey.value = ''
  headerMenuOpen.customer = false
  headerMenuOpen.country = false
  lastMaterialQuery = null
  header.sampleSource = 'outsource'
  header.sampleRequiredDate = ''
  header.customerCode = ''
  header.customerName = ''
  header.salesperson = props.defaultSalesperson || ''
  header.country = ''
  header.customerType = ''
  header.remark = ''
  rows.value = Array.from({ length: INITIAL_ROW_COUNT }, () => createEmptyRow())
}

watch(open, (val) => {
  if (val) {
    resetState()
    fetchCustomerOptions('')
    fetchMaterialOptions('')
    fetchPackageOptions()
  }
})

onBeforeUnmount(() => {
  clearTimeout(customerSearchTimer)
  clearTimeout(materialSearchTimer)
})

function isRowTouched(row) {
  return Boolean(
    String(row.partNo || '').trim()
    || String(row.packageName || '').trim()
    || String(row.quantity || '').trim()
    || String(row.productApplication || '').trim()
    || String(row.otherSpec || '').trim()
    || String(row.datasheet || '').trim()
    || String(row.datasheetPath || '').trim()
    || String(row.remark || '').trim(),
  )
}

const filledRowsCount = computed(() => rows.value.filter(isRowTouched).length)

function dateStringToCalendar(value) {
  if (!value) return undefined
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value).trim())
  if (!m) return undefined
  try {
    return new CalendarDate(Number(m[1]), Number(m[2]), Number(m[3]))
  } catch {
    return undefined
  }
}

function calendarToYmd(val) {
  if (!val) return ''
  const y = String(val.year).padStart(4, '0')
  const m = String(val.month).padStart(2, '0')
  const d = String(val.day).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function setHeaderRequiredDate(val) {
  header.sampleRequiredDate = calendarToYmd(val)
  headerDateOpen.value = false
  validationBanner.value = ''
}

function setRowRequiredDate(rowIdx, val) {
  const row = rows.value[rowIdx]
  if (!row) return
  pushUndoSnapshot()
  row.sampleRequiredDate = calendarToYmd(val)
  rowDateOpenUid.value = null
  clearRowError(row._uid, 'sampleRequiredDate')
}

function focusCell(rowIdx, colIdx) {
  activeRowIndex.value = rowIdx
  activeColIndex.value = colIdx
}

function clearRowError(uid, field) {
  if (!rowErrors.value[uid]) return
  const next = { ...rowErrors.value[uid] }
  delete next[field]
  if (!Object.keys(next).length) {
    const map = { ...rowErrors.value }
    delete map[uid]
    rowErrors.value = map
  } else {
    rowErrors.value = { ...rowErrors.value, [uid]: next }
  }
  validationBanner.value = ''
}

function updateCell(rowIdx, prop, val) {
  const row = rows.value[rowIdx]
  if (!row || row[prop] === val) return
  pushUndoSnapshot()
  row[prop] = val ?? ''
  clearRowError(row._uid, prop)
}

function appendRow() {
  pushUndoSnapshot()
  rows.value.push(createEmptyRow())
  activeRowIndex.value = rows.value.length - 1
}

function insertRowAtActive() {
  pushUndoSnapshot()
  const idx = Math.max(0, Math.min(activeRowIndex.value, rows.value.length))
  rows.value.splice(idx, 0, createEmptyRow())
  activeRowIndex.value = idx
}

function removeActiveRow() {
  if (rows.value.length <= 1) {
    pushUndoSnapshot()
    rows.value[0] = createEmptyRow()
    return
  }
  pushUndoSnapshot()
  const idx = Math.max(0, Math.min(activeRowIndex.value, rows.value.length - 1))
  const removed = rows.value[idx]
  rows.value.splice(idx, 1)
  if (removed && rowErrors.value[removed._uid]) {
    const map = { ...rowErrors.value }
    delete map[removed._uid]
    rowErrors.value = map
  }
  activeRowIndex.value = Math.min(idx, rows.value.length - 1)
}

function focusInputAt(rowIdx, colIdx) {
  nextTick(() => {
    const comp = cellRefs.get(`${rowIdx}:${colIdx}`)
    const input = comp?.inputRef || comp?.$el?.querySelector?.('input')
    if (input && typeof input.focus === 'function') {
      input.focus()
      input.select?.()
    }
  })
}

function handleEnterKey(rowIdx, colIdx) {
  if (rowIdx >= rows.value.length - 1) {
    appendRow()
  }
  focusInputAt(rowIdx + 1, colIdx)
}

function handleGridKeydown(event) {
  const isMod = event.ctrlKey || event.metaKey
  if (!isMod) return
  const key = String(event.key || '').toLowerCase()
  if (key === 'z' && !event.shiftKey) {
    if (canUndo.value) {
      event.preventDefault()
      undoEdit()
    }
  } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
    if (canRedo.value) {
      event.preventDefault()
      redoEdit()
    }
  }
}

function handleCellPaste(event, startRowIdx, startColIdx) {
  const clip = event?.clipboardData?.getData('text/plain') || ''
  if (!clip.includes('\t') && !clip.includes('\n')) return

  event.preventDefault()
  pushUndoSnapshot()

  if (startColIdx === 0) {
    const parsed = parseSampleBatchPasteText(clip, {
      sampleSource: '',
      unit: 'PCS',
      sampleRequiredDate: '',
    })
    if (parsed.length) {
      while (rows.value.length < startRowIdx + parsed.length) {
        rows.value.push(createEmptyRow())
      }
      parsed.forEach((item, offset) => {
        const target = rows.value[startRowIdx + offset]
        Object.assign(target, {
          ...target,
          partNo: item.partNo || target.partNo,
          packageName: item.packageName || target.packageName,
          quantity: item.quantity || target.quantity,
          unit: item.unit || target.unit,
          productApplication: item.productApplication || target.productApplication,
          otherSpec: item.otherSpec || target.otherSpec,
          sampleRequiredDate: item.sampleRequiredDate || target.sampleRequiredDate,
          sampleSource: item.sampleSource || target.sampleSource,
          datasheet: item.datasheet || target.datasheet,
          remark: item.remark || target.remark,
        })
      })
      toast.add({ title: `已粘贴 ${parsed.length} 行数据`, color: 'success' })
      return
    }
  }

  const matrix = clip
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line, idx, arr) => !(idx === arr.length - 1 && line === ''))
    .map((line) => line.split('\t').map((cell) => cell.trim()))

  if (!matrix.length) return
  while (rows.value.length < startRowIdx + matrix.length) {
    rows.value.push(createEmptyRow())
  }
  matrix.forEach((cells, rOffset) => {
    const target = rows.value[startRowIdx + rOffset]
    cells.forEach((val, cOffset) => {
      const col = GRID_COLUMNS[startColIdx + cOffset]
      if (!col || !val) return
      if (col.prop === 'sampleSource') {
        const lower = val.toLowerCase()
        if (lower === 'inhouse' || val.includes('自产')) target.sampleSource = 'inhouse'
        else if (lower === 'outsource' || val.includes('外协')) target.sampleSource = 'outsource'
      } else {
        target[col.prop] = val
      }
    })
  })
  toast.add({ title: `已粘贴 ${matrix.length} 行数据`, color: 'success' })
}

function triggerRowFileUpload(row) {
  pendingUploadRow = row
  rowFileInputRef.value?.click()
}

async function handleRowFileSelected(event) {
  const input = event.target
  const file = input?.files?.[0]
  if (input) input.value = ''
  const targetRow = pendingUploadRow
  pendingUploadRow = null
  if (!file || !targetRow) return

  if (file.size > SAMPLE_FILE_MAX_BYTES) {
    toast.add({ title: '规格书文件大小不能超过 50MB', color: 'error' })
    return
  }
  uploadingRowUid.value = targetRow._uid
  try {
    const res = await uploadSampleProgressFile(file, 'datasheet')
    if (res?.code !== 200 || !res?.data?.path) {
      toast.add({ title: res?.msg || '规格书上传失败', color: 'error' })
      return
    }
    pushUndoSnapshot()
    targetRow.datasheetPath = res.data.path
    targetRow.datasheetName = res.data.name || file.name
    if (!targetRow.datasheet) targetRow.datasheet = targetRow.datasheetName
    toast.add({ title: `已上传规格书：${targetRow.datasheetName}`, color: 'success' })
  } catch (error) {
    toast.add({ title: error?.message || '规格书上传失败', color: 'error' })
  } finally {
    uploadingRowUid.value = null
  }
}

function applyDatasheetToEmptyRows(sourceRow) {
  if (!sourceRow?.datasheetPath) return
  let applied = 0
  pushUndoSnapshot()
  for (const row of rows.value) {
    if (row._uid === sourceRow._uid) continue
    if (!row.datasheetPath && isRowTouched(row)) {
      row.datasheetPath = sourceRow.datasheetPath
      row.datasheetName = sourceRow.datasheetName
      if (!row.datasheet) row.datasheet = sourceRow.datasheetName
      applied += 1
    }
  }
  if (!applied) {
    undoStack.value.pop()
    toast.add({ title: '没有其他已填写但未传规格书的行可复用', color: 'neutral' })
    return
  }
  toast.add({ title: `已将该规格书复用到其余 ${applied} 行`, color: 'success' })
}

function clearRowDatasheet(rowIdx) {
  const row = rows.value[rowIdx]
  if (!row) return
  pushUndoSnapshot()
  row.datasheetPath = ''
  row.datasheetName = ''
}

function validateBeforeSubmit(submit) {
  const activeRows = rows.value.filter(isRowTouched)
  if (!activeRows.length) {
    validationBanner.value = '请至少填写 1 行样品明细'
    toast.add({ title: '请至少填写 1 行样品明细（产品型号与数量）', color: 'warning' })
    return null
  }

  const nextErrors = {}
  let firstErrorMsg = ''
  activeRows.forEach((row) => {
    const rowNum = rows.value.indexOf(row) + 1
    const err = {}
    if (!String(row.partNo || '').trim()) {
      err.partNo = true
      if (!firstErrorMsg) firstErrorMsg = `第 ${rowNum} 行「产品型号」不能为空`
    }
    if (!String(row.quantity || '').trim()) {
      err.quantity = true
      if (!firstErrorMsg) firstErrorMsg = `第 ${rowNum} 行「数量」不能为空`
    }
    const effectiveDate = String(row.sampleRequiredDate || header.sampleRequiredDate || '').trim()
    if (submit && !effectiveDate) {
      err.sampleRequiredDate = true
      if (!firstErrorMsg) firstErrorMsg = `第 ${rowNum} 行缺少交期要求`
    }
    if (Object.keys(err).length) nextErrors[row._uid] = err
  })

  rowErrors.value = nextErrors
  validationBanner.value = firstErrorMsg
  if (firstErrorMsg) {
    toast.add({ title: firstErrorMsg, color: 'warning' })
    return null
  }
  return activeRows
}

async function handleBatchSubmit(submit) {
  const activeRows = validateBeforeSubmit(submit)
  if (!activeRows) return

  submitting.value = true
  submitMode.value = submit ? 'submit' : 'draft'
  try {
    const payload = {
      submit,
      header: {
        sampleRequiredDate: header.sampleRequiredDate || null,
        customerCode: canViewCustomer.value ? (header.customerCode || null) : undefined,
        customerName: canViewCustomer.value ? (header.customerName || null) : undefined,
        salesperson: header.salesperson || null,
        country: header.country || null,
        customerType: header.customerType || null,
        remark: header.remark || null,
      },
      items: activeRows.map((row) => ({
        partNo: String(row.partNo || '').trim(),
        packageName: String(row.packageName || '').trim() || null,
        quantity: String(row.quantity || '').trim(),
        unit: String(row.unit || '').trim() || 'PCS',
        productApplication: String(row.productApplication || '').trim() || null,
        sampleRequiredDate: row.sampleRequiredDate || header.sampleRequiredDate || null,
        otherSpec: String(row.otherSpec || '').trim() || null,
        datasheet: String(row.datasheet || '').trim() || null,
        datasheetName: row.datasheetName || null,
        datasheetPath: row.datasheetPath || null,
        remark: String(row.remark || '').trim() || null,
      })),
    }

    const res = await batchAddSampleProgress(payload)
    if (res?.code !== 200) {
      toast.add({ title: res?.msg || '批量保存失败', color: 'error' })
      return
    }
    const count = res?.data?.count || activeRows.length
    toast.add({
      title: res?.msg || (submit ? `已提交 ${count} 条样单` : `已保存 ${count} 条样单草稿`),
      color: 'success',
    })
    skipCloseConfirm = true
    open.value = false
    emit('saved', res?.data)
  } catch (error) {
    toast.add({ title: error?.message || '批量保存失败', color: 'error' })
  } finally {
    submitting.value = false
  }
}

async function handleExcelFileChange(event) {
  const input = event.target
  const file = input?.files?.[0]
  if (input) input.value = ''
  if (!file) return

  excelImporting.value = true
  try {
    const res = await importSampleProgress(file)
    if (res?.code !== 200) {
      toast.add({ title: res?.msg || 'Excel 导入失败', color: 'error' })
      return
    }
    toast.add({ title: res?.msg || 'Excel 导入成功', color: 'success' })
    skipCloseConfirm = true
    open.value = false
    emit('saved', res?.data)
  } catch (error) {
    toast.add({ title: error?.message || 'Excel 导入失败', color: 'error' })
  } finally {
    excelImporting.value = false
  }
}
</script>
