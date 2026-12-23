import { getQuery, getRouterParam, type H3Event } from 'h3'
import type { Pool, RowDataPacket } from 'mysql2/promise'
import { apiError, apiSuccess } from './response'
import { mysqlQueryOptions } from './mysql'
import { dataResult, pageRequest, queryPage, tableResult, withReadPermissionSession } from './read'
import { querySalesPriceTrendOptions } from './sales-price-trend'
import {
  SAMPLE_PROGRESS_QUERY_PERMISSION,
  computeOnTimeStatus,
  maskSampleRow,
  maskSnapshot,
  onTimeStatusLabel,
  resolveSampleProgressScope,
  sampleSourceLabel,
  workflowStageLabel,
  ON_TIME_STATUS_SET,
  SAMPLE_SOURCE_SET,
  WORKFLOW_STAGE_SET,
  type SampleProgressScope,
} from './sample-progress-policy'

export const sampleProgressStatusOptions = [
  { value: 'registered', label: '已登记' },
  { value: 'purchasing', label: '采购中' },
  { value: 'waiting_sample', label: '待到样' },
  { value: 'received', label: '已到样' },
  { value: 'testing', label: '测试中' },
  { value: 'shipped', label: '已寄出' },
  { value: 'converted', label: '已转订单' },
  { value: 'closed', label: '已关闭' },
  { value: 'abnormal', label: '异常' },
] as const

export const sampleProgressStatusLabels = Object.fromEntries(
  sampleProgressStatusOptions.map((item) => [item.value, item.label]),
)

export const sampleProgressSelectColumns = `
  id, sample_no, sample_source,
  customer_received, salesperson, country, city, customer_code, customer_name, customer_type,
  product_application, brand_requirement, grade_requirement, part_no, package_name, other_spec,
  quantity, unit, datasheet,
  datasheet_name, datasheet_path, datasheet_sanitized_name, datasheet_sanitized_path,
  DATE_FORMAT(sample_order_date, '%Y-%m-%d') AS sample_order_date,
  DATE_FORMAT(sample_required_date, '%Y-%m-%d') AS sample_required_date,
  buyer, supplier_code, supplier_part_no, chip_size, wafer_factory_code, batch_no,
  DATE_FORMAT(sample_due_date, '%Y-%m-%d') AS sample_due_date,
  merchandiser, actual_arrival_qty, delivery_status,
  DATE_FORMAT(actual_delivery_date, '%Y-%m-%d') AS actual_delivery_date,
  DATE_FORMAT(expected_delivery_date, '%Y-%m-%d') AS expected_delivery_date,
  on_time_status,
  test_qty, retained_qty, shipping_status, test_owner, test_result, order_status,
  req_appearance, req_chip_size, req_electrical, req_avalanche, req_other,
  res_appearance, res_chip_size, res_electrical, res_avalanche, res_other,
  overall_result, qc_report_name, qc_report_path,
  workflow_stage, round_no,
  progress_status, remark, source_file, source_row, created_by_id, created_by_name,
  created_at, updated_by_id, updated_by_name, updated_at
`

type Query = Record<string, unknown>

function text(value: unknown): string {
  return String(Array.isArray(value) ? value[0] ?? '' : value ?? '').trim()
}

function like(conditions: string[], params: unknown[], column: string, value: unknown) {
  const valueText = text(value)
  if (valueText) {
    conditions.push(`${column} LIKE CONCAT('%', ?, '%')`)
    params.push(valueText)
  }
}

function equal(conditions: string[], params: unknown[], column: string, value: unknown) {
  const valueText = text(value)
  if (valueText) {
    conditions.push(`${column} = ?`)
    params.push(valueText)
  }
}

