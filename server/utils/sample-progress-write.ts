import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, relative, resolve } from 'node:path'
import { createReadStream, existsSync, statSync } from 'node:fs'
import {
  getHeader,
  getQuery,
  getRouterParam,
  readMultipartFormData,
  sendStream,
  setHeader,
  setResponseStatus,
  type H3Event,
} from 'h3'
import type { PoolConnection, RowDataPacket } from 'mysql2/promise'
import { getXlsxSync } from './lazy-deps'
import { getAuthSession, hasPermission, type AuthSession } from './auth'
import { getMysqlPool, mysqlQueryOptions } from './mysql'
import { apiError, apiSuccess } from './response'
import { getNitroServerConfig } from './runtime'
import {
  SAMPLE_FILE_KIND_SET,
  SAMPLE_PROGRESS_QUERY_PERMISSION,
  SAMPLE_SOURCE_SET,
  STAGE_ALLOWED_FIELDS,
  WORKFLOW_ACTION_SET,
  WORKFLOW_STAGE_SET,
  canUploadFileKind,
  computeOnTimeStatus,
  computeOverallResult,
  qcNotifyRoleTargets,
  resolveSampleProgressScope,
  resolveTransitionTarget,
  stripDisallowedWriteFields,
  type SampleFileKind,
  type SampleProgressScope,
  type SampleSource,
  type WorkflowAction,
  type WorkflowStage,
} from './sample-progress-policy'
import { mapSampleProgressRow, sampleProgressSelectColumns } from './sample-progress-read'
import {
  sendSampleBatchNotify,
  sendSampleNotify,
  type SampleBatchNotifyItem,
  type SampleBatchNotifyTarget,
  type SampleNotifyResult,
  type SampleNotifyRole,
  type SampleNotifyTarget,
} from './sample-progress-notify'
import {
  affectedRows,
  bodyOf,
  idList,
  insertOperationLog,
  text,
  withIdempotentWriteSession,
  withWriteSession,
  writeFail,
} from './write'

const statusSet = new Set(['registered', 'purchasing', 'waiting_sample', 'received', 'testing', 'shipped', 'converted', 'closed', 'abnormal'])
// 刻意仅按扩展名与大小校验、不校验文件头魔数，以兼容企业绿盾透明加密密文原样上传与内网下载
const ALLOWED_FILE_EXTENSIONS = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.png', '.jpg', '.jpeg', '.webp', '.zip', '.rar', '.7z'])
const MAX_SAMPLE_FILE_BYTES = 50 * 1024 * 1024
const MAX_BATCH_CREATE_ROWS = 100
const PRIVATE_SAMPLE_SUBDIR = 'private/sample-progress'

const fields = [
  ['sample_no', 'sampleNo', 40],
  ['sample_source', 'sampleSource', 16],
  ['customer_received', 'customerReceived', 16],
  ['salesperson', 'salesperson', 100],
  ['country', 'country', 100],
  ['city', 'city', 100],
  ['customer_code', 'customerCode', 64],
  ['customer_name', 'customerName', 255],
  ['customer_type', 'customerType', 100],
  ['product_application', 'productApplication', 255],
  ['brand_requirement', 'brandRequirement', 100],
  ['grade_requirement', 'gradeRequirement', 100],
  ['part_no', 'partNo', 255],
  ['package_name', 'packageName', 100],
  ['other_spec', 'otherSpec', 500],
  ['quantity', 'quantity', 100],
  ['unit', 'unit', 32],
  ['datasheet', 'datasheet', 500],
  ['datasheet_name', 'datasheetName', 255],
  ['datasheet_path', 'datasheetPath', 500],
  ['datasheet_sanitized_name', 'datasheetSanitizedName', 255],
  ['datasheet_sanitized_path', 'datasheetSanitizedPath', 500],
  ['sample_order_date', 'sampleOrderDate', 10],
  ['sample_required_date', 'sampleRequiredDate', 10],
  ['buyer', 'buyer', 100],
  ['supplier_code', 'supplierCode', 100],
  ['supplier_part_no', 'supplierPartNo', 255],
  ['chip_size', 'chipSize', 100],
  ['wafer_factory_code', 'waferFactoryCode', 100],
  ['batch_no', 'batchNo', 100],
  ['sample_due_date', 'sampleDueDate', 10],
  ['merchandiser', 'merchandiser', 100],
  ['actual_arrival_qty', 'actualArrivalQty', 100],
  ['delivery_status', 'deliveryStatus', 100],
  ['actual_delivery_date', 'actualDeliveryDate', 10],
  ['expected_delivery_date', 'expectedDeliveryDate', 10],
  ['test_qty', 'testQty', 100],
  ['retained_qty', 'retainedQty', 100],
  ['shipping_status', 'shippingStatus', 100],
  ['test_owner', 'testOwner', 100],
  ['test_result', 'testResult', 255],
  ['order_status', 'orderStatus', 100],
  ['req_appearance', 'reqAppearance', 8],
  ['req_chip_size', 'reqChipSize', 8],
  ['req_electrical', 'reqElectrical', 8],
  ['req_avalanche', 'reqAvalanche', 8],
  ['req_other', 'reqOther', 255],
  ['res_appearance', 'resAppearance', 16],
  ['res_chip_size', 'resChipSize', 100],
  ['res_electrical', 'resElectrical', 16],
  ['res_avalanche', 'resAvalanche', 16],
  ['res_other', 'resOther', 500],
  ['overall_result', 'overallResult', 16],
  ['qc_report_name', 'qcReportName', 255],
  ['qc_report_path', 'qcReportPath', 500],
] as const

const legacyImportFields = fields.filter(([column]) => [
  'customer_received', 'salesperson', 'country', 'city', 'customer_name', 'customer_type',
  'product_application', 'brand_requirement', 'grade_requirement', 'part_no', 'package_name',
  'quantity', 'unit', 'datasheet', 'sample_order_date', 'sample_required_date', 'buyer',
  'supplier_code', 'chip_size', 'wafer_factory_code', 'sample_due_date', 'merchandiser',
  'actual_arrival_qty', 'delivery_status', 'actual_delivery_date', 'test_qty', 'retained_qty',
  'shipping_status', 'test_owner', 'test_result', 'order_status',
].includes(column))

const keyToColumn = new Map<string, string>(fields.map(([column, key]) => [key as string, column as string]))
const fieldMetaByKey = new Map<string, (typeof fields)[number]>(fields.map((entry) => [entry[1] as string, entry]))

const insertColumns = fields.map(([column]) => column).join(', ')
const insertValues = fields.map(() => '?').join(', ')

const importInsertColumns = legacyImportFields.map(([column]) => column).join(', ')
const importInsertValues = legacyImportFields.map(() => '?').join(', ')
const importUpdateColumns = legacyImportFields.map(([column]) => `${column} = VALUES(${column})`).join(',\n      ')

const statusLabelToCode: Record<string, string> = {
  已登记: 'registered',
  采购中: 'purchasing',
  待到样: 'waiting_sample',
  已到样: 'received',
  测试中: 'testing',
  已寄出: 'shipped',
  已转订单: 'converted',
  已关闭: 'closed',
  异常: 'abnormal',
}

