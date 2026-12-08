import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  QUOTATION_GRID_NEGOTIATION_DISPLAY_COLUMN_PROPS,
  buildQuotationGridSource,
  normalizeGridValue,
} from '../packages/shared/quotationGrid.js'

const state = vi.hoisted(() => ({
  body: {},
  headers: {},
  params: {},
  query: {},
  session: {
    userId: 7,
    deptId: 1,
    userName: 'sales',
    user: { userId: 7, userName: 'sales', nickName: '业务员' },
    roles: [],
    permissions: ['tk_custom:quotation:list', 'tk_custom:quotation:upload', 'tk_custom:quotation:download'],
  },
  parentRow: null,
  existingRoundRows: [],
  connection: {
    beginTransaction: vi.fn(async () => {}),
    commit: vi.fn(async () => {}),
    rollback: vi.fn(async () => {}),
    release: vi.fn(),
    query: vi.fn(async (opts) => {
      const sql = typeof opts === 'string' ? opts : opts.sql
      if (sql.includes('FROM tk_quotation WHERE id = ?')) {
        return [state.parentRow ? [state.parentRow] : []]
      }
      if (sql.includes('FROM tk_quotation_line WHERE quotation_id = ?')) {
        return [[]]
      }
      if (sql.includes('SELECT quote_no, quote_round')) {
        return [state.existingRoundRows]
      }
      return [[]]
    }),
    execute: vi.fn(async (opts) => {
      const sql = typeof opts === 'string' ? opts : opts.sql
      if (sql.includes('INSERT INTO tk_quotation') && !sql.includes('tk_quotation_line') && !sql.includes('tk_quotation_revision')) {
        return [{ insertId: 99 }]
      }
      return [{ affectedRows: 1 }]
    }),
  },
}))

vi.mock('h3', () => ({
  getQuery: vi.fn(() => state.query),
  getRouterParam: vi.fn((_e, name) => state.params[name]),
  getHeader: vi.fn((_e, name) => state.headers[name]),
  setHeader: vi.fn(),
  readBody: vi.fn(async () => state.body),
  readMultipartFormData: vi.fn(async () => []),
}))

vi.mock('../../server/utils/auth.ts', () => ({
  getAuthSession: vi.fn(async () => ({ token: 'tok', session: state.session })),
  hasPermission: vi.fn((session, permission) => session.permissions.includes(permission)),
}))

vi.mock('../../server/utils/mysql.ts', () => ({
  getMysqlPool: vi.fn(() => ({
    getConnection: vi.fn(async () => state.connection),
    query: state.connection.query,
  })),
  mysqlQueryOptions: vi.fn((sql) => ({ sql })),
}))

vi.mock('../../server/utils/redis.ts', () => ({
  getGarnet: vi.fn(() => ({
    get: vi.fn(async () => null),
    set: vi.fn(async () => 'OK'),
    del: vi.fn(async () => 1),
  })),
  getCache: vi.fn(() => ({
    get: vi.fn(async () => null),
    set: vi.fn(async () => 'OK'),
    del: vi.fn(async () => 1),
  })),
}))

vi.mock('../../server/utils/quotation-notify.ts', () => ({
  notifyQuotationStage: vi.fn(async () => ({ sent: false })),
  attachQuotationNotify: vi.fn(),
}))

