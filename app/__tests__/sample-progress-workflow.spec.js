import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { describe, expect, it, vi } from 'vitest'
import { createSampleProgressApi } from '../packages/api/modules/sampleProgress.js'
import {
  DEFAULT_RESTRICTED_SCOPE,
  ON_TIME_STATUS_META,
  buildSamplePayloadForStage,
  buildTransitionRequestId,
  buildWorkflowSteps,
  canEditSection,
  computeOnTimeStatus,
  computeOverallResult,
  diffCalendarDays,
  extractDownloadFilename,
  filterGridColumnsByScopeAndTab,
  getAllowedTransitions,
  getAvailableTabs,
  isFieldHiddenByScope,
  parseSampleBatchPasteText,
} from '../packages/shared/sampleProgressWorkflow.js'

const fullScope = {
  isFull: true,
  canViewCustomer: true,
  canViewSupplier: true,
  roles: { sales: true, purchase: true, merch: true, qc: true },
  hiddenFields: [],
  editableStages: ['sales_draft', 'pending_purchase', 'pending_merch', 'pending_qc'],
}

const purchaseOnlyScope = {
  isFull: false,
  canViewCustomer: false,
  canViewSupplier: true,
  roles: { sales: false, purchase: true, merch: false, qc: false },
  hiddenFields: ['customerName', 'customerCode', 'datasheetName', 'datasheetPath'],
  editableStages: ['pending_purchase'],
}

const qcOnlyScope = {
  isFull: false,
  canViewCustomer: false,
  canViewSupplier: true,
  roles: { sales: false, purchase: false, merch: false, qc: true },
  hiddenFields: ['customerName', 'customerCode', 'datasheetName', 'datasheetPath'],
  editableStages: ['pending_qc'],
}

const salesOnlyScope = {
  isFull: false,
  canViewCustomer: true,
  canViewSupplier: false,
  roles: { sales: true, purchase: false, merch: false, qc: false },
  hiddenFields: ['supplierCode', 'supplierPartNo'],
  editableStages: ['sales_draft'],
}

const merchOnlyScope = {
  isFull: false,
  canViewCustomer: true,
  canViewSupplier: true,
  roles: { sales: false, purchase: false, merch: true, qc: false },
  hiddenFields: [],
  editableStages: ['pending_merch'],
}