const FILE_PATH_KEYS = new Set(['datasheetPath', 'datasheetSanitizedPath', 'qcReportPath'])
const YES_NO_KEYS = new Set(['reqAppearance', 'reqChipSize', 'reqElectrical', 'reqAvalanche'])
const QC_RESULT_ENUM_KEYS = new Set(['resAppearance', 'resElectrical', 'resAvalanche'])

export function normalizeImportStatus(value: unknown): string | null {
  const valueText = text(value).replace(/\s+/g, '')
  if (!valueText) return null
  if (statusSet.has(valueText)) return valueText
  return statusLabelToCode[valueText] || null
}

function nullableText(value: unknown, maxLength: number): string | null {
  const valueText = text(value)
  if (!valueText) return null
  return valueText.slice(0, maxLength)
}

function dateText(value: unknown): string | null {
  const valueText = text(value)
  if (!valueText) return null
  const matched = valueText.match(/^(\d{4}-\d{1,2}-\d{1,2})/)
  if (!matched) writeFail('日期格式必须为 YYYY-MM-DD', 400)
  const date = matched[1].split('-').map(Number)
  const normalized = `${date[0]}-${String(date[1]).padStart(2, '0')}-${String(date[2]).padStart(2, '0')}`
  const parsed = new Date(`${normalized}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== normalized) {
    writeFail('日期格式不正确', 400)
  }
  return normalized
}

function validatePrivatePath(value: unknown): string | null {
  const raw = text(value).replaceAll('\\', '/')
  if (!raw) return null
  if (raw.includes('\0') || !raw.startsWith(`${PRIVATE_SAMPLE_SUBDIR}/`)) {
    writeFail('附件路径不合法', 400)
  }
  const segments = raw.split('/')
  if (segments.some((part) => !part || part === '.' || part === '..')) {
    writeFail('附件路径不合法', 400)
  }
  return raw.slice(0, 500)
}

function normalizeFieldValue(column: string, key: string, maxLength: number, raw: unknown): string | null {
  if (column.endsWith('_date')) return dateText(raw)
  if (FILE_PATH_KEYS.has(key)) return validatePrivatePath(raw)
  if (key === 'sampleSource') {
    const val = text(raw)
    if (!val) return null
    if (!SAMPLE_SOURCE_SET.has(val)) writeFail('样品来源必须为自产（inhouse）或外协（outsource）', 400)
    return val
  }
  if (YES_NO_KEYS.has(key)) {
    const val = text(raw).toUpperCase()
    if (!val) return null
    if (val !== 'YES' && val !== 'NO') writeFail('必检项配置必须为 YES 或 NO', 400)
    return val
  }
  if (QC_RESULT_ENUM_KEYS.has(key)) {
    const val = text(raw)
    if (!val) return null
    const lower = val.toLowerCase()
    if (lower === 'approval') return 'Approval'
    if (lower === 'ng') return 'NG'
    if (lower === 'na' || lower === 'n/a') return 'NA'
    writeFail('检测结果必须为 Approval / NG / NA', 400)
  }
  if (key === 'overallResult') {
    const val = text(raw)
    if (!val) return null
    const lower = val.toLowerCase()
    if (lower === 'pass') return 'Pass'
    if (lower === 'ng') return 'NG'
    writeFail('综合检测结果必须为 Pass 或 NG', 400)
  }
  return nullableText(raw, maxLength)
}

function displayName(session: AuthSession): string {
  return text(session.user.nickName) || session.userName
}

function requestId(event: H3Event, body: Record<string, unknown> = {}): string {
  return text(getHeader(event, 'idempotency-key')) || text(body.requestId) || randomUUID()
}

function payloadValues(body: Record<string, unknown>): unknown[] {
  return fields.map(([column, key, maxLength]) => normalizeFieldValue(column, key, maxLength, body[key]))
}

function todayStamp(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  return parts.replaceAll('-', '')
}

async function generateSampleNos(connection: PoolConnection, count: number): Promise<string[]> {
  const safeCount = Math.max(1, count)
  const prefix = `SMP-${todayStamp()}-`
  const [rows] = await connection.query<RowDataPacket[]>(mysqlQueryOptions(`
    SELECT sample_no FROM tk_sample_progress
    WHERE sample_no LIKE CONCAT(?, '%')
      AND sample_no REGEXP CONCAT('^', ?, '[0-9]+$')
    ORDER BY LENGTH(sample_no) DESC, sample_no DESC
    LIMIT 1
    FOR UPDATE
  `), [prefix, prefix])
  const last = String(rows?.[0]?.sample_no || '')
  const suffix = last.startsWith(prefix) ? last.slice(prefix.length) : ''
  const startSeq = /^\d+$/.test(suffix) ? Number(suffix) + 1 : 1
  return Array.from({ length: safeCount }, (_, idx) => `${prefix}${String(startSeq + idx).padStart(4, '0')}`)
}

async function generateSampleNo(connection: PoolConnection): Promise<string> {
  const [single] = await generateSampleNos(connection, 1)
  return single
}

function inferStatusOf(pick: (key: string) => unknown): string {
  if (String(pick('orderStatus') ?? '').trim().toUpperCase() === 'YES') return 'converted'
  if (text(pick('shippingStatus'))) return 'shipped'
  if (text(pick('testResult')) || text(pick('testOwner')) || text(pick('testQty'))) return 'testing'
  if (text(pick('actualDeliveryDate')) || text(pick('actualArrivalQty')) || text(pick('deliveryStatus'))) return 'received'
  if (text(pick('buyer')) || text(pick('supplierCode')) || text(pick('sampleDueDate'))) return 'purchasing'
  return 'registered'
}

function inferStatus(item: Record<string, unknown>): string {
  return inferStatusOf((key) => item[key])
}

function resolveCreateStatus(body: Record<string, unknown>): string {
  const raw = text(body.progressStatus)
  if (!raw || raw === 'registered') return inferStatus(body)
  if (!statusSet.has(raw)) writeFail('流程状态不符合规范', 400)
  return raw
}

function inferUpdateStatus(body: Record<string, unknown>, current: Record<string, unknown>): string {
  if (!Object.prototype.hasOwnProperty.call(body, 'progressStatus') || !text(body.progressStatus)) {
    return inferStatusOf((key) => {
      if (Object.prototype.hasOwnProperty.call(body, key)) return body[key]
      const column = keyToColumn.get(key)
      return column ? current?.[column] : undefined
    })
  }
  const raw = text(body.progressStatus)
  if (!statusSet.has(raw)) writeFail('流程状态不符合规范', 400)
  return raw
}

function mergedValue(body: Record<string, unknown>, current: Record<string, unknown>, key: string): unknown {
  if (Object.prototype.hasOwnProperty.call(body, key)) return body[key]
  const column = keyToColumn.get(key)
  return column ? current[column] : undefined
}

async function createRow(event: H3Event, session: AuthSession, connection: PoolConnection, rawBody: Record<string, unknown>, requestKey: string) {
  const scope = resolveSampleProgressScope(session)
  const body = stripDisallowedWriteFields(rawBody, scope)
  if (!text(body.partNo)) writeFail('CTK part NO 不能为空', 400)
  if (!text(body.quantity)) writeFail('数量不能为空', 400)

  const sampleNo = text(body.sampleNo) || await generateSampleNo(connection)
  const enrichedBody: Record<string, unknown> = { ...body, sampleNo }
  const values = payloadValues(enrichedBody)
  const status = resolveCreateStatus(enrichedBody)
  const onTime = computeOnTimeStatus({
    actualDeliveryDate: enrichedBody.actualDeliveryDate,
    expectedDeliveryDate: enrichedBody.expectedDeliveryDate,
    sampleRequiredDate: enrichedBody.sampleRequiredDate,
  })
  const workflowStage = text(enrichedBody.workflowStage)
  if (workflowStage && !WORKFLOW_STAGE_SET.has(workflowStage)) writeFail('流程阶段不符合规范', 400)
  const finalStage = workflowStage || 'sales_draft'

  const result: any = await connection.query(mysqlQueryOptions(`
    INSERT INTO tk_sample_progress
      (${insertColumns}, on_time_status, workflow_stage, round_no, progress_status, remark, created_by_id, created_by_name, updated_by_id, updated_by_name)
    VALUES (${insertValues}, ?, ?, 1, ?, ?, ?, ?, ?, ?)
  `), [...values, onTime, finalStage, status, nullableText(enrichedBody.remark, 1000), session.userId, displayName(session), session.userId, displayName(session)])

  const id = result[0]?.insertId
  await insertOperationLog(event, connection, session, '客户样品进度', 1, { id, sampleNo, requestId: requestKey })
  return apiSuccess({ id, sampleNo, status, workflowStage: finalStage, onTimeStatus: onTime }, '样品进度已新增')
}

async function updateRow(event: H3Event, session: AuthSession, connection: PoolConnection, rawBody: Record<string, unknown>, requestKey: string) {
  const scope = resolveSampleProgressScope(session)
  const id = text(rawBody.id)
  if (!/^\d+$/.test(id) || Number(id) <= 0) writeFail('样品进度ID不符合规范', 400)
  const body = stripDisallowedWriteFields(rawBody, scope)
  const [currentRows]: any = await connection.query(mysqlQueryOptions(
    'SELECT * FROM tk_sample_progress WHERE id = ? LIMIT 1',
  ), [Number(id)])
  const current = currentRows?.[0]
  if (!current) writeFail('样品进度记录不存在', 404)

  const sets: string[] = []
  const values: unknown[] = []
  for (const [column, key, maxLength] of fields) {
    if (!Object.prototype.hasOwnProperty.call(body, key)) continue
    sets.push(`${column} = ?`)
    values.push(normalizeFieldValue(column, key, maxLength, body[key]))
  }
  if (Object.prototype.hasOwnProperty.call(body, 'remark')) {
    sets.push('remark = ?')
    values.push(nullableText(body.remark, 1000))
  }
  if (Object.prototype.hasOwnProperty.call(body, 'workflowStage')) {
    const nextStage = text(body.workflowStage)
    if (nextStage && !WORKFLOW_STAGE_SET.has(nextStage)) writeFail('流程阶段不符合规范', 400)
    if (nextStage) {
      sets.push('workflow_stage = ?')
      values.push(nextStage)
    }
  }

  const onTime = computeOnTimeStatus({
    actualDeliveryDate: mergedValue(body, current, 'actualDeliveryDate'),
    expectedDeliveryDate: mergedValue(body, current, 'expectedDeliveryDate'),
    sampleRequiredDate: mergedValue(body, current, 'sampleRequiredDate'),
  })
  sets.push('on_time_status = ?')
  values.push(onTime)

  const status = inferUpdateStatus(body, current)
  sets.push('progress_status = ?')
  values.push(status)

  const result: any = await connection.query(mysqlQueryOptions(`
    UPDATE tk_sample_progress
    SET ${sets.join(',\n        ')},
        updated_by_id = ?, updated_by_name = ?, updated_at = NOW()
    WHERE id = ?
  `), [...values, session.userId, displayName(session), Number(id)])
  if (!affectedRows(result[0])) writeFail('样品进度记录不存在', 404)
  await insertOperationLog(event, connection, session, '客户样品进度', 2, { id: Number(id), requestId: requestKey })
  return apiSuccess({ status, onTimeStatus: onTime }, '样品进度已更新')
}

export async function addSampleProgress(event: H3Event) {
  const body = await bodyOf(event)
  return withIdempotentWriteSession(event, 'SampleProgressAdd', 'tk_custom:sampleProgress:add', requestId(event, body), body,
    (session, connection, claim) => createRow(event, session, connection, body, claim.requestId), '新增客户样品进度失败')
}

export async function batchAddSampleProgress(event: H3Event) {
  let body: Record<string, unknown>
  try {
    body = await bodyOf(event)
  } catch (error: any) {
    return apiError(error?.message || '请求参数不符合规范', 400)
  }

  const headerRaw = body.header && typeof body.header === 'object' && !Array.isArray(body.header)
    ? body.header as Record<string, unknown>
    : {}
  const itemsRaw = Array.isArray(body.items) ? body.items : []
  const submit = Boolean(body.submit)

  if (!itemsRaw.length) return apiError('请至少填写 1 行样品明细', 400)
  if (itemsRaw.length > MAX_BATCH_CREATE_ROWS) {
    return apiError(`单次最多批量创建 ${MAX_BATCH_CREATE_ROWS} 条样单，请分批提交`, 400)
  }

  let committed = false
  const notifyGroups: Array<{ role: SampleNotifyRole; target: SampleBatchNotifyTarget }> = []

  const response = await withIdempotentWriteSession(
    event,
    submit ? 'SampleProgressBatchSubmit' : 'SampleProgressBatchDraft',
    SAMPLE_PROGRESS_QUERY_PERMISSION,
    requestId(event, body),
    body,
    async (session, connection, claim) => {
      const scope = resolveSampleProgressScope(session)
      const canCreate = hasPermission(session, 'tk_custom:sampleProgress:add') || scope.isFull || scope.roles.sales
      if (!canCreate) writeFail('当前账号没有新建样单权限', 403)

      const header = stripDisallowedWriteFields(headerRaw, scope)
      const headerSourceRaw = text(header.sampleSource)
      const defaultSource: SampleSource = (SAMPLE_SOURCE_SET.has(headerSourceRaw) ? headerSourceRaw : 'outsource') as SampleSource
      const defaultSalesperson = text(header.salesperson) || displayName(session)
      const defaultOrderDate = dateText(header.sampleOrderDate) || new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date())

      type PreparedRow = {
        index: number
        source: SampleSource
        toStage: WorkflowStage
        legacyStatus: string
        onTime: string | null
        enriched: Record<string, unknown>
        remark: string | null
      }

      const prepared: PreparedRow[] = []
      for (let i = 0; i < itemsRaw.length; i += 1) {
        const rawItem = itemsRaw[i]
        if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
          writeFail(`第 ${i + 1} 行样品明细格式错误`, 400)
        }
        const item = stripDisallowedWriteFields(rawItem as Record<string, unknown>, scope)
        const merged: Record<string, unknown> = {
          ...header,
          ...item,
          salesperson: text(item.salesperson) || defaultSalesperson,
          sampleOrderDate: dateText(item.sampleOrderDate) || defaultOrderDate,
          sampleRequiredDate: dateText(item.sampleRequiredDate) || dateText(header.sampleRequiredDate),
          unit: text(item.unit) || text(header.unit) || 'PCS',
        }

        const itemSourceRaw = text(item.sampleSource) || defaultSource
        if (!SAMPLE_SOURCE_SET.has(itemSourceRaw)) {
          writeFail(`第 ${i + 1} 行样单来源仅支持 自产(inhouse) 或 外协(outsource)`, 400)
        }
        const source = itemSourceRaw as SampleSource
        merged.sampleSource = source

        const partNo = text(merged.partNo)
        const quantity = text(merged.quantity)
        const requiredDate = dateText(merged.sampleRequiredDate)
        if (!partNo) writeFail(`第 ${i + 1} 行 CTK part NO 不能为空`, 400)
        if (!quantity) writeFail(`第 ${i + 1} 行数量不能为空`, 400)
        if (submit && !requiredDate) writeFail(`第 ${i + 1} 行交期要求日期不能为空`, 400)

        const toStage: WorkflowStage = submit
          ? (source === 'inhouse' ? 'pending_merch' : 'pending_purchase')
          : 'sales_draft'
        const legacyStatus = submit
          ? (source === 'inhouse' ? 'waiting_sample' : 'purchasing')
          : resolveCreateStatus(merged)
        const onTime = computeOnTimeStatus({
          actualDeliveryDate: merged.actualDeliveryDate,
          expectedDeliveryDate: merged.expectedDeliveryDate,
          sampleRequiredDate: merged.sampleRequiredDate,
        })
        const remark = nullableText(item.remark ?? header.remark, 1000)

        prepared.push({ index: i, source, toStage, legacyStatus, onTime, enriched: merged, remark })
      }

      const sampleNos = await generateSampleNos(connection, prepared.length)
      const created: Array<{
        id: number
        sampleNo: string
        partNo: string
        sampleSource: SampleSource
        workflowStage: WorkflowStage
      }> = []

      const purchaseItems: SampleBatchNotifyItem[] = []
      const merchItems: SampleBatchNotifyItem[] = []

      for (let i = 0; i < prepared.length; i += 1) {
        const entry = prepared[i]
        const sampleNo = sampleNos[i]
        const enrichedBody: Record<string, unknown> = { ...entry.enriched, sampleNo }
        const values = payloadValues(enrichedBody)

        const result: any = await connection.query(mysqlQueryOptions(`
          INSERT INTO tk_sample_progress
            (${insertColumns}, on_time_status, workflow_stage, round_no, progress_status, remark, created_by_id, created_by_name, updated_by_id, updated_by_name)
          VALUES (${insertValues}, ?, ?, 1, ?, ?, ?, ?, ?, ?)
        `), [
          ...values,
          entry.onTime,
          entry.toStage,
          entry.legacyStatus,
          entry.remark,
          session.userId,
          displayName(session),
          session.userId,
          displayName(session),
        ])

        const id = Number(result[0]?.insertId || 0)
        created.push({
          id,
          sampleNo,
          partNo: text(enrichedBody.partNo),
          sampleSource: entry.source,
          workflowStage: entry.toStage,
        })

        if (submit && id > 0) {
          const [insertedRows] = await connection.query<RowDataPacket[]>(mysqlQueryOptions(
            `SELECT ${sampleProgressSelectColumns} FROM tk_sample_progress WHERE id = ? LIMIT 1`,
          ), [id])
          const snapshot = insertedRows[0] ? mapSampleProgressRow(insertedRows[0]) : enrichedBody
          await connection.query(mysqlQueryOptions(`
            INSERT INTO tk_sample_progress_round
              (sample_id, round_no, action, from_stage, to_stage, actor_id, actor_name, actor_role, snapshot_json, remark)
            VALUES (?, 1, 'submit', 'sales_draft', ?, ?, ?, ?, ?, ?)
          `), [
            id,
            entry.toStage,
            session.userId,
            displayName(session),
            scope.isFull ? 'admin' : 'sales',
            JSON.stringify(snapshot),
            entry.remark,
          ])

          const notifyItem: SampleBatchNotifyItem = {
            sampleId: id,
            sampleNo,
            partNo: text(enrichedBody.partNo) || null,
            packageName: text(enrichedBody.packageName) || null,
            quantity: text(enrichedBody.quantity) || null,
            unit: text(enrichedBody.unit) || null,
            sampleRequiredDate: dateText(enrichedBody.sampleRequiredDate),
          }
          if (entry.source === 'inhouse') merchItems.push(notifyItem)
          else purchaseItems.push(notifyItem)
        }
      }

      await insertOperationLog(event, connection, session, '客户样品进度批量新增', 1, {
        count: created.length,
        submit,
        sampleNos: created.map((item) => item.sampleNo),
        requestId: claim.requestId,
      })

      committed = true
      const operatorName = displayName(session)
      const sharedMeta = {
        customerName: text(header.customerName) || null,
        customerCode: text(header.customerCode) || null,
        salesperson: defaultSalesperson || null,
        createdByName: operatorName,
        operatorName,
        remark: nullableText(header.remark, 1000),
      }
      if (purchaseItems.length) {
        notifyGroups.push({
          role: 'purchase',
          target: {
            ...sharedMeta,
            title: '外协样品批量待采购处理',
            sampleSource: 'outsource',
            toStage: 'pending_purchase',
            items: purchaseItems,
          },
        })
      }
      if (merchItems.length) {
        notifyGroups.push({
          role: 'merch',
          target: {
            ...sharedMeta,
            title: '自产样品批量待跟单处理',
            sampleSource: 'inhouse',
            toStage: 'pending_merch',
            items: merchItems,
          },
        })
      }

      return apiSuccess({
        count: created.length,
        submit,
        items: created,
        notify: [] as SampleNotifyResult[],
      }, submit ? `已提交 ${created.length} 条样单并推送下一环节` : `已保存 ${created.length} 条样单草稿`)
    },
    '批量新增客户样品进度失败',
  )

  if (committed && notifyGroups.length && (response as any)?.code === 200) {
    const allNotify: SampleNotifyResult[] = []
    for (const group of notifyGroups) {
      const results = await sendSampleBatchNotify([group.role], group.target)
      allNotify.push(...results)
    }
    if ((response as any).data && typeof (response as any).data === 'object') {
      ;(response as any).data.notify = allNotify
    }
  }
  return response
}

export async function updateSampleProgress(event: H3Event) {
  const body = await bodyOf(event)
  return withIdempotentWriteSession(event, 'SampleProgressEdit', 'tk_custom:sampleProgress:edit', requestId(event, body), body,
    (session, connection, claim) => updateRow(event, session, connection, body, claim.requestId), '更新客户样品进度失败')
}

export async function deleteSampleProgress(event: H3Event) {
  const raw = getRouterParam(event, 'id')
    || getRouterParam(event, 'ids')
    || (event.context.params as any)?.id
    || (event.context.params as any)?.ids
    || event.path?.split('/').pop()?.split('?')[0]
    || ''
  const ids = idList(raw, '样品进度ID')
  const body = { ids }
  return withIdempotentWriteSession(event, 'SampleProgressDelete', 'tk_custom:sampleProgress:remove', requestId(event, body), body,
    async (session, connection, claim) => {
      const placeholders = ids.map(() => '?').join(', ')
      await connection.query(mysqlQueryOptions(`DELETE FROM tk_sample_progress_round WHERE sample_id IN (${placeholders})`), ids)
      const result: any = await connection.query(mysqlQueryOptions(`DELETE FROM tk_sample_progress WHERE id IN (${placeholders})`), ids)
      const count = affectedRows(result[0])
      if (!count) writeFail('样品进度记录不存在', 404)
      await insertOperationLog(event, connection, session, '客户样品进度', 3, { ids, requestId: claim.requestId })
      return apiSuccess(undefined, `已删除 ${count} 条样品进度记录`)
    }, '删除客户样品进度失败')
}

function buildNotifyPlan(
  action: WorkflowAction,
  sampleSource: SampleSource | null,
  reworkTarget: 'purchase' | 'qc' | null,
  row: Record<string, unknown>,
  toStage: WorkflowStage,
  roundNo: number,
  operatorName: string,
  remark: string | null,
  overallResult: 'Pass' | 'NG' | null,
  onTimeStatus: string | null,
): { roles: SampleNotifyRole[]; target: SampleNotifyTarget } | null {
  const base: Omit<SampleNotifyTarget, 'title'> = {
    sampleId: Number(row.id),
    sampleNo: row.sample_no ? String(row.sample_no) : null,
    sampleSource,
    partNo: row.part_no ? String(row.part_no) : null,
    packageName: row.package_name ? String(row.package_name) : null,
    quantity: row.quantity ? String(row.quantity) : null,
    customerName: row.customer_name ? String(row.customer_name) : null,
    customerCode: row.customer_code ? String(row.customer_code) : null,
    salesperson: row.salesperson ? String(row.salesperson) : null,
    createdByName: row.created_by_name ? String(row.created_by_name) : null,
    toStage,
    overallResult,
    onTimeStatus,
    roundNo,
    operatorName,
    remark,
  }
  switch (action) {
    case 'submit':
      return {
        roles: sampleSource === 'inhouse' ? ['merch'] : ['purchase'],
        target: { ...base, title: sampleSource === 'inhouse' ? '自产样品待跟单处理' : '外协样品待采购处理' },
      }
    case 'purchase_submit':
      return { roles: ['merch'], target: { ...base, title: '外协采购已提交，待跟单处理' } }
    case 'merch_submit':
      return { roles: ['qc'], target: { ...base, title: '样品已送检，待质检反馈' } }
    case 'qc_submit':
      return {
        roles: qcNotifyRoleTargets(sampleSource),
        target: { ...base, title: overallResult === 'Pass' ? '样品检测通过' : '样品检测NG，待返工' },
      }
    case 'rework':
      return {
        roles: reworkTarget === 'purchase' ? ['purchase'] : ['qc'],
        target: { ...base, title: reworkTarget === 'purchase' ? '样品NG返工（外协采购）' : '样品NG返工（重新送检）' },
      }
    case 'cancel':
      return { roles: ['sales', 'merch'], target: { ...base, title: '样品单已取消' } }
    default:
      return null
  }
}

export async function transitionSampleProgress(event: H3Event) {
  const rawId = text(getRouterParam(event, 'id'))
  if (!/^\d+$/.test(rawId) || Number(rawId) <= 0) return apiError('样品进度ID不符合规范', 400)
  const sampleId = Number(rawId)

  let body: Record<string, unknown>
  try {
    body = await bodyOf(event)
  } catch (error: any) {
    return apiError(error?.message || '请求参数不符合规范', 400)
  }

  const action = text(body.action) as WorkflowAction
  if (!WORKFLOW_ACTION_SET.has(action)) return apiError('不支持的流程操作', 400)
  const incomingFields = body.fields && typeof body.fields === 'object' && !Array.isArray(body.fields)
    ? body.fields as Record<string, unknown>
    : {}
  const reworkTargetRaw = text(body.reworkTarget)
  const reworkTarget = (reworkTargetRaw === 'purchase' || reworkTargetRaw === 'qc') ? reworkTargetRaw : null
  const remark = nullableText(body.remark ?? incomingFields.remark, 1000)

  let committed = false
  let notifyPlan: ReturnType<typeof buildNotifyPlan> = null

  const response = await withIdempotentWriteSession(
    event,
    `SampleProgressTransition_${action}`,
    SAMPLE_PROGRESS_QUERY_PERMISSION,
    requestId(event, { sampleId, ...body }),
    { sampleId, action, fields: incomingFields, reworkTarget, remark },
    async (session, connection, claim) => {
      const scope = resolveSampleProgressScope(session)
      const [rows] = await connection.query<RowDataPacket[]>(mysqlQueryOptions(
        'SELECT * FROM tk_sample_progress WHERE id = ? LIMIT 1 FOR UPDATE',
      ), [sampleId])
      const current = rows[0]
      if (!current) writeFail('样品进度记录不存在', 404)

      const fromStage = (WORKFLOW_STAGE_SET.has(String(current.workflow_stage || ''))
        ? String(current.workflow_stage)
        : 'sales_draft') as WorkflowStage
      const currentRoundNo = Math.max(1, Number(current.round_no || 1))

      // 按操作阶段白名单 + 当前用户可见性过滤可写字段
      const allowedSet = new Set(STAGE_ALLOWED_FIELDS[action])
      const sanitizedInput = stripDisallowedWriteFields(incomingFields, scope)
      const filteredInput: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(sanitizedInput)) {
        if (allowedSet.has(k)) filteredInput[k] = v
      }

      const rawSource = Object.prototype.hasOwnProperty.call(filteredInput, 'sampleSource')
        ? text(filteredInput.sampleSource)
        : text(current.sample_source)
      const sampleSource = (SAMPLE_SOURCE_SET.has(rawSource) ? rawSource : null) as SampleSource | null

      // 各阶段必填校验与自动计算
      if (action === 'submit') {
        const partNo = text(mergedValue(filteredInput, current, 'partNo'))
        const quantity = text(mergedValue(filteredInput, current, 'quantity'))
        const requiredDate = dateText(mergedValue(filteredInput, current, 'sampleRequiredDate'))
        if (!partNo) writeFail('CTK part NO 不能为空', 400)
        if (!quantity) writeFail('数量不能为空', 400)
        if (!requiredDate) writeFail('样品需求日不能为空', 400)
      }

      if (action === 'purchase_submit') {
        const supplierCode = text(mergedValue(filteredInput, current, 'supplierCode'))
        if (!supplierCode) writeFail('供应商代码不能为空', 400)
      }

      let computedOverall: 'Pass' | 'NG' | null = current.overall_result
        ? (String(current.overall_result) === 'Pass' ? 'Pass' : String(current.overall_result) === 'NG' ? 'NG' : null)
        : null

      if (action === 'qc_submit') {
        const autoOverall = computeOverallResult({
          reqAppearance: mergedValue(filteredInput, current, 'reqAppearance'),
          reqChipSize: mergedValue(filteredInput, current, 'reqChipSize'),
          reqElectrical: mergedValue(filteredInput, current, 'reqElectrical'),
          reqAvalanche: mergedValue(filteredInput, current, 'reqAvalanche'),
          resAppearance: mergedValue(filteredInput, current, 'resAppearance'),
          resChipSize: mergedValue(filteredInput, current, 'resChipSize'),
          resElectrical: mergedValue(filteredInput, current, 'resElectrical'),
          resAvalanche: mergedValue(filteredInput, current, 'resAvalanche'),
        })
        const explicitRaw = Object.prototype.hasOwnProperty.call(filteredInput, 'overallResult')
          ? normalizeFieldValue('overall_result', 'overallResult', 16, filteredInput.overallResult)
          : null
        if (explicitRaw) {
          if (explicitRaw !== autoOverall && !remark) {
            writeFail('手动覆盖综合检测结果时必须填写备注', 400)
          }
          computedOverall = explicitRaw as 'Pass' | 'NG'
        } else {
          computedOverall = autoOverall
        }
        filteredInput.overallResult = computedOverall
      }

      if (action === 'rework' && !remark) {
        writeFail('发起NG返工时必须填写返工原因备注', 400)
      }
      if (action === 'cancel' && fromStage !== 'sales_draft' && !remark) {
        writeFail('取消进行中的样品单时必须填写原因备注', 400)
      }

      const decision = resolveTransitionTarget({
        action,
        fromStage,
        sampleSource,
        overallResult: computedOverall,
        reworkTarget,
        currentRoundNo,
        scope,
      })
      if (!decision.ok) writeFail(decision.message, decision.statusCode)

      const sets: string[] = []
      const values: unknown[] = []
      for (const [key, rawVal] of Object.entries(filteredInput)) {
        if (key === 'remark') continue
        const meta = fieldMetaByKey.get(key)
        if (!meta) continue
        const [column, , maxLength] = meta
        sets.push(`${column} = ?`)
        values.push(normalizeFieldValue(column, key, maxLength, rawVal))
      }

      if (remark != null && (action === 'rework' || action === 'cancel' || Object.prototype.hasOwnProperty.call(filteredInput, 'remark') || Object.prototype.hasOwnProperty.call(body, 'remark'))) {
        sets.push('remark = ?')
        values.push(remark)
      }

      const onTime = computeOnTimeStatus({
        actualDeliveryDate: mergedValue(filteredInput, current, 'actualDeliveryDate'),
        expectedDeliveryDate: mergedValue(filteredInput, current, 'expectedDeliveryDate'),
        sampleRequiredDate: mergedValue(filteredInput, current, 'sampleRequiredDate'),
      })
      sets.push('on_time_status = ?', 'workflow_stage = ?', 'round_no = ?')
      values.push(onTime, decision.toStage, decision.roundNo)

      // 同步兼容旧 progress_status，保证老统计口径与看板一致
      let legacyStatus = String(current.progress_status || 'registered')
      if (action === 'submit') legacyStatus = sampleSource === 'inhouse' ? 'waiting_sample' : 'purchasing'
      else if (action === 'purchase_submit') legacyStatus = mergedValue(filteredInput, current, 'actualDeliveryDate') ? 'received' : 'waiting_sample'
      else if (action === 'merch_submit') legacyStatus = 'testing'
      else if (action === 'qc_submit') {
        legacyStatus = computedOverall === 'NG'
          ? 'abnormal'
          : (legacyStatus === 'converted' ? 'converted' : 'closed')
      } else if (action === 'rework') legacyStatus = reworkTarget === 'purchase' ? 'purchasing' : 'testing'
      else if (action === 'cancel') legacyStatus = 'closed'

      sets.push('progress_status = ?')
      values.push(legacyStatus)

      await connection.query(mysqlQueryOptions(`
        UPDATE tk_sample_progress
        SET ${sets.join(',\n            ')},
            updated_by_id = ?, updated_by_name = ?, updated_at = NOW()
        WHERE id = ?
      `), [...values, session.userId, displayName(session), sampleId])

      const [updatedRows] = await connection.query<RowDataPacket[]>(mysqlQueryOptions(
        `SELECT ${sampleProgressSelectColumns} FROM tk_sample_progress WHERE id = ? LIMIT 1`,
      ), [sampleId])
      const updated = updatedRows[0] || current
      const snapshot = mapSampleProgressRow(updated)

      await connection.query(mysqlQueryOptions(`
        INSERT INTO tk_sample_progress_round
          (sample_id, round_no, action, from_stage, to_stage, actor_id, actor_name, actor_role, snapshot_json, remark)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `), [
        sampleId,
        decision.roundNo,
        action,
        fromStage,
        decision.toStage,
        session.userId,
        displayName(session),
        decision.actorRole,
        JSON.stringify(snapshot),
        remark,
      ])

      await insertOperationLog(event, connection, session, '客户样品进度流转', 2, {
        id: sampleId,
        action,
        fromStage,
        toStage: decision.toStage,
        roundNo: decision.roundNo,
        requestId: claim.requestId,
      })

      committed = true
      notifyPlan = buildNotifyPlan(
        action,
        sampleSource,
        reworkTarget,
        updated,
        decision.toStage,
        decision.roundNo,
        displayName(session),
        remark,
        computedOverall,
        onTime,
      )

      return apiSuccess({
        workflowStage: decision.toStage,
        roundNo: decision.roundNo,
        onTimeStatus: onTime,
        overallResult: computedOverall,
        notify: [] as unknown[],
      }, '流程已流转')
    },
    '样品流程流转失败',
  )

  if (committed && notifyPlan && (response as any)?.code === 200) {
    const notifyResults = await sendSampleNotify(notifyPlan.roles, notifyPlan.target)
    if ((response as any).data && typeof (response as any).data === 'object') {
      ;(response as any).data.notify = notifyResults
    }
  }
  return response
}

function sanitizeUploadDisplayName(raw: unknown): string {
  const cleaned = basename(String(raw || 'file'))
    .replace(/[\r\n\0"\\]+/g, '_')
    .trim()
  return (cleaned || 'file').slice(0, 200)
}

function contentTypeForExtension(ext: string): string {
  const map: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.zip': 'application/zip',
    '.rar': 'application/vnd.rar',
    '.7z': 'application/x-7z-compressed',
  }
  return map[ext] || 'application/octet-stream'
}

function buildContentDisposition(filename: string): string {
  const safeName = sanitizeUploadDisplayName(filename)
  const asciiFallback = safeName.replace(/[^\x20-\x7e]+/g, '_').replace(/["\\;]/g, '_') || 'download'
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(safeName)}`
}

export async function uploadSampleProgressFile(event: H3Event) {
  const authenticated = await getAuthSession(event)
  if (!authenticated) {
    setResponseStatus(event, 401)
    return apiError('登录状态已过期', 401)
  }
  if (!hasPermission(authenticated.session, SAMPLE_PROGRESS_QUERY_PERMISSION)) {
    setResponseStatus(event, 403)
    return apiError('没有权限访问该接口', 403)
  }

  let parts: Awaited<ReturnType<typeof readMultipartFormData>>
  try {
    parts = await readMultipartFormData(event)
  } catch {
    return apiError('解析上传内容失败', 400)
  }
  const kindPart = parts?.find((part) => part.name === 'kind')
  const kindRaw = text(kindPart?.data ? Buffer.from(kindPart.data).toString('utf8') : '')
  if (!SAMPLE_FILE_KIND_SET.has(kindRaw)) {
    return apiError('附件类型必须为 datasheet / datasheet_sanitized / qc_report', 400)
  }
  const kind = kindRaw as SampleFileKind
  const scope = resolveSampleProgressScope(authenticated.session)
  if (!canUploadFileKind(scope, kind)) {
    setResponseStatus(event, 403)
    return apiError('当前角色无权上传该类型附件', 403)
  }

  const file = parts?.find((part) => part.name === 'file' && part.data?.length)
  if (!file?.data?.length) return apiError('请选择要上传的文件', 400)
  if (file.data.length > MAX_SAMPLE_FILE_BYTES) return apiError('附件大小不能超过 50MB', 400)

  const displayFilename = sanitizeUploadDisplayName(file.filename)
  const ext = extname(displayFilename).toLowerCase()
  if (!ALLOWED_FILE_EXTENSIONS.has(ext)) {
    return apiError('仅支持 .pdf/.doc/.docx/.xls/.xlsx/.png/.jpg/.jpeg/.webp/.zip/.rar/.7z 格式', 400)
  }

  const storedName = `${Date.now()}_${randomUUID().replaceAll('-', '')}${ext}`
  const relativePath = `${PRIVATE_SAMPLE_SUBDIR}/${storedName}`
  const profileRoot = resolve(getNitroServerConfig().profilePath)
  const privateDir = resolve(profileRoot, 'private', 'sample-progress')
  const target = resolve(profileRoot, relativePath)
  const relToPrivate = relative(privateDir, target)
  if (!relToPrivate || relToPrivate === '..' || relToPrivate.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) || isAbsolute(relToPrivate)) {
    return apiError('文件路径不符合规范', 400)
  }

  try {
    await mkdir(privateDir, { recursive: true })
    await writeFile(target, Buffer.from(file.data), { flag: 'wx' })
    return apiSuccess({ path: relativePath, name: displayFilename }, '附件上传成功')
  } catch (error) {
    console.error('[SampleProgressUpload] failed:', error instanceof Error ? error.message : 'unknown')
    return apiError('附件保存失败', 500)
  }
}