function buildFilter(query: Query, scope: SampleProgressScope) {
  const conditions: string[] = []
  const params: unknown[] = []
  const keyword = text(query.keyword)
  if (keyword) {
    const keywordClauses: string[] = []
    if (scope.canViewCustomer) {
      keywordClauses.push("customer_name LIKE CONCAT('%', ?, '%')")
      params.push(keyword)
    }
    keywordClauses.push(
      "part_no LIKE CONCAT('%', ?, '%')",
      "salesperson LIKE CONCAT('%', ?, '%')",
      "country LIKE CONCAT('%', ?, '%')",
      "city LIKE CONCAT('%', ?, '%')",
      "test_result LIKE CONCAT('%', ?, '%')",
      "order_status LIKE CONCAT('%', ?, '%')",
    )
    params.push(keyword, keyword, keyword, keyword, keyword, keyword)
    if (scope.canViewCustomer) {
      keywordClauses.push("customer_code LIKE CONCAT('%', ?, '%')")
      params.push(keyword)
    }
    keywordClauses.push("sample_no LIKE CONCAT('%', ?, '%')")
    params.push(keyword)
    conditions.push(`(${keywordClauses.join('\n      OR ')})`)
  }
  equal(conditions, params, 'progress_status', query.status)
  equal(conditions, params, 'salesperson', query.salesperson)
  equal(conditions, params, 'country', query.country)
  // 无客户可见权限时忽略客户名称/客户编号筛选，避免通过筛选或统计反推隐藏客户
  if (scope.canViewCustomer) {
    like(conditions, params, 'customer_name', query.customerName)
    like(conditions, params, 'customer_code', query.customerCode)
  }
  like(conditions, params, 'part_no', query.partNo)
  like(conditions, params, 'sample_no', query.sampleNo)

  const sampleSource = text(query.sampleSource)
  if (sampleSource && SAMPLE_SOURCE_SET.has(sampleSource)) {
    equal(conditions, params, 'sample_source', sampleSource)
  }

  const rawStages = text(query.workflowStage)
  if (rawStages) {
    const stages = rawStages.split(',').map((item) => item.trim()).filter((item) => WORKFLOW_STAGE_SET.has(item))
    if (stages.length === 1) {
      conditions.push('workflow_stage = ?')
      params.push(stages[0])
    } else if (stages.length > 1) {
      conditions.push(`workflow_stage IN (${stages.map(() => '?').join(', ')})`)
      params.push(...stages)
    }
  }

  const onTime = text(query.onTimeStatus)
  if (onTime && ON_TIME_STATUS_SET.has(onTime)) {
    equal(conditions, params, 'on_time_status', onTime)
  }

  const beginDate = text(query.sampleOrderDateFrom)
  const endDate = text(query.sampleOrderDateTo)
  if (beginDate) { conditions.push('sample_order_date >= ?'); params.push(beginDate) }
  if (endDate) { conditions.push('sample_order_date <= ?'); params.push(endDate) }
  if (text(query.overdue) === '1') {
    conditions.push("sample_required_date < CURDATE() AND progress_status NOT IN ('closed', 'converted') AND COALESCE(workflow_stage, 'sales_draft') NOT IN ('done', 'cancelled')")
  }
  return {
    sql: conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '',
    params,
  }
}

