import { describe, expect, it } from 'vitest'
import {
  canUploadFileKind,
  computeOnTimeStatus,
  computeOverallResult,
  maskSampleRow,
  maskSnapshot,
  qcNotifyRoleTargets,
  resolveSampleProgressScope,
  resolveTransitionTarget,
} from '../../server/utils/sample-progress-policy.ts'
import {
  buildSampleBatchNotifyMessage,
  buildSampleNotifyMessage,
  collectNotifyTokens,
} from '../../server/utils/sample-progress-notify.ts'
import { visibleExportColumns } from '../../server/utils/sample-progress-export.ts'

const makeSession = (permissions, extra = {}) => ({
  version: 1,
  tokenId: 't1',
  userId: extra.userId ?? 10,
  deptId: null,
  userName: extra.userName ?? 'user',
  roles: extra.roles ?? [],
  permissions,
  user: { userId: extra.userId ?? 10, deptId: null, userName: 'user', nickName: '测试用户', roles: [] },
  loginTime: 0,
  expireTime: 9999999999999,
})

describe('sample-progress-policy', () => {
  describe('on-time status boundaries', () => {
    it.each([
      ['2026-12-10', '2026-12-10', 'on_time'], // 0 days
      ['2026-12-08', '2026-12-10', 'on_time'], // early (-2)
      ['2026-12-11', '2026-12-10', 'overdue_1_5'], // 1 day
      ['2026-12-15', '2026-12-10', 'overdue_1_5'], // 5 days
      ['2026-12-16', '2026-12-10', 'overdue_5_20'], // 6 days
      ['2026-12-30', '2026-12-10', 'overdue_5_20'], // 20 days
      ['2026-12-31', '2026-12-10', 'overdue_20_30'], // 21 days
      ['2027-01-09', '2026-12-10', 'overdue_20_30'], // 30 days
      ['2027-01-10', '2026-12-10', 'overdue_30_plus'], // 31 days
    ])('delivery=%s required=%s -> %s', (delivery, required, expected) => {
      expect(computeOnTimeStatus({ actualDeliveryDate: delivery, sampleRequiredDate: required })).toBe(expected)
    })

    it('prefers actualDeliveryDate over expectedDeliveryDate and returns null when missing', () => {
      expect(computeOnTimeStatus({
        actualDeliveryDate: '2026-12-10',
        expectedDeliveryDate: '2026-12-25',
        sampleRequiredDate: '2026-12-10',
      })).toBe('on_time')
      expect(computeOnTimeStatus({
        actualDeliveryDate: null,
        expectedDeliveryDate: '2026-12-15',
        sampleRequiredDate: '2026-12-10',
      })).toBe('overdue_1_5')
      expect(computeOnTimeStatus({ sampleRequiredDate: '2026-12-10' })).toBeNull()
      expect(computeOnTimeStatus({ actualDeliveryDate: '2026-12-10' })).toBeNull()
    })
  })

  describe('overall QC result calculation', () => {
    it('returns NG if any required check is NG', () => {
      expect(computeOverallResult({
        reqAppearance: 'YES',
        reqElectrical: 'YES',
        resAppearance: 'Approval',
        resElectrical: 'NG',
      })).toBe('NG')
      expect(computeOverallResult({
        reqChipSize: 'YES',
        resChipSize: 'ng',
      })).toBe('NG')
    })

    it('returns Pass only when all required checks are approved and at least one is required', () => {
      expect(computeOverallResult({
        reqAppearance: 'YES',
        reqChipSize: 'YES',
        reqElectrical: 'NO',
        reqAvalanche: 'NO',
        resAppearance: 'Approval',
        resChipSize: '45*45mil',
        resElectrical: 'NG', // not required
      })).toBe('Pass')

      expect(computeOverallResult({
        reqAppearance: 'YES',
        reqElectrical: 'YES',
        resAppearance: 'Approval',
        resElectrical: 'NA',
      })).toBeNull()

      expect(computeOverallResult({})).toBeNull()
    })
  })

  describe('legacy compatibility and role masking', () => {
    it('grants isFull to admin role, *:*:*, or legacy :edit without granular roles', () => {
      expect(resolveSampleProgressScope(makeSession([], { roles: ['admin'] })).isFull).toBe(true)
      expect(resolveSampleProgressScope(makeSession(['*:*:*'])).isFull).toBe(true)
      expect(resolveSampleProgressScope(makeSession(['tk_custom:sampleProgress:edit'])).isFull).toBe(true)
      // Once granular role is assigned, :edit no longer bypasses masking
      const restricted = resolveSampleProgressScope(makeSession([
        'tk_custom:sampleProgress:edit',
        'tk_custom:sampleProgress:purchase',
      ]))
      expect(restricted.isFull).toBe(false)
      expect(restricted.canViewCustomer).toBe(false)
      expect(restricted.canViewSupplier).toBe(true)
    })

    it('masks customer fields for purchase/qc and supplier fields for sales', () => {
      const sampleRow = {
        customerName: 'Secret Corp',
        customerCode: 'C001',
        datasheet: 'raw.pdf',
        datasheetName: 'raw.pdf',
        datasheetPath: 'private/sample-progress/raw.pdf',
        datasheetSanitizedName: 'clean.pdf',
        datasheetSanitizedPath: 'private/sample-progress/clean.pdf',
        supplierCode: 'S001',
        supplierPartNo: 'SP-1',
        partNo: 'SR5100',
      }

      const qcScope = resolveSampleProgressScope(makeSession(['tk_custom:sampleProgress:qc']))
      expect(maskSampleRow(sampleRow, qcScope)).toEqual({
        datasheetSanitizedName: 'clean.pdf',
        datasheetSanitizedPath: 'private/sample-progress/clean.pdf',
        supplierCode: 'S001',
        supplierPartNo: 'SP-1',
        partNo: 'SR5100',
      })
      expect(maskSnapshot({ customer_name: 'Secret', customer_code: 'C001', partNo: 'SR5100' }, qcScope)).toEqual({
        partNo: 'SR5100',
      })
      expect(canUploadFileKind(qcScope, 'datasheet')).toBe(false)
      expect(canUploadFileKind(qcScope, 'qc_report')).toBe(true)
      expect(visibleExportColumns(qcScope).map(([, key]) => key)).not.toContain('customerName')
      expect(visibleExportColumns(qcScope).map(([, key]) => key)).not.toContain('datasheetName')

      const salesScope = resolveSampleProgressScope(makeSession(['tk_custom:sampleProgress:sales']))
      expect(maskSampleRow(sampleRow, salesScope)).not.toHaveProperty('supplierCode')
      expect(maskSampleRow(sampleRow, salesScope)).not.toHaveProperty('supplierPartNo')
      expect(maskSampleRow(sampleRow, salesScope).customerName).toBe('Secret Corp')
      expect(visibleExportColumns(salesScope).map(([, key]) => key)).not.toContain('supplierCode')
      expect(visibleExportColumns(salesScope).map(([, key]) => key)).not.toContain('supplierPartNo')

      // viewCustomer explicitly restores customer visibility
      const qcWithCust = resolveSampleProgressScope(makeSession([
        'tk_custom:sampleProgress:qc',
        'tk_custom:sampleProgress:viewCustomer',
      ]))
      expect(qcWithCust.canViewCustomer).toBe(true)
    })
  })

  describe('workflow transitions', () => {
    it('routes sales submit uniformly to pending_merch and lets merch assign outsource to purchase or submit to qc', () => {
      const salesScope = resolveSampleProgressScope(makeSession(['tk_custom:sampleProgress:sales']))
      const merchScope = resolveSampleProgressScope(makeSession(['tk_custom:sampleProgress:merch']))

      // 业务提交不要求选来源，统一先推送跟单员
      expect(resolveTransitionTarget({
        action: 'submit',
        fromStage: 'sales_draft',
        sampleSource: null,
        currentRoundNo: 1,
        scope: salesScope,
      })).toEqual({ ok: true, toStage: 'pending_merch', roundNo: 1, actorRole: 'sales' })

      // 跟单判定外协后可转外协采购
      expect(resolveTransitionTarget({
        action: 'merch_assign_purchase',
        fromStage: 'pending_merch',
        sampleSource: 'outsource',
        currentRoundNo: 1,
        scope: merchScope,
      })).toEqual({ ok: true, toStage: 'pending_purchase', roundNo: 1, actorRole: 'merch' })

      // 跟单未选外协不可转外协采购
      expect(resolveTransitionTarget({
        action: 'merch_assign_purchase',
        fromStage: 'pending_merch',
        sampleSource: 'inhouse',
        currentRoundNo: 1,
        scope: merchScope,
      }).ok).toBe(false)

      // 跟单直接送检要求先明确来源
      expect(resolveTransitionTarget({
        action: 'merch_submit',
        fromStage: 'pending_merch',
        sampleSource: null,
        currentRoundNo: 1,
        scope: merchScope,
      }).ok).toBe(false)

      expect(resolveTransitionTarget({
        action: 'merch_submit',
        fromStage: 'pending_merch',
        sampleSource: 'inhouse',
        currentRoundNo: 1,
        scope: merchScope,
      })).toEqual({ ok: true, toStage: 'pending_qc', roundNo: 1, actorRole: 'merch' })
    })

    it('blocks unauthorized role actions and invalid rework targets', () => {
      const purchaseScope = resolveSampleProgressScope(makeSession(['tk_custom:sampleProgress:purchase']))
      expect(resolveTransitionTarget({
        action: 'purchase_submit',
        fromStage: 'pending_purchase',
        sampleSource: 'inhouse',
        currentRoundNo: 1,
        scope: purchaseScope,
      }).ok).toBe(false)

      const merchScope = resolveSampleProgressScope(makeSession(['tk_custom:sampleProgress:merch']))
      expect(resolveTransitionTarget({
        action: 'rework',
        fromStage: 'rework',
        sampleSource: 'inhouse',
        reworkTarget: 'purchase',
        currentRoundNo: 1,
        scope: merchScope,
      }).ok).toBe(false)

      expect(resolveTransitionTarget({
        action: 'rework',
        fromStage: 'rework',
        sampleSource: 'outsource',
        reworkTarget: 'purchase',
        currentRoundNo: 1,
        scope: merchScope,
      })).toEqual({ ok: true, toStage: 'pending_purchase', roundNo: 2, actorRole: 'merch' })

      const qcScope = resolveSampleProgressScope(makeSession(['tk_custom:sampleProgress:qc']))
      expect(resolveTransitionTarget({
        action: 'qc_submit',
        fromStage: 'pending_qc',
        sampleSource: 'outsource',
        overallResult: 'Pass',
        currentRoundNo: 2,
        scope: qcScope,
      })).toEqual({ ok: true, toStage: 'done', roundNo: 2, actorRole: 'qc' })
      expect(resolveTransitionTarget({
        action: 'qc_submit',
        fromStage: 'pending_qc',
        sampleSource: 'outsource',
        overallResult: 'NG',
        currentRoundNo: 2,
        scope: qcScope,
      })).toEqual({ ok: true, toStage: 'rework', roundNo: 2, actorRole: 'qc' })
    })
  })

  describe('WeCom notify confidentiality and targeting', () => {
    it('omits purchase from inhouse QC completion and redacts customer info for purchase/qc', () => {
      expect(qcNotifyRoleTargets('inhouse')).toEqual(['sales', 'merch'])
      expect(qcNotifyRoleTargets('outsource')).toEqual(['sales', 'merch', 'purchase'])

      const target = {
        sampleId: 1,
        sampleNo: 'SMP-20261223-0001',
        sampleSource: 'outsource',
        customerName: 'TopSecretCustomer',
        customerCode: 'CUST-999',
        partNo: 'SR5100',
        title: '样品检测通过',
      }
      const purchaseMsg = buildSampleNotifyMessage('purchase', target)
      const qcMsg = buildSampleNotifyMessage('qc', target)
      const salesMsg = buildSampleNotifyMessage('sales', target)

      expect(purchaseMsg).not.toContain('TopSecretCustomer')
      expect(purchaseMsg).not.toContain('CUST-999')
      expect(qcMsg).not.toContain('TopSecretCustomer')
      expect(qcMsg).not.toContain('CUST-999')
      expect(salesMsg).toContain('TopSecretCustomer')
      expect(salesMsg).toContain('CUST-999')
    })

    it('builds batch summary notify messages with customer redaction for purchase and truncation beyond 10 items', () => {
      const items = Array.from({ length: 12 }, (_, idx) => ({
        sampleId: idx + 1,
        sampleNo: `SMP-20261223-${String(idx + 1).padStart(4, '0')}`,
        partNo: `CTK-${idx + 1}`,
        packageName: 'SOT-23',
        quantity: '100',
        unit: 'PCS',
        sampleRequiredDate: '2026-12-30',
      }))
      const target = {
        title: '外协样品批量待采购处理',
        sampleSource: 'outsource',
        customerName: 'SecretBatchClient',
        customerCode: 'C-888',
        toStage: 'pending_purchase',
        operatorName: '业务员A',
        items,
      }
      const purchaseBatchMsg = buildSampleBatchNotifyMessage('purchase', target)
      const merchBatchMsg = buildSampleBatchNotifyMessage('merch', target)

      expect(purchaseBatchMsg).toContain('共 12 条样单')
      expect(purchaseBatchMsg).toContain('其余 2 条请登录后查看')
      expect(purchaseBatchMsg).not.toContain('SecretBatchClient')
      expect(purchaseBatchMsg).not.toContain('C-888')

      expect(merchBatchMsg).toContain('SecretBatchClient')
      expect(merchBatchMsg).toContain('C-888')
      expect(merchBatchMsg).toContain('SMP-20261223-0001｜CTK-1')
    })

    it('targets the sample salesperson dynamically for sales notifications with optional CC and createdByName fallback', () => {
      expect(collectNotifyTokens('sales', { salesperson: '张三', createdByName: '李四' }, '')).toEqual(['张三'])
      expect(collectNotifyTokens('sales', { salesperson: '', createdByName: '李四' }, '')).toEqual(['李四'])
      expect(collectNotifyTokens('sales', { salesperson: '张三', createdByName: '李四' }, '王五,张三')).toEqual(['张三', '王五'])
      expect(collectNotifyTokens('purchase', { salesperson: '张三', createdByName: '李四' }, 'buyer1,buyer2')).toEqual(['buyer1', 'buyer2'])
    })
  })
})