export async function downloadSampleProgressFile(event: H3Event) {
  const authenticated = await getAuthSession(event)
  if (!authenticated) {
    setResponseStatus(event, 401)
    return apiError('登录状态已过期', 401)
  }
  if (!hasPermission(authenticated.session, SAMPLE_PROGRESS_QUERY_PERMISSION)) {
    setResponseStatus(event, 403)
    return apiError('没有权限访问该接口', 403)
  }

  const rawId = text(getRouterParam(event, 'id'))
  if (!/^\d+$/.test(rawId) || Number(rawId) <= 0) {
    setResponseStatus(event, 400)
    return apiError('样品进度ID不符合规范', 400)
  }
  const kindRaw = text((getQuery(event) as Record<string, unknown>).kind)
  if (!SAMPLE_FILE_KIND_SET.has(kindRaw)) {
    setResponseStatus(event, 400)
    return apiError('附件类型必须为 datasheet / datasheet_sanitized / qc_report', 400)
  }
  const kind = kindRaw as SampleFileKind
  const scope = resolveSampleProgressScope(authenticated.session)
  if (kind === 'datasheet' && !scope.canViewCustomer) {
    setResponseStatus(event, 403)
    return apiError('无权下载原始规格书，请使用脱敏规格书', 403)
  }

  const columnMap: Record<SampleFileKind, [string, string]> = {
    datasheet: ['datasheet_path', 'datasheet_name'],
    datasheet_sanitized: ['datasheet_sanitized_path', 'datasheet_sanitized_name'],
    qc_report: ['qc_report_path', 'qc_report_name'],
  }
  const [pathCol, nameCol] = columnMap[kind]
  let rows: RowDataPacket[]
  try {
    ;[rows] = await getMysqlPool().query<RowDataPacket[]>(mysqlQueryOptions(
      `SELECT ${pathCol} AS file_path, ${nameCol} AS file_name FROM tk_sample_progress WHERE id = ? LIMIT 1`,
    ), [Number(rawId)])
  } catch (error) {
    console.error('[SampleProgressFile] query failed:', error instanceof Error ? error.message : 'unknown')
    setResponseStatus(event, 500)
    return apiError('读取附件信息失败', 500)
  }

  const row = rows[0]
  if (!row || !row.file_path) {
    setResponseStatus(event, 404)
    return apiError('附件不存在', 404)
  }

  const storedPath = String(row.file_path).replaceAll('\\', '/')
  if (storedPath.includes('\0') || storedPath.split('/').some((part) => !part || part === '.' || part === '..') || !storedPath.startsWith(`${PRIVATE_SAMPLE_SUBDIR}/`)) {
    setResponseStatus(event, 400)
    return apiError('附件路径不符合规范', 400)
  }

  const profileRoot = resolve(getNitroServerConfig().profilePath)
  const privateDir = resolve(profileRoot, 'private', 'sample-progress')
  const file = resolve(profileRoot, storedPath)
  const relToPrivate = relative(privateDir, file)
  if (!relToPrivate || relToPrivate === '..' || relToPrivate.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) || isAbsolute(relToPrivate)) {
    setResponseStatus(event, 400)
    return apiError('附件路径不符合规范', 400)
  }
  if (!existsSync(file)) {
    setResponseStatus(event, 404)
    return apiError('附件文件不存在', 404)
  }

  try {
    const stat = statSync(file)
    if (!stat.isFile()) {
      setResponseStatus(event, 404)
      return apiError('附件文件不存在', 404)
    }
    const displayFilename = String(row.file_name || basename(file))
    // 明确使用 attachment + content-encoding: identity 原样透传二进制流，
    // 防止代理压缩或浏览器内置预览器破坏绿盾透明加密文件头
    setHeader(event, 'content-type', contentTypeForExtension(extname(file).toLowerCase()))
    setHeader(event, 'content-length', stat.size)
    setHeader(event, 'content-encoding', 'identity')
    setHeader(event, 'content-disposition', buildContentDisposition(displayFilename))
    setHeader(event, 'x-content-type-options', 'nosniff')
    setHeader(event, 'cache-control', 'private, no-store')
    return sendStream(event, createReadStream(file))
  } catch {
    setResponseStatus(event, 404)
    return apiError('附件读取失败', 404)
  }
}