export function mapSampleProgressRow(row: RowDataPacket | Record<string, unknown>, scope?: SampleProgressScope): Record<string, unknown> {
  const status = String(row.progress_status || 'registered')
  const stage = String(row.workflow_stage || 'sales_draft')
  const source = row.sample_source ? String(row.sample_source) : null
  const onTime = row.on_time_status
    ? String(row.on_time_status)
    : computeOnTimeStatus({
        actualDeliveryDate: row.actual_delivery_date,
        expectedDeliveryDate: row.expected_delivery_date,
        sampleRequiredDate: row.sample_required_date,
      })

  const mapped: Record<string, unknown> = {
    id: row.id,
    sampleNo: row.sample_no ?? null,
    sampleSource: source,
    sampleSourceLabel: sampleSourceLabel(source),
    customerReceived: row.customer_received,
    salesperson: row.salesperson,
    country: row.country,
    city: row.city,
    customerCode: row.customer_code ?? null,
    customerName: row.customer_name,
    customerType: row.customer_type,
    productApplication: row.product_application,
    brandRequirement: row.brand_requirement,
    gradeRequirement: row.grade_requirement,
    partNo: row.part_no,
    packageName: row.package_name,
    otherSpec: row.other_spec ?? null,
    quantity: row.quantity,
    unit: row.unit,
    datasheet: row.datasheet,
    datasheetName: row.datasheet_name ?? null,
    datasheetPath: row.datasheet_path ?? null,
    datasheetSanitizedName: row.datasheet_sanitized_name ?? null,
    datasheetSanitizedPath: row.datasheet_sanitized_path ?? null,
    sampleOrderDate: row.sample_order_date,
    sampleRequiredDate: row.sample_required_date,
    buyer: row.buyer,
    supplierCode: row.supplier_code,
    supplierPartNo: row.supplier_part_no ?? null,
    chipSize: row.chip_size,
    waferFactoryCode: row.wafer_factory_code,
    batchNo: row.batch_no ?? null,
    sampleDueDate: row.sample_due_date,
    merchandiser: row.merchandiser,
    actualArrivalQty: row.actual_arrival_qty,
    deliveryStatus: row.delivery_status,
    actualDeliveryDate: row.actual_delivery_date,
    expectedDeliveryDate: row.expected_delivery_date ?? null,
    onTimeStatus: onTime,
    onTimeStatusLabel: onTimeStatusLabel(onTime),
    testQty: row.test_qty,
    retainedQty: row.retained_qty,
    shippingStatus: row.shipping_status,
    testOwner: row.test_owner,
    testResult: row.test_result,
    orderStatus: row.order_status,
    reqAppearance: row.req_appearance ?? null,
    reqChipSize: row.req_chip_size ?? null,
    reqElectrical: row.req_electrical ?? null,
    reqAvalanche: row.req_avalanche ?? null,
    reqOther: row.req_other ?? null,
    resAppearance: row.res_appearance ?? null,
    resChipSize: row.res_chip_size ?? null,
    resElectrical: row.res_electrical ?? null,
    resAvalanche: row.res_avalanche ?? null,
    resOther: row.res_other ?? null,
    overallResult: row.overall_result ?? null,
    qcReportName: row.qc_report_name ?? null,
    qcReportPath: row.qc_report_path ?? null,
    workflowStage: stage,
    workflowStageLabel: workflowStageLabel(stage),
    roundNo: row.round_no == null ? 1 : Number(row.round_no),
    progressStatus: status,
    progressStatusLabel: sampleProgressStatusLabels[status] || status,
    remark: row.remark,
    sourceFile: row.source_file,
    sourceRow: row.source_row,
    createdById: row.created_by_id,
    createdByName: row.created_by_name,
    createdAt: row.created_at,
    updatedById: row.updated_by_id,
    updatedByName: row.updated_by_name,
    updatedAt: row.updated_at,
  }
  return scope ? maskSampleRow(mapped, scope) : mapped
}

export async function listSampleProgress(event: H3Event) {
  return withReadPermissionSession(event, 'SampleProgressList', SAMPLE_PROGRESS_QUERY_PERMISSION, async (session, pool) => {
    const scope = resolveSampleProgressScope(session)
    const query = getQuery(event) as Query
    const page = pageRequest(query)
    const where = buildFilter(query, scope)
    const result = await queryPage(
      pool,
      `SELECT COUNT(*) AS total FROM tk_sample_progress${where.sql}`,
      `SELECT ${sampleProgressSelectColumns} FROM tk_sample_progress${where.sql} ORDER BY created_at DESC, COALESCE(sample_required_date, sample_order_date, created_at) DESC, id DESC LIMIT ?, ?`,
      where.params,
      [...where.params, page.offset, page.pageSize],
    )
    return tableResult(result.rows.map((row) => mapSampleProgressRow(row, scope)), result.total)
  }, '获取客户样品进度列表失败')
}

