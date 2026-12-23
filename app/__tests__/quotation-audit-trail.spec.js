// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TkQuotationAuditTrail from '../packages/ui/TkQuotationAuditTrail.vue'
import TkQuotationApprovalStepper from '../packages/ui/TkQuotationApprovalStepper.vue'
import TkQuotationLinePriceTrail from '../packages/ui/TkQuotationLinePriceTrail.vue'

const sampleRevisions = [
  {
    id: 1,
    round: 1,
    stage: 'SALES',
    stageLabel: '业务员',
    action: 'SUBMIT_INITIAL',
    actionLabel: '提交初审',
    comment: '',
    operatorName: '业务员甲',
    createTime: '2026-12-01 09:00:00',
    isInitial: true,
    changeCount: 0,
    hasPriceChange: false,
    summary: '初始录入，共 1 项产品',
    headerChanges: [],
    lineChanges: [],
  },
  {
    id: 2,
    round: 1,
    stage: 'PRE',
    stageLabel: '初审',
    action: 'APPROVE_PRE_REVIEW',
    actionLabel: '初审通过并提交二审',
    comment: '按市场价调整',
    operatorName: '初审员乙',
    createTime: '2026-12-01 09:30:00',
    isInitial: false,
    changeCount: 2,
    hasPriceChange: true,
    summary: '调整 1 项单价，变更付款方式',
    headerChanges: [
      { field: 'paymentTerm', label: '付款方式', oldValue: 'Net 30', newValue: 'Net 60' },
    ],
    lineChanges: [
      {
        lineNo: 1,
        ctkMpn: 'CTK-100',
        type: 'modified',
        hasPriceChange: true,
        fields: [
          {
            field: 'effectivePriceRmb',
            label: '单价(RMB/千只)',
            oldValue: '100.00',
            newValue: '95.00',
            isPrice: true,
            delta: -5,
            deltaPct: -5,
          },
        ],
      },
    ],
  },
  {
    id: 3,
    round: 1,
    stage: 'INITIAL',
    stageLabel: '二审',
    action: 'APPROVE_INITIAL',
    actionLabel: '二审通过并提交三审',
    comment: '同意',
    operatorName: '二审员丙',
    createTime: '2026-12-01 10:00:00',
    isInitial: false,
    changeCount: 0,
    hasPriceChange: false,
    summary: '核对通过（无改动）',
    headerChanges: [],
    lineChanges: [],
  },
]

const stubConfig = {
  UBadge: { template: '<span class="ubadge"><slot /></span>' },
  UButton: { emits: ['click'], template: '<button @click="$emit(\'click\')"><slot /></button>' },
  UIcon: { template: '<i />' },
  UPopover: { template: '<div class="upopover"><slot /><slot name="content" /></div>' },
}

describe('报价单修改留痕共享组件', () => {
  it('TkQuotationAuditTrail 默认展开有改动节点，支持筛选「仅看调价」', async () => {
    const wrapper = mount(TkQuotationAuditTrail, {
      props: { revisions: sampleRevisions, businessType: 'FOREIGN' },
      global: { stubs: stubConfig },
    })

    const html = wrapper.html()
    expect(html).toContain('第 1 轮')
    expect(html).toContain('初审员乙')
    expect(html).toContain('Net 30')
    expect(html).toContain('Net 60')
    expect(html).toContain('¥100.00')
    expect(html).toContain('¥95.00')
    expect(html).toContain('-5 (-5%)')
    expect(html).toContain('二审员丙')

    const priceFilter = wrapper.findAll('button').find((b) => b.text().includes('仅看调价'))
    await priceFilter.trigger('click')
    expect(wrapper.html()).toContain('初审员乙')
    expect(wrapper.html()).not.toContain('二审员丙')
    wrapper.unmount()
  })

  it('TkQuotationApprovalStepper 显示环节经手人与「调价」徽章', () => {
    const wrapper = mount(TkQuotationApprovalStepper, {
      props: {
        businessType: 'FOREIGN',
        detail: {
          status: 'PENDING_SECOND',
          salespersonName: '业务员甲',
          createTime: '2026-12-01 09:00:00',
          preReviewerName: '初审员乙',
          preReviewTime: '2026-12-01 09:30:00',
          initialReviewerName: '二审员丙',
          initialReviewTime: '2026-12-01 10:00:00',
          stagePriceChanged: { PRE: true },
          stageDataChanged: { PRE: true },
        },
      },
      global: { stubs: stubConfig },
    })

    expect(wrapper.text()).toContain('业务员')
    expect(wrapper.text()).toContain('初审')
    expect(wrapper.text()).toContain('调价')
    expect(wrapper.text()).toContain('初审员乙')
    expect(wrapper.text()).toContain('二审员丙')
    wrapper.unmount()
  })

  it('TkQuotationLinePriceTrail 只在改价后渲染，展示业务员到审批员价格轨迹', () => {
    const unchanged = mount(TkQuotationLinePriceTrail, {
      props: {
        trail: [{ revisionId: 1, stageLabel: '业务员', operatorName: '甲', priceRmb: 100, isInitial: true }],
      },
      global: { stubs: stubConfig },
    })
    expect(unchanged.text()).toBe('')
    unchanged.unmount()

    const changed = mount(TkQuotationLinePriceTrail, {
      props: {
        lineNo: 1,
        ctkMpn: 'CTK-100',
        businessType: 'FOREIGN',
        trail: [
          { revisionId: 1, stageLabel: '业务员', operatorName: '业务员甲', createTime: '2026-12-01 09:00:00', priceRmb: 100, priceUsd: 13.89, isInitial: true },
          { revisionId: 2, stageLabel: '初审', operatorName: '初审员乙', createTime: '2026-12-01 09:30:00', priceRmb: 95, priceUsd: 13.19, deltaRmb: -5, deltaPct: -5, isInitial: false },
        ],
      },
      global: { stubs: stubConfig },
    })
    expect(changed.text()).toContain('改1次')
    expect(changed.text()).toContain('业务员甲')
    expect(changed.text()).toContain('初审员乙')
    expect(changed.text()).toContain('¥100.00')
    expect(changed.text()).toContain('¥95.00')
    changed.unmount()
  })
})