const headerToKey: Record<string, string> = {
  客户是否收样: 'customerReceived',
  业务员: 'salesperson',
  国家: 'country',
  城市: 'city',
  客户名称: 'customerName',
  客户类型: 'customerType',
  产品应用: 'productApplication',
  品牌要求: 'brandRequirement',
  等级需求: 'gradeRequirement',
  CTKpartNO: 'partNo',
  封装: 'packageName',
  数量: 'quantity',
  单位: 'unit',
  规格书: 'datasheet',
  样品下单日期: 'sampleOrderDate',
  样品需求日: 'sampleRequiredDate',
  采购员: 'buyer',
  '供应商代码(001)': 'supplierCode',
  芯片尺寸: 'chipSize',
  晶圆厂代码: 'waferFactoryCode',
  样品交期: 'sampleDueDate',
  跟单员: 'merchandiser',
  实际到样数量: 'actualArrivalQty',
  样品交付情况: 'deliveryStatus',
  实际交期: 'actualDeliveryDate',
  测样数量: 'testQty',
  留样数量: 'retainedQty',
  发走情况: 'shippingStatus',
  检测负责人: 'testOwner',
  '检测结果（与规格书比较）': 'testResult',
  '订单情况': 'orderStatus',
  '备注': 'remark',
  '流程状态': 'progressStatus',
}