describe('外贸报价单二轮/多轮议价', () => {
  let createQuotation

  beforeEach(async () => {
    ;({ createQuotation } = await import('../../server/utils/quotation.ts'))
    state.session.userId = 7
    state.session.permissions = ['tk_custom:quotation:list', 'tk_custom:quotation:upload', 'tk_custom:quotation:download']
    state.headers = {}
    state.params = {}
    state.query = {}
    state.parentRow = {
      id: 50,
      business_type: 'FOREIGN',
      quote_no: 'CTK2026120154',
      quote_round: 1,
      status: 'APPROVED',
      salesperson_id: 7,
      salesperson_name: '业务员',
    }
    state.existingRoundRows = [{ quote_no: 'CTK2026120154', quote_round: 1 }]
    state.connection.query.mockClear()
    state.connection.execute.mockClear()
    state.body = {
      action: 'submit',
      parentId: 50,
      customerName: 'Example Customer Corp.',
      endUser: 'Example End User',
      country: '美国',
      customerStyle: '终端',
      rate: 6.7,
      quoteDate: '2026-12-08',
      lines: [
        {
          ctkMpn: 'TKMBR0540',
          packageName: 'SOD-123',
          application: 'EV-charger',
          qty: 5000,
          rate: 6.7,
          prevFinalPriceRmb: 48,
          customerTargetPriceRmb: 42.5,
          originalPriceRmb: 45,
        },
      ],
    }
  })

  it('基于已通过首轮单发起二次议价：生成 -R2 单号、落库参考价与客户目标价并进入初审', async () => {
    const res = await createQuotation({})
    expect(res.code).toBe(200)
    expect(res.data).toMatchObject({
      id: 99,
      quoteNo: 'CTK2026120154-R2',
      parentId: 50,
      parentQuoteNo: 'CTK2026120154',
      quoteRound: 2,
      status: 'PENDING_PRE_REVIEW',
    })

    const headerInsert = state.connection.execute.mock.calls.find(([opts]) =>
      String(opts?.sql || '').includes('INSERT INTO tk_quotation')
      && !String(opts?.sql || '').includes('tk_quotation_line')
      && !String(opts?.sql || '').includes('tk_quotation_revision'),
    )
    expect(headerInsert[0].sql).toContain('parent_id, parent_quote_no, quote_round')
    expect(headerInsert[1].slice(-3)).toEqual([50, 'CTK2026120154', 2])

    const lineInsert = state.connection.execute.mock.calls.find(([opts]) =>
      String(opts?.sql || '').includes('INSERT INTO tk_quotation_line'),
    )
    expect(lineInsert[0].sql).toContain('prev_final_price_rmb, customer_target_price_rmb')
    expect(lineInsert[1].slice(-2)).toEqual([48, 42.5])
  })

  it('已有 -R2 时继续发起议价自动顺延为 -R3，避免单号冲突', async () => {
    state.parentRow = {
      ...state.parentRow,
      id: 60,
      quote_no: 'CTK2026120154-R2',
      quote_round: 2,
    }
    state.existingRoundRows = [
      { quote_no: 'CTK2026120154', quote_round: 1 },
      { quote_no: 'CTK2026120154-R2', quote_round: 2 },
    ]
    state.body.parentId = 60

    const res = await createQuotation({})
    expect(res.code).toBe(200)
    expect(res.data).toMatchObject({
      quoteNo: 'CTK2026120154-R3',
      parentId: 60,
      parentQuoteNo: 'CTK2026120154-R2',
      quoteRound: 3,
    })
  })

  it('未通过的原单不允许发起议价（409）', async () => {
    state.parentRow = { ...state.parentRow, status: 'PENDING_FINAL' }
    const res = await createQuotation({})
    expect(res.code).toBe(409)
    expect(res.msg).toContain('已通过')
  })

  it('非本人原单不允许发起议价（403）', async () => {
    state.parentRow = { ...state.parentRow, salesperson_id: 88 }
    const res = await createQuotation({})
    expect(res.code).toBe(403)
    expect(res.msg).toContain('自己创建')
  })

  it('共享网格议价列序与价格归一化正确处理上次终审价和客户目标价', () => {
    const rmbIndex = QUOTATION_GRID_NEGOTIATION_DISPLAY_COLUMN_PROPS.indexOf('originalPriceRmb')
    expect(QUOTATION_GRID_NEGOTIATION_DISPLAY_COLUMN_PROPS[rmbIndex - 2]).toBe('prevFinalPriceRmb')
    expect(QUOTATION_GRID_NEGOTIATION_DISPLAY_COLUMN_PROPS[rmbIndex - 1]).toBe('customerTargetPriceRmb')

    const rows = buildQuotationGridSource([
      { originalPriceRmb: 45, prevFinalPriceRmb: 48.126, customerTargetPriceRmb: 42.5, rate: 6.7 },
    ])
    expect(rows[0].prevFinalPriceRmb).toBe('48.13')
    expect(rows[0].customerTargetPriceRmb).toBe('42.50')
    expect(normalizeGridValue('customerTargetPriceRmb', '¥42.556')).toBe(42.56)
  })
})
