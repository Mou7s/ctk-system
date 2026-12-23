import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  authenticated: {
    session: {
      userId: 2,
      userName: 'sales',
      roles: [],
      permissions: ['tk_custom:sampleProgress:query', 'tk_custom:sampleProgress:edit'],
    },
  },
  allowed: true,
  query: { pageNum: '2', pageSize: '5', keyword: '印度', status: 'testing', overdue: '1' },
  id: '9',
  pool: { query: vi.fn() },
}))

vi.mock('h3', () => ({
  getQuery: vi.fn(() => state.query),
  getRouterParam: vi.fn(() => state.id),
}))
vi.mock('../../server/utils/auth.ts', () => ({
  getAuthSession: vi.fn(async () => state.authenticated),
  hasPermission: vi.fn(() => state.allowed),
}))
vi.mock('../../server/utils/mysql.ts', () => ({
  getMysqlPool: vi.fn(() => state.pool),
  mysqlQueryOptions: vi.fn((sql) => ({ sql })),
}))

globalThis.defineEventHandler = (handler) => handler

describe('Nitro sample progress read routes', () => {
  let listHandler
  let optionsHandler
  let detailHandler
  let summaryHandler
  let roundsHandler
  let myScopeHandler
  let consoleError

  beforeAll(async () => {
    ({ default: listHandler } = await import('../../server/routes/prod-api/tk_custom/sample_progress/list.get.ts'));
    ({ default: optionsHandler } = await import('../../server/routes/prod-api/tk_custom/sample_progress/options.get.ts'));
    ({ default: detailHandler } = await import('../../server/routes/prod-api/tk_custom/sample_progress/[id].get.ts'));
    ({ default: summaryHandler } = await import('../../server/routes/prod-api/tk_custom/sample_progress/summary.get.ts'));
    ({ default: roundsHandler } = await import('../../server/routes/prod-api/tk_custom/sample_progress/[id]/rounds.get.ts'));
    ({ default: myScopeHandler } = await import('../../server/routes/prod-api/tk_custom/sample_progress/my-scope.get.ts'));
  })

  beforeEach(() => {
    state.authenticated = {
      session: {
        userId: 2,
        userName: 'sales',
        roles: [],
        permissions: ['tk_custom:sampleProgress:query', 'tk_custom:sampleProgress:edit'],
      },
    }
    state.allowed = true
    state.query = { pageNum: '2', pageSize: '5', keyword: '印度', status: 'testing', overdue: '1' }
    state.id = '9'
    state.pool.query.mockReset()
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => consoleError.mockRestore())

  it('maps the progress row and keeps keyword, status, overdue and pagination filters', async () => {
    state.pool.query
      .mockResolvedValueOnce([[{ total: 1 }], []])
      .mockResolvedValueOnce([[{
        id: 9,
        sample_no: 'SMP-20261223-0001',
        sample_source: 'outsource',
        workflow_stage: 'pending_qc',
        round_no: 2,
        customer_received: '是', salesperson: '销售甲', country: '印度', city: '新德里',
        customer_code: 'CUST-01', customer_name: 'Ins',
        part_no: 'SR5100', package_name: 'DO-27', quantity: '100', unit: 'PCS',
        sample_order_date: '2026-08-14', sample_required_date: '2026-08-20', actual_delivery_date: '2026-08-22',
        progress_status: 'testing', test_result: '通过测试', order_status: null,
      }], []])

    const result = await listHandler({})
    expect(result).toEqual(expect.objectContaining({ code: 200, total: 1 }))
    expect(result.rows[0]).toEqual(expect.objectContaining({
      id: 9,
      sampleNo: 'SMP-20261223-0001',
      sampleSource: 'outsource',
      sampleSourceLabel: '外协',
      workflowStage: 'pending_qc',
      workflowStageLabel: '待质检反馈',
      roundNo: 2,
      customerCode: 'CUST-01',
      customerName: 'Ins',
      partNo: 'SR5100',
      progressStatus: 'testing',
      progressStatusLabel: '测试中',
      sampleRequiredDate: '2026-08-20',
      onTimeStatus: 'overdue_1_5',
      onTimeStatusLabel: '超期1-5天',
      testResult: '通过测试',
    }))
    // full user keyword matches customer_name + 6 base + customer_code + sample_no = 9
    expect(state.pool.query.mock.calls[0][1]).toEqual(['印度', '印度', '印度', '印度', '印度', '印度', '印度', '印度', '印度', 'testing'])
    expect(state.pool.query.mock.calls[1][0].sql).toContain('sample_required_date < CURDATE()')
    expect(state.pool.query.mock.calls[1][1].slice(-2)).toEqual([5, 5])
  })

  it('masks customer fields and ignores customer filters/keyword clauses for purchase-only users', async () => {
    state.authenticated = {
      session: {
        userId: 3,
        userName: 'buyer',
        roles: [],
        permissions: ['tk_custom:sampleProgress:query', 'tk_custom:sampleProgress:purchase'],
      },
    }
    state.query = { pageNum: '1', pageSize: '10', keyword: 'SecretCo', customerName: 'SecretCo', customerCode: 'C-99' }
    state.pool.query
      .mockResolvedValueOnce([[{ total: 1 }], []])
      .mockResolvedValueOnce([[{
        id: 11,
        customer_name: 'SecretCo',
        customer_code: 'C-99',
        datasheet: 'secret.pdf',
        datasheet_name: 'orig.pdf',
        datasheet_path: 'private/sample-progress/orig.pdf',
        datasheet_sanitized_name: 'clean.pdf',
        datasheet_sanitized_path: 'private/sample-progress/clean.pdf',
        supplier_code: 'SUP-01',
        supplier_part_no: 'V-100',
        part_no: 'SR5100',
        progress_status: 'purchasing',
        workflow_stage: 'pending_purchase',
      }], []])

    const result = await listHandler({})
    expect(result.code).toBe(200)
    const countSql = state.pool.query.mock.calls[0][0].sql
    expect(countSql).not.toContain('customer_name')
    expect(countSql).not.toContain('customer_code')
    // Only 7 base keyword params (6 base + sample_no), customerName & customerCode filters ignored
    expect(state.pool.query.mock.calls[0][1]).toHaveLength(7)

    const row = result.rows[0]
    expect(row).not.toHaveProperty('customerName')
    expect(row).not.toHaveProperty('customerCode')
    expect(row).not.toHaveProperty('datasheet')
    expect(row).not.toHaveProperty('datasheetName')
    expect(row).not.toHaveProperty('datasheetPath')
    expect(row.datasheetSanitizedName).toBe('clean.pdf')
    expect(row.datasheetSanitizedPath).toBe('private/sample-progress/clean.pdf')
    expect(row.supplierCode).toBe('SUP-01')
    expect(row.supplierPartNo).toBe('V-100')
  })

  it('masks customer fields in round snapshots for qc-only callers', async () => {
    state.authenticated = {
      session: {
        userId: 4,
        userName: 'qc',
        roles: [],
        permissions: ['tk_custom:sampleProgress:query', 'tk_custom:sampleProgress:qc'],
      },
    }
    state.pool.query.mockResolvedValueOnce([[{
      id: 1,
      sample_id: 9,
      round_no: 1,
      action: 'submit',
      from_stage: 'sales_draft',
      to_stage: 'pending_merch',
      actor_id: 2,
      actor_name: '销售甲',
      actor_role: 'sales',
      snapshot_json: JSON.stringify({
        customerName: 'TopSecret',
        customerCode: 'C-001',
        datasheetName: 'raw.pdf',
        datasheetPath: 'private/sample-progress/raw.pdf',
        datasheetSanitizedName: 'safe.pdf',
        partNo: 'SR5100',
      }),
      remark: '提交',
      created_at: '2026-12-23 10:00:00',
    }], []])

    const result = await roundsHandler({})
    expect(result.code).toBe(200)
    expect(result.data[0].snapshot).toEqual({
      datasheetSanitizedName: 'safe.pdf',
      partNo: 'SR5100',
    })
  })

  it('hides supplier fields for sales-only users and returns my-scope accurately', async () => {
    state.authenticated = {
      session: {
        userId: 5,
        userName: 'sales1',
        roles: [],
        permissions: ['tk_custom:sampleProgress:query', 'tk_custom:sampleProgress:sales'],
      },
    }
    const scopeResult = await myScopeHandler({})
    expect(scopeResult.code).toBe(200)
    expect(scopeResult.data.isFull).toBe(false)
    expect(scopeResult.data.canViewCustomer).toBe(true)
    expect(scopeResult.data.canViewSupplier).toBe(false)
    expect(scopeResult.data.hiddenFields).toEqual(expect.arrayContaining(['supplierCode', 'supplierPartNo']))

    state.pool.query.mockResolvedValueOnce([[{
      id: 9,
      customer_name: 'Ins',
      supplier_code: 'SUP-9',
      supplier_part_no: 'SP-9',
      part_no: 'SR5100',
      progress_status: 'registered',
    }], []])
    const detail = await detailHandler({})
    expect(detail.data.customerName).toBe('Ins')
    expect(detail.data).not.toHaveProperty('supplierCode')
    expect(detail.data).not.toHaveProperty('supplierPartNo')
  })

  it('rejects authenticated users without the sample progress query permission', async () => {
    state.allowed = false

    await expect(listHandler({})).resolves.toEqual({ code: 403, msg: '没有权限访问该接口' })
    expect(state.pool.query).not.toHaveBeenCalled()
  })

  it('returns distinct salesperson and country filter options', async () => {
    state.pool.query.mockResolvedValueOnce([[
      { field: 'country', value: '印度' },
      { field: 'salesperson', value: '销售甲' },
    ], []])

    await expect(optionsHandler({})).resolves.toEqual({
      code: 200,
      msg: '操作成功',
      data: { salesperson: ['销售甲'], country: ['印度'] },
    })
    expect(state.pool.query.mock.calls[0][0].sql).toContain('GROUP BY TRIM(salesperson)')
    expect(state.pool.query.mock.calls[0][0].sql).toContain('GROUP BY TRIM(country)')
  })

  it('maps details, summary counts, auth failures and database errors safely', async () => {
    state.pool.query.mockResolvedValueOnce([[{ id: 9, customer_name: 'Ins', part_no: 'SR5100', progress_status: 'received' }], []])
    await expect(detailHandler({})).resolves.toEqual(expect.objectContaining({ code: 200, data: expect.objectContaining({ customerName: 'Ins', partNo: 'SR5100', progressStatus: 'received' }) }))

    state.pool.query.mockResolvedValueOnce([[{ total: '10', registered: '2', waiting: '3', processing: '4', completed: '1', abnormal: '0', overdue: '2' }], []])
    await expect(summaryHandler({})).resolves.toEqual({ code: 200, msg: '操作成功', data: { total: 10, registered: 2, waiting: 3, processing: 4, completed: 1, abnormal: 0, overdue: 2 } })

    state.authenticated = null
    await expect(listHandler({})).resolves.toEqual({ code: 401, msg: '登录状态已过期' })
    state.authenticated = {
      session: {
        userId: 2,
        userName: 'sales',
        roles: [],
        permissions: ['tk_custom:sampleProgress:query', 'tk_custom:sampleProgress:edit'],
      },
    }
    state.pool.query.mockRejectedValueOnce(new Error('mysql://user:secret@example.test/wfs'))
    await expect(listHandler({})).resolves.toEqual({ code: 500, msg: '获取客户样品进度列表失败' })
    expect(consoleError.mock.calls.flat().join(' ')).not.toContain('secret')
  })

  it('fails closed when querySampleProgressExportRows is called without scope', async () => {
    const { querySampleProgressExportRows } = await import('../../server/utils/sample-progress-read.ts')
    state.pool.query.mockResolvedValueOnce([[{
      id: 12,
      customer_name: 'SecretCo',
      customer_code: 'C-99',
      datasheet: 'raw.pdf',
      datasheet_name: 'orig.pdf',
      datasheet_path: 'private/sample-progress/orig.pdf',
      datasheet_sanitized_name: 'clean.pdf',
      supplier_code: 'SUP-01',
      supplier_part_no: 'V-100',
      part_no: 'SR5100',
      progress_status: 'registered',
    }], []])

    const rows = await querySampleProgressExportRows(state.pool, { keyword: 'SecretCo', customerName: 'SecretCo' })
    const exportSql = state.pool.query.mock.calls[0][0].sql
    expect(exportSql).not.toContain('customer_name LIKE')
    expect(exportSql).not.toContain('customer_code LIKE')
    expect(rows[0]).not.toHaveProperty('customerName')
    expect(rows[0]).not.toHaveProperty('customerCode')
    expect(rows[0]).not.toHaveProperty('datasheet')
    expect(rows[0]).not.toHaveProperty('datasheetName')
    expect(rows[0]).not.toHaveProperty('datasheetPath')
    expect(rows[0]).not.toHaveProperty('supplierCode')
    expect(rows[0]).not.toHaveProperty('supplierPartNo')
    expect(rows[0].datasheetSanitizedName).toBe('clean.pdf')
    expect(rows[0].partNo).toBe('SR5100')
  })
})