function normalizedHeader(value: unknown): string {
  return text(value).replace(/\s+/g, '')
}

function cellText(value: unknown): string | null {
  if (value == null || String(value).trim() === '') return null
  return String(value).trim()
}

function excelDate(value: unknown): string | null {
  if (value == null || value === '') return null
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(Date.UTC(1899, 11, 30) + value * 86400000).toISOString().slice(0, 10)
  }
  const valueText = String(value).trim()
  const match = valueText.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/)
  if (!match) return null
  const normalized = `${match[1]}-${String(Number(match[2])).padStart(2, '0')}-${String(Number(match[3])).padStart(2, '0')}`
  const parsed = new Date(`${normalized}T00:00:00Z`)
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== normalized ? null : normalized
}

function parseImportRows(file: { filename?: string; data: Uint8Array }) {
  const XLSX = getXlsxSync()
  const workbook = XLSX.read(Buffer.from(file.data), { type: 'buffer', cellDates: false })
  const sheetName = workbook.SheetNames[0]
  if (!sheetName) writeFail('Excel 中没有可读取的工作表', 400)
  const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], { header: 1, defval: null, raw: true })
  const headerRowIndex = rows.findIndex((row) => row.some((cell) => normalizedHeader(cell) === 'CTKpartNO'))
  if (headerRowIndex < 0) writeFail('未找到 CTK part NO 表头，请使用客户样品进度表模板', 400)
  const headers = rows[headerRowIndex].map(normalizedHeader)
  const headerLabels = rows[headerRowIndex].map((cell) => String(cell ?? '').trim())
  const fileName = text(file.filename) || 'sample-progress.xlsx'
  const dateKeys = new Set(['sampleOrderDate', 'sampleRequiredDate', 'sampleDueDate', 'actualDeliveryDate'])
  const result: Array<{ item: Record<string, unknown>; sourceRow: number; sourceKey: string }> = []
  const warnings: string[] = []
  for (let index = headerRowIndex + 1; index < rows.length; index += 1) {
    const row = rows[index]
    const sourceRow = index + 1
    const item: Record<string, unknown> = {}
    headers.forEach((header, columnIndex) => {
      const key = headerToKey[header]
      if (!key) return
      const rawCell = row[columnIndex]
      if (dateKeys.has(key)) {
        if (rawCell == null || String(rawCell).trim() === '') {
          item[key] = null
        } else {
          const parsed = excelDate(rawCell)
          if (!parsed) warnings.push(`第${sourceRow}行「${headerLabels[columnIndex] || key}」日期格式无效，已置空`)
          item[key] = parsed
        }
        return
      }
      if (key === 'progressStatus') {
        item[key] = normalizeImportStatus(rawCell)
        return
      }
      item[key] = cellText(rawCell)
    })
    const hasBusinessData = ['customerName', 'partNo', 'quantity', 'salesperson', 'sampleOrderDate'].some((key) => text(item[key]))
    if (!hasBusinessData) continue
    result.push({ item, sourceRow, sourceKey: `${fileName.slice(0, 170)}:${sourceRow}` })
  }
  return { fileName, result, warnings }
}

