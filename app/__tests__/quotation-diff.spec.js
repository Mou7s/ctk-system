import { describe, expect, it } from 'vitest'
import { buildQuotationRevisionDiffs } from '../../server/utils/quotation-diff'

function snap(header, lines) {
  return JSON.stringify({ header, lines })
}

describe('quotation-diff 报价单全链路修改留痕', () => {
  it('外贸四级：准确识别业务员初始报价、各级审核改价、终审自动结转不误报', () => {
    const baseHeader = {
      customerName: '示例客户A',
      endUser: '示例终端',
      country: 'USA',
      city: 'Austin',
      rate: 7.2,
      paymentTerm: 'Net 30',
      deliveryTerms: 'FOB Shenzhen',
      validity: '30 days',
    }
    const line1 = {
      id: 1,
      lineNo: 1,
      ctkMpn: 'CTK-100',
      qty: 10,
      unit: 'KPCS',
      originalPriceRmb: 100,
      originalPriceUsd: 13.89,
      initialPriceRmb: null,
      initialPriceUsd: null,
      finalPriceRmb: null,
      finalPriceUsd: null,
      remark: '首单',
    }
    const rows = [
      {
        id: 1,
        stage: 'SALES',
        action: 'SUBMIT_INITIAL',
        comment_text: '',
        operator_id: 10,
        operator_name: '业务员甲',
        create_time: '2026-12-01 09:00:00',
        snapshot_json: snap(baseHeader, [line1]),
      },
      {
        id: 2,
        stage: 'PRE',
        action: 'APPROVE_PRE_REVIEW',
        comment_text: '微调价格',
        operator_id: 20,
        operator_name: '初审员乙',
        create_time: '2026-12-01 09:30:00',
        snapshot_json: snap(baseHeader, [{ ...line1, initialPriceRmb: 95, initialPriceUsd: 13.19 }]),
      },
      {
        id: 3,
        stage: 'INITIAL',
        action: 'APPROVE_INITIAL',
        comment_text: '无异议',
        operator_id: 21,
        operator_name: '二审员丙',
        create_time: '2026-12-01 10:00:00',
        snapshot_json: snap(baseHeader, [{ ...line1, initialPriceRmb: 95, initialPriceUsd: 13.19 }]),
      },
      {
        id: 4,
        stage: 'SECOND',
        action: 'APPROVE_SECOND',
        comment_text: '再降一点',
        operator_id: 22,
        operator_name: '三审员丁',
        create_time: '2026-12-01 10:30:00',
        snapshot_json: snap(baseHeader, [{ ...line1, initialPriceRmb: 95, initialPriceUsd: 13.19, finalPriceRmb: 90, finalPriceUsd: 12.5 }]),
      },
      {
        id: 5,
        stage: 'FINAL',
        action: 'APPROVE_FINAL',
        comment_text: '同意',
        operator_id: 23,
        operator_name: '终审员戊',
        create_time: '2026-12-01 11:00:00',
        // final approve 保持 effective price 不变
        snapshot_json: snap(baseHeader, [{ ...line1, initialPriceRmb: 95, initialPriceUsd: 13.19, finalPriceRmb: 90, finalPriceUsd: 12.5 }]),
      },
    ]

    const result = buildQuotationRevisionDiffs(rows, 'FOREIGN')
    expect(result.revisions).toHaveLength(5)
    expect(result.revisions[0].isInitial).toBe(true)
    expect(result.revisions[0].summary).toContain('1 项产品')

    expect(result.revisions[1].hasPriceChange).toBe(true)
    expect(result.revisions[1].stageLabel).toBe('初审')
    expect(result.revisions[1].lineChanges[0].fields[0]).toMatchObject({
      field: 'effectivePriceRmb',
      oldValue: '100.00',
      newValue: '95.00',
      delta: -5,
      deltaPct: -5,
    })

    expect(result.revisions[2].hasPriceChange).toBe(false)
    expect(result.revisions[2].changeCount).toBe(0)
    expect(result.revisions[2].summary).toBe('核对通过（无改动）')

    expect(result.revisions[3].hasPriceChange).toBe(true)
    expect(result.revisions[3].lineChanges[0].fields[0]).toMatchObject({
      oldValue: '95.00',
      newValue: '90.00',
      delta: -5,
    })

    expect(result.revisions[4].hasPriceChange).toBe(false)
    expect(result.revisions[4].summary).toBe('终审确认通过（无改动）')

    expect(result.stagePriceChanged).toEqual({ PRE: true, SECOND: true })
    expect(result.priceTrails[1].map((p) => ({ op: p.operatorName, stage: p.stageLabel, price: p.priceRmb }))).toEqual([
      { op: '业务员甲', stage: '业务员', price: 100 },
      { op: '初审员乙', stage: '初审', price: 95 },
      { op: '三审员丁', stage: '三审', price: 90 },
    ])
  })

  it('退回重提删除重建明细行（line.id 变更）时按 lineNo 正确对比，并识别表头变更和增删行', () => {
    const rows = [
      {
        id: 1,
        stage: 'SALES',
        action: 'SUBMIT_INITIAL',
        operator_id: 1,
        operator_name: '业务员A',
        create_time: '2026-12-02 09:00:00',
        snapshot_json: snap(
          { customerName: '老客户', paymentTerm: '现金' },
          [{ id: 101, lineNo: 1, ctkMpn: 'M1', originalPriceRmb: 1.5 }],
        ),
      },
      {
        id: 2,
        stage: 'INITIAL',
        action: 'RETURN_BY_INITIAL',
        comment_text: '付款方式和单价不对',
        operator_id: 2,
        operator_name: '初审B',
        create_time: '2026-12-02 09:20:00',
        snapshot_json: snap(
          { customerName: '老客户', paymentTerm: '现金' },
          [{ id: 101, lineNo: 1, ctkMpn: 'M1', originalPriceRmb: 1.5 }],
        ),
      },
      {
        id: 3,
        stage: 'SALES',
        action: 'SUBMIT_INITIAL',
        operator_id: 1,
        operator_name: '业务员A',
        create_time: '2026-12-02 10:00:00',
        snapshot_json: snap(
          { customerName: '老客户', paymentTerm: '月结30天' },
          [
            { id: 205, lineNo: 1, ctkMpn: 'M1', originalPriceRmb: 1.8 },
            { id: 206, lineNo: 2, ctkMpn: 'M2', originalPriceRmb: 2.2 },
          ],
        ),
      },
    ]

    const result = buildQuotationRevisionDiffs(rows, 'DOMESTIC')
    expect(result.revisions[1].round).toBe(1)
    expect(result.revisions[1].summary).toBe('退回修改（未改价）')

    const resubmit = result.revisions[2]
    expect(resubmit.round).toBe(2)
    expect(resubmit.headerChanges).toEqual([
      { field: 'paymentTerm', label: '付款方式', oldValue: '现金', newValue: '月结30天' },
    ])
    expect(resubmit.lineChanges.find((l) => l.lineNo === 1)).toMatchObject({
      type: 'modified',
      hasPriceChange: true,
    })
    expect(resubmit.lineChanges.find((l) => l.lineNo === 2)).toMatchObject({
      type: 'added',
      ctkMpn: 'M2',
    })
    expect(result.priceTrails[1]).toHaveLength(2)
    expect(result.priceTrails[2]).toHaveLength(1)
  })

  it('snapshot_json 损坏时不抛异常，仍保留基本流水记录', () => {
    const result = buildQuotationRevisionDiffs([
      {
        id: 9,
        stage: 'SALES',
        action: 'UPLOAD',
        operator_id: 1,
        operator_name: '测试',
        create_time: '2026-12-03 08:00:00',
        snapshot_json: '{bad json',
      },
    ], 'FOREIGN')

    expect(result.revisions).toHaveLength(1)
    expect(result.revisions[0].operatorName).toBe('测试')
    expect(result.priceTrails).toEqual({})
  })
})