export async function sampleProgressOptions(event: H3Event) {
  return withReadPermissionSession(event, 'SampleProgressOptions', SAMPLE_PROGRESS_QUERY_PERMISSION, async (session, pool) => {
    const scope = resolveSampleProgressScope(session)
    const query = getQuery(event) as Query
    const type = text(query.type).toLowerCase()
    const keyword = text(query.keyword)
    const rawLimit = Number(query.limit ?? 50)
    const limit = Math.min(Math.max(Number.isFinite(rawLimit) && rawLimit > 0 ? Math.floor(rawLimit) : 50, 1), 100)

    if (type === 'customer') {
      if (!scope.canViewCustomer) return apiSuccess([])
      const likeParam = keyword ? `%${keyword}%` : null
      const sampleWhere = likeParam
        ? 'WHERE customer_name IS NOT NULL AND TRIM(customer_name) <> \'\' AND (customer_name LIKE ? OR customer_code LIKE ?)'
        : 'WHERE customer_name IS NOT NULL AND TRIM(customer_name) <> \'\''
      const sampleParams: unknown[] = likeParam ? [likeParam, likeParam, limit] : [limit]
      const [sampleRows] = await pool.query<RowDataPacket[]>(mysqlQueryOptions(`
        SELECT
          TRIM(customer_name) AS customer_name,
          MAX(NULLIF(TRIM(customer_code), '')) AS customer_code,
          MAX(NULLIF(TRIM(country), '')) AS country,
          MAX(NULLIF(TRIM(customer_type), '')) AS customer_type,
          COUNT(*) AS freq
        FROM tk_sample_progress
        ${sampleWhere}
        GROUP BY TRIM(customer_name)
        ORDER BY freq DESC, customer_name ASC
        LIMIT ?
      `), sampleParams)

      const merged = new Map<string, { label: string; value: string; customerCode: string; country: string; customerType: string }>()
      for (const row of sampleRows) {
        const name = String(row.customer_name || '').trim()
        if (!name || merged.has(name)) continue
        merged.set(name, {
          label: name,
          value: name,
          customerCode: String(row.customer_code || '').trim(),
          country: String(row.country || '').trim(),
          customerType: String(row.customer_type || '').trim(),
        })
      }

      if (merged.size < limit) {
        try {
          const remain = limit - merged.size
          const qWhere = likeParam
            ? 'WHERE customer_name IS NOT NULL AND TRIM(customer_name) <> \'\' AND customer_name LIKE ?'
            : 'WHERE customer_name IS NOT NULL AND TRIM(customer_name) <> \'\''
          const qParams: unknown[] = likeParam ? [likeParam, remain] : [remain]
          const [quoteRows] = await pool.query<RowDataPacket[]>(mysqlQueryOptions(`
            SELECT
              TRIM(customer_name) AS customer_name,
              MAX(NULLIF(TRIM(country), '')) AS country,
              MAX(NULLIF(TRIM(customer_style), '')) AS customer_style,
              COUNT(*) AS freq
            FROM tk_quotation
            ${qWhere}
            GROUP BY TRIM(customer_name)
            ORDER BY freq DESC, customer_name ASC
            LIMIT ?
          `), qParams)
          for (const row of quoteRows) {
            const name = String(row.customer_name || '').trim()
            if (!name || merged.has(name)) continue
            merged.set(name, {
              label: name,
              value: name,
              customerCode: '',
              country: String(row.country || '').trim(),
              customerType: String(row.customer_style || '').trim(),
            })
          }
        } catch {
          // tk_quotation 表不存在或不可用时仅使用样品表历史客户
        }
      }

      return apiSuccess([...merged.values()])
    }

    if (type === 'material') {
      const merged = new Map<string, { value: string; label: string; description: string; partNo: string; packageName: string; number: string }>()
      try {
        const k3Rows = await querySalesPriceTrendOptions({
          type: 'material',
          keyword: keyword || undefined,
          limit,
        })
        for (const item of k3Rows) {
          const partNo = String(item.name || item.number || '').trim()
          const number = String(item.number || '').trim()
          const spec = String(item.specification || '').trim()
          if (!partNo) continue
          const dedupKey = `${partNo.toLowerCase()}::${spec.toLowerCase()}`
          if (merged.has(dedupKey)) continue
          const descParts = [number && number !== partNo ? number : '', spec].filter(Boolean)
          merged.set(dedupKey, {
            value: partNo,
            label: partNo,
            description: descParts.join(' · '),
            partNo,
            packageName: spec,
            number,
          })
        }
      } catch {
        // 金蝶 SQL Server 暂不可用时优雅降级为本地历史样品料号
      }

      if (merged.size < limit) {
        const likeParam = keyword ? `%${keyword}%` : null
        const partWhere = likeParam
          ? 'WHERE part_no IS NOT NULL AND TRIM(part_no) <> \'\' AND (part_no LIKE ? OR package_name LIKE ?)'
          : 'WHERE part_no IS NOT NULL AND TRIM(part_no) <> \'\''
        const partParams: unknown[] = likeParam ? [likeParam, likeParam, limit] : [limit]
        const [histRows] = await pool.query<RowDataPacket[]>(mysqlQueryOptions(`
          SELECT
            TRIM(part_no) AS part_no,
            MAX(NULLIF(TRIM(package_name), '')) AS package_name,
            COUNT(*) AS freq
          FROM tk_sample_progress
          ${partWhere}
          GROUP BY TRIM(part_no)
          ORDER BY freq DESC, part_no ASC
          LIMIT ?
        `), partParams)
        for (const row of histRows) {
          const partNo = String(row.part_no || '').trim()
          const pkg = String(row.package_name || '').trim()
          if (!partNo) continue
          const dedupKey = `${partNo.toLowerCase()}::${pkg.toLowerCase()}`
          if (merged.has(dedupKey)) continue
          merged.set(dedupKey, {
            value: partNo,
            label: partNo,
            description: pkg ? `${pkg} · 历史样单` : '历史样单',
            partNo,
            packageName: pkg,
            number: '',
          })
          if (merged.size >= limit) break
        }
      }

      return apiSuccess([...merged.values()])
    }

    if (type === 'package') {
      const likeParam = keyword ? `%${keyword}%` : null
      const pkgWhere = likeParam
        ? 'WHERE package_name IS NOT NULL AND TRIM(package_name) <> \'\' AND package_name LIKE ?'
        : 'WHERE package_name IS NOT NULL AND TRIM(package_name) <> \'\''
      const pkgParams: unknown[] = likeParam ? [likeParam, limit] : [limit]
      const [pkgRows] = await pool.query<RowDataPacket[]>(mysqlQueryOptions(`
        SELECT TRIM(package_name) AS package_name, COUNT(*) AS freq
        FROM tk_sample_progress
        ${pkgWhere}
        GROUP BY TRIM(package_name)
        ORDER BY freq DESC, package_name ASC
        LIMIT ?
      `), pkgParams)
      return apiSuccess(pkgRows.map((row) => String(row.package_name || '').trim()).filter(Boolean))
    }

    const [rows] = await pool.query<RowDataPacket[]>(mysqlQueryOptions(`
      SELECT 'salesperson' AS field, TRIM(salesperson) AS value
      FROM tk_sample_progress
      WHERE salesperson IS NOT NULL AND TRIM(salesperson) <> ''
      GROUP BY TRIM(salesperson)
      UNION ALL
      SELECT 'country' AS field, TRIM(country) AS value
      FROM tk_sample_progress
      WHERE country IS NOT NULL AND TRIM(country) <> ''
      GROUP BY TRIM(country)
      ORDER BY field, value
    `), [])
    const options = { salesperson: [] as string[], country: [] as string[] }
    for (const row of rows) {
      const field = String(row.field || '')
      const value = String(row.value || '').trim()
      if ((field === 'salesperson' || field === 'country') && value) options[field].push(value)
    }
    return apiSuccess(options)
  }, '获取客户样品筛选项失败')
}