export async function importSampleProgress(event: H3Event) {
  const files = await readMultipartFormData(event)
  const file = files?.find((part) => part.name === 'file' && part.data?.length)
  if (!file?.data) writeFail('请选择客户样品进度 Excel 文件', 400)
  if (file.data.length > 20 * 1024 * 1024) writeFail('Excel 文件不能超过 20MB', 400)
  const parsed = parseImportRows({ filename: file.filename, data: file.data })
  if (!parsed.result.length) writeFail('Excel 中没有可导入的样品明细', 400)

  return withWriteSession(event, 'SampleProgressImport', 'tk_custom:sampleProgress:import', async (session, connection) => {
    let processed = 0
    for (const row of parsed.result) {
      const item = row.item
      const values = legacyImportFields.map(([column, key, maxLength]) => column.endsWith('_date')
        ? excelDate(item[key])
        : nullableText(item[key], maxLength))
      const status = (item.progressStatus as string) || inferStatus(item)
      if (!statusSet.has(status)) writeFail(`第${row.sourceRow}行流程状态不符合规范`, 400)
      const onTime = computeOnTimeStatus({
        actualDeliveryDate: item.actualDeliveryDate,
        sampleRequiredDate: item.sampleRequiredDate,
      })
      await connection.query(mysqlQueryOptions(`
        INSERT INTO tk_sample_progress
          (${importInsertColumns}, on_time_status, progress_status, remark, source_file, source_row, source_key, created_by_id, created_by_name, updated_by_id, updated_by_name)
        VALUES (${importInsertValues}, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          ${importUpdateColumns}, on_time_status = VALUES(on_time_status), progress_status = VALUES(progress_status), remark = VALUES(remark), source_file = VALUES(source_file), source_row = VALUES(source_row),
          updated_by_id = VALUES(updated_by_id), updated_by_name = VALUES(updated_by_name), updated_at = NOW()
      `), [...values, onTime, status, nullableText(item.remark, 1000), parsed.fileName.slice(0, 255), row.sourceRow, row.sourceKey.slice(0, 200), session.userId, displayName(session), session.userId, displayName(session)])
      processed += 1
    }
    await insertOperationLog(event, connection, session, '客户样品进度', 1, { sourceFile: parsed.fileName, rows: processed })
    const warningText = parsed.warnings.length ? `；${parsed.warnings.length} 处日期格式无效已置空：${parsed.warnings.slice(0, 5).join('，')}${parsed.warnings.length > 5 ? '…' : ''}` : ''
    return apiSuccess({ rows: processed, sourceFile: parsed.fileName, warnings: parsed.warnings }, `已导入 ${processed} 条样品进度记录${warningText}`)
  }, '导入客户样品进度失败')
}