describe('sampleProgressWorkflow pure calculations', () => {
  it('computes calendar day differences and on-time statuses across all boundaries', () => {
    expect(diffCalendarDays('2026-12-10', '2026-12-10')).toBe(0)
    expect(computeOnTimeStatus({ sampleRequiredDate: '2026-12-10' })).toBeNull()
    expect(computeOnTimeStatus({ sampleRequiredDate: '2026-12-10', expectedDeliveryDate: '2026-12-08' })).toBe('on_time')
    expect(computeOnTimeStatus({ sampleRequiredDate: '2026-12-10', expectedDeliveryDate: '2026-12-10' })).toBe('on_time')
    expect(computeOnTimeStatus({ sampleRequiredDate: '2026-12-10', actualDeliveryDate: '2026-12-11' })).toBe('overdue_1_5')
    expect(computeOnTimeStatus({ sampleRequiredDate: '2026-12-10', actualDeliveryDate: '2026-12-15' })).toBe('overdue_1_5')
    expect(computeOnTimeStatus({ sampleRequiredDate: '2026-12-10', actualDeliveryDate: '2026-12-16' })).toBe('overdue_5_20')
    expect(computeOnTimeStatus({ sampleRequiredDate: '2026-12-10', actualDeliveryDate: '2026-12-30' })).toBe('overdue_5_20')
    expect(computeOnTimeStatus({ sampleRequiredDate: '2026-12-10', actualDeliveryDate: '2026-12-31' })).toBe('overdue_20_30')
    expect(computeOnTimeStatus({ sampleRequiredDate: '2026-12-10', actualDeliveryDate: '2027-01-09' })).toBe('overdue_20_30')
    expect(computeOnTimeStatus({ sampleRequiredDate: '2026-12-10', actualDeliveryDate: '2027-01-10' })).toBe('overdue_30_plus')
    // actualDeliveryDate takes precedence over expectedDeliveryDate
    expect(computeOnTimeStatus({
      sampleRequiredDate: '2026-12-10',
      expectedDeliveryDate: '2026-12-09',
      actualDeliveryDate: '2026-12-20',
    })).toBe('overdue_5_20')
    expect(ON_TIME_STATUS_META.overdue_5_20.label).toBe('逾期6-20天')
    expect(ON_TIME_STATUS_META.overdue_20_30.label).toBe('逾期21-30天')
  })

  it('derives overallResult strictly matching backend rules including chip size', () => {
    expect(computeOverallResult({ reqAppearance: 'NO', reqElectrical: 'NO', reqAvalanche: 'NO', reqChipSize: 'NO' })).toBeNull()
    expect(computeOverallResult({
      reqAppearance: 'YES',
      reqElectrical: 'YES',
      reqAvalanche: 'NO',
      resAppearance: 'Approval',
      resElectrical: 'Approval',
      resAvalanche: 'NG',
    })).toBe('Pass')
    expect(computeOverallResult({
      reqAppearance: 'YES',
      reqChipSize: 'YES',
      resAppearance: 'Approval',
      resChipSize: '46mil',
    })).toBe('Pass')
    expect(computeOverallResult({
      reqChipSize: 'YES',
      resChipSize: 'NG',
    })).toBe('NG')
    expect(computeOverallResult({
      reqChipSize: 'YES',
      resChipSize: 'N/A',
    })).toBeNull()
    expect(computeOverallResult({
      reqChipSize: 'YES',
      resChipSize: 'NA',
    })).toBeNull()
    expect(computeOverallResult({
      reqChipSize: 'YES',
      resChipSize: '',
    })).toBeNull()
    expect(computeOverallResult({
      reqAppearance: 'YES',
      reqElectrical: 'YES',
      resAppearance: 'Approval',
      resElectrical: 'NG',
    })).toBe('NG')
    expect(computeOverallResult({
      reqAppearance: 'YES',
      reqElectrical: 'YES',
      resAppearance: 'Approval',
      resElectrical: null,
    })).toBeNull()
  })

  it('masks customer fields for purchase/qc and supplier fields for sales', () => {
    expect(isFieldHiddenByScope('customerName', DEFAULT_RESTRICTED_SCOPE)).toBe(true)
    expect(isFieldHiddenByScope('customerCode', purchaseOnlyScope)).toBe(true)
    expect(isFieldHiddenByScope('datasheetName', qcOnlyScope)).toBe(true)
    expect(isFieldHiddenByScope('datasheetSanitizedName', purchaseOnlyScope)).toBe(false)
    expect(isFieldHiddenByScope('supplierCode', salesOnlyScope)).toBe(true)
    expect(isFieldHiddenByScope('supplierPartNo', salesOnlyScope)).toBe(true)
    expect(isFieldHiddenByScope('customerName', fullScope)).toBe(false)

    expect(getAvailableTabs(purchaseOnlyScope).map((t) => t.value)).toEqual(['all', 'table2'])
    expect(getAvailableTabs(qcOnlyScope).map((t) => t.value)).toEqual(['all', 'table4'])
    expect(getAvailableTabs(fullScope).map((t) => t.value)).toEqual(['all', 'table1', 'table2', 'table3', 'table4'])

    const purchaseGrid = filterGridColumnsByScopeAndTab({
      baseColumns: [
        { key: 'customerName', header: '客户名称' },
        { key: 'partNo', header: 'CTK part NO' },
        { key: 'datasheet', header: '规格书' },
        { key: 'supplierCode', header: '供应商代码' },
      ],
      baseGroups: [{ name: '业务员填写', keys: ['customerName', 'partNo', 'datasheet'] }],
      tab: 'table2',
      scope: purchaseOnlyScope,
    })
    const purchaseKeys = purchaseGrid.columns.map((c) => c.key)
    expect(purchaseKeys).not.toContain('customerName')
    expect(purchaseKeys).not.toContain('customerCode')
    expect(purchaseKeys).not.toContain('datasheet')
    expect(purchaseKeys).not.toContain('datasheetName')
    expect(purchaseKeys).toContain('datasheetSanitizedName')
    expect(purchaseKeys).toContain('supplierCode')
    expect(purchaseKeys).toContain('supplierPartNo')
  })

  it('handles section editing, transitions, and inhouse skipping table2', () => {
    const inhouseSteps = buildWorkflowSteps({ sampleSource: 'inhouse', workflowStage: 'pending_merch' })
    expect(inhouseSteps.find((s) => s.key === 'table2')?.state).toBe('skipped')

    expect(canEditSection('table2', { id: 1, sampleSource: 'inhouse', workflowStage: 'pending_purchase' }, purchaseOnlyScope)).toBe(false)
    expect(canEditSection('table2', { id: 1, sampleSource: 'outsource', workflowStage: 'pending_purchase' }, purchaseOnlyScope)).toBe(true)
    expect(canEditSection('table3', { id: 1, sampleSource: 'inhouse', workflowStage: 'rework' }, merchOnlyScope)).toBe(true)
    expect(canEditSection('table4', { id: 1, sampleSource: 'outsource', workflowStage: 'pending_qc' }, qcOnlyScope)).toBe(true)
    expect(canEditSection('table1', { id: 1, sampleSource: 'outsource', workflowStage: 'cancelled' }, fullScope)).toBe(false)

    expect(getAllowedTransitions({ id: 2, sampleSource: 'outsource', workflowStage: 'rework' }, merchOnlyScope).canRework).toBe(true)
    expect(getAllowedTransitions({ id: 2, sampleSource: 'outsource', workflowStage: 'pending_qc' }, merchOnlyScope).canRework).toBe(false)
    expect(getAllowedTransitions({ id: 2, sampleSource: 'outsource', workflowStage: 'done' }, merchOnlyScope).canRework).toBe(false)
    expect(getAllowedTransitions({ id: 2, sampleSource: 'outsource', workflowStage: 'cancelled' }, fullScope)).toEqual({
      canSubmit: false,
      canMerchAssignPurchase: false,
      canPurchaseSubmit: false,
      canMerchSubmit: false,
      canQcSubmit: false,
      canRework: false,
      canCancel: false,
    })
  })

  it('strips hidden fields from stage payloads and parses filenames/requestIds', () => {
    const payload = buildSamplePayloadForStage('table1', {
      sampleSource: 'outsource',
      customerName: '秘密客户',
      customerCode: 'C999',
      partNo: 'CTK-123',
      quantity: '50',
      datasheetName: 'secret.pdf',
      datasheetSanitizedName: 'safe.pdf',
    }, purchaseOnlyScope)

    expect(payload).not.toHaveProperty('customerName')
    expect(payload).not.toHaveProperty('customerCode')
    expect(payload).not.toHaveProperty('datasheetName')
    expect(payload).toMatchObject({ partNo: 'CTK-123', quantity: '50', datasheetSanitizedName: 'safe.pdf' })

    expect(extractDownloadFilename("attachment; filename*=UTF-8''%E8%A7%84%E6%A0%BC%E4%B9%A6.pdf", 'fallback.pdf')).toBe('规格书.pdf')
    expect(extractDownloadFilename('attachment; filename="qc.pdf"', 'fallback.pdf')).toBe('qc.pdf')
    expect(buildTransitionRequestId('qc_submit', 12, 2)).toMatch(/^sp-12-r2-qc_submit-/)
  })

  it('wires all new sampleProgress API endpoints properly', async () => {
    const mockRequest = vi.fn(async (cfg) => ({ code: 200, cfg }))
    mockRequest.upload = vi.fn(async (url, formData) => ({ code: 200, url, kind: formData.get('kind') }))
    const api = createSampleProgressApi(mockRequest)

    await api.getSampleProgressMyScope()
    expect(mockRequest).toHaveBeenCalledWith({ url: '/tk_custom/sample_progress/my-scope', method: 'get' })

    await api.uploadSampleProgressFile(new File(['abc'], 'a.pdf', { type: 'application/pdf' }), 'datasheet_sanitized')
    expect(mockRequest.upload).toHaveBeenCalledWith('/tk_custom/sample_progress/upload', expect.any(FormData), {})

    await api.downloadSampleProgressFile(42, 'qc_report')
    expect(mockRequest).toHaveBeenCalledWith({
      url: '/tk_custom/sample_progress/42/file',
      method: 'get',
      params: { kind: 'qc_report' },
      responseType: 'blob',
    })

    await api.transitionSampleProgress(42, { action: 'rework', reworkTarget: 'qc', remark: '重测' })
    expect(mockRequest).toHaveBeenCalledWith({
      url: '/tk_custom/sample_progress/42/transition',
      method: 'post',
      data: { action: 'rework', reworkTarget: 'qc', remark: '重测' },
    })

    await api.getSampleProgressRounds(42)
    expect(mockRequest).toHaveBeenCalledWith({ url: '/tk_custom/sample_progress/42/rounds', method: 'get' })

    await api.batchAddSampleProgress({ submit: true, header: { customerName: 'ACME' }, items: [{ partNo: 'CTK-1', quantity: '10' }] })
    expect(mockRequest).toHaveBeenCalledWith({
      url: '/tk_custom/sample_progress/batch',
      method: 'post',
      data: { submit: true, header: { customerName: 'ACME' }, items: [{ partNo: 'CTK-1', quantity: '10' }] },
    })
  })

  it('parses Excel multi-row paste text with or without headers for batch creation', () => {
    const withHeader = [
      '产品型号\t封装\t数量\t单位\t交期要求\t来源',
      'CTK-1001\tSOT-23\t100\tPCS\t2026/12/30\t外协',
      'CTK-1002\tTO-252\t50\tPCS\t2026.12.31\t自产',
    ].join('\n')
    const parsedWithHeader = parseSampleBatchPasteText(withHeader)
    expect(parsedWithHeader).toHaveLength(2)
    expect(parsedWithHeader[0]).toMatchObject({
      partNo: 'CTK-1001',
      packageName: 'SOT-23',
      quantity: '100',
      unit: 'PCS',
      sampleRequiredDate: '2026-12-30',
      sampleSource: 'outsource',
    })
    expect(parsedWithHeader[1]).toMatchObject({
      partNo: 'CTK-1002',
      packageName: 'TO-252',
      quantity: '50',
      sampleRequiredDate: '2026-12-31',
      sampleSource: 'inhouse',
    })

    const withoutHeader = 'CTK-2001\tSMA\t200\tPCS\t电源\t46mil\t2026-12-28\tDS-2001.pdf'
    const parsedDefault = parseSampleBatchPasteText(withoutHeader, { unit: 'PCS' })
    expect(parsedDefault).toHaveLength(1)
    expect(parsedDefault[0]).toMatchObject({
      partNo: 'CTK-2001',
      packageName: 'SMA',
      quantity: '200',
      unit: 'PCS',
      productApplication: '电源',
      otherSpec: '46mil',
      sampleRequiredDate: '2026-12-28',
      datasheet: 'DS-2001.pdf',
    })
  })

  it('compiles drawer, batch modal, and page SFCs without legacy Element Plus, TkDate*, or UTimeline usage', () => {
    const files = [
      resolve(process.cwd(), 'app/packages/ui/TkSampleProgressDrawer.vue'),
      resolve(process.cwd(), 'app/packages/ui/TkSampleProgressBatchModal.vue'),
      resolve(process.cwd(), 'app/pages/tk_custom/sampleProgress/index.vue'),
    ]
    for (const filePath of files) {
      const source = readFileSync(filePath, 'utf8')
      const { descriptor, errors } = parse(source, { filename: filePath })
      expect(errors).toEqual([])
      const script = compileScript(descriptor, { id: filePath })
      expect(script.content.length).toBeGreaterThan(0)
      const tpl = compileTemplate({ source: descriptor.template.content, filename: filePath, id: filePath })
      expect(tpl.errors).toEqual([])

      expect(source).not.toMatch(/<el-/i)
      expect(source).not.toMatch(/<TkDate/i)
      expect(source).not.toMatch(/<UTimeline/i)
    }

    const pageSource = readFileSync(files[2], 'utf8')
    expect(pageSource).toContain('absolute inset-0')
    expect(pageSource).toContain('overflow-y-auto')
    expect(pageSource).toContain('UCalendar')
    expect(pageSource).toContain('<UTable')
    expect(pageSource).toContain('TkSampleProgressBatchModal')
    expect(pageSource).toContain('TkSampleProgressDrawer')
    expect(pageSource).not.toContain('handleAdd')
    expect(pageSource).not.toContain('新增行')

    const drawerSource = readFileSync(files[0], 'utf8')
    expect(drawerSource).toContain('bg-amber-50/90 border-amber-300 dark:bg-amber-500/10 dark:border-amber-500/40')
    expect(drawerSource).toContain('客户信息已按权限脱敏；仅支持脱敏规格书')
    expect(drawerSource).toMatch(/canEditOriginalDatasheet[\s\S]*?roles\?\.merch/)

    const gridSource = readFileSync(resolve(process.cwd(), 'app/packages/ui/TkSampleProgressGrid.vue'), 'utf8')
    expect(gridSource).not.toContain('style: { backgroundColor: color }')
    expect(gridSource).toContain('html.dark .sample-grid-band.is-tone-indigo')
    expect(gridSource).toContain('html.dark .sample-grid-state.is-saved')
  })
})