export async function getSampleProgress(event: H3Event) {
  return withReadPermissionSession(event, 'SampleProgressDetail', SAMPLE_PROGRESS_QUERY_PERMISSION, async (session, pool) => {
    const scope = resolveSampleProgressScope(session)
    const id = text(getRouterParam(event, 'id'))
    if (!id) return apiSuccess(null)
    const [rows] = await pool.query<RowDataPacket[]>(mysqlQueryOptions(
      `SELECT ${sampleProgressSelectColumns} FROM tk_sample_progress WHERE id = ? LIMIT 1`,
    ), [id])
    return dataResult(rows[0] ? mapSampleProgressRow(rows[0], scope) : null)
  }, '获取客户样品进度详情失败')
}

export async function sampleProgressSummary(event: H3Event) {
  return withReadPermissionSession(event, 'SampleProgressSummary', SAMPLE_PROGRESS_QUERY_PERMISSION, async (session, pool) => {
    const scope = resolveSampleProgressScope(session)
    // 统计卡跟随列表筛选条件（且无客户权限时忽略客户筛选），避免筛后数字对不上或泄露隐藏信息。
    const query = getQuery(event) as Query
    const where = buildFilter(query, scope)
    const [rows] = await pool.query<RowDataPacket[]>(mysqlQueryOptions(`
      SELECT
        COUNT(*) AS total,
        SUM(progress_status = 'registered') AS registered,
        SUM(progress_status IN ('purchasing', 'waiting_sample')) AS waiting,
        SUM(progress_status IN ('received', 'testing', 'shipped')) AS processing,
        SUM(progress_status IN ('converted', 'closed')) AS completed,
        SUM(progress_status = 'abnormal') AS abnormal,
        SUM(sample_required_date < CURDATE() AND progress_status NOT IN ('closed', 'converted') AND COALESCE(workflow_stage, 'sales_draft') NOT IN ('done', 'cancelled')) AS overdue,
        SUM(workflow_stage = 'sales_draft') AS salesDraft,
        SUM(workflow_stage = 'pending_purchase') AS pendingPurchase,
        SUM(workflow_stage = 'pending_merch') AS pendingMerch,
        SUM(workflow_stage = 'pending_qc') AS pendingQc,
        SUM(workflow_stage = 'rework') AS rework,
        SUM(workflow_stage = 'done') AS done,
        SUM(workflow_stage = 'cancelled') AS cancelled,
        SUM(sample_source = 'inhouse') AS inhouse,
        SUM(sample_source = 'outsource') AS outsource
      FROM tk_sample_progress${where.sql}
    `), where.params)
    return apiSuccess(Object.fromEntries(Object.entries(rows[0] || {}).map(([key, value]) => [key, Number(value || 0)])))
  }, '获取客户样品进度统计失败')
}

export async function getSampleProgressRounds(event: H3Event) {
  return withReadPermissionSession(event, 'SampleProgressRounds', SAMPLE_PROGRESS_QUERY_PERMISSION, async (session, pool) => {
    const scope = resolveSampleProgressScope(session)
    const id = text(getRouterParam(event, 'id'))
    if (!/^\d+$/.test(id) || Number(id) <= 0) return apiError('样品进度ID不符合规范', 400)
    const [rows] = await pool.query<RowDataPacket[]>(mysqlQueryOptions(`
      SELECT id, sample_id, round_no, action, from_stage, to_stage,
             actor_id, actor_name, actor_role, snapshot_json, remark, created_at
      FROM tk_sample_progress_round
      WHERE sample_id = ?
      ORDER BY round_no ASC, id ASC
    `), [Number(id)])
    const data = rows.map((row) => ({
      id: row.id,
      sampleId: row.sample_id,
      roundNo: Number(row.round_no || 1),
      action: row.action,
      fromStage: row.from_stage,
      fromStageLabel: workflowStageLabel(row.from_stage),
      toStage: row.to_stage,
      toStageLabel: workflowStageLabel(row.to_stage),
      actorId: row.actor_id,
      actorName: row.actor_name,
      actorRole: row.actor_role,
      snapshot: maskSnapshot(row.snapshot_json, scope),
      remark: row.remark,
      createdAt: row.created_at,
    }))
    return apiSuccess(data)
  }, '获取客户样品流转履历失败')
}

export async function getSampleProgressMyScope(event: H3Event) {
  return withReadPermissionSession(event, 'SampleProgressMyScope', SAMPLE_PROGRESS_QUERY_PERMISSION, async (session) => {
    return apiSuccess(resolveSampleProgressScope(session))
  }, '获取客户样品权限范围失败')
}

export async function querySampleProgressExportRows(pool: Pool, query: Query, scope?: SampleProgressScope) {
  const effectiveScope: SampleProgressScope = scope || resolveSampleProgressScope(null)
  const where = buildFilter(query, effectiveScope)
  const [rows] = await pool.query<RowDataPacket[]>(mysqlQueryOptions(
    `SELECT ${sampleProgressSelectColumns} FROM tk_sample_progress${where.sql} ORDER BY created_at DESC, COALESCE(sample_required_date, sample_order_date, created_at) DESC, id DESC`,
  ), where.params)
  return rows.map((row) => mapSampleProgressRow(row, effectiveScope))
}
