export type QuotationDiffBusinessType = 'FOREIGN' | 'DOMESTIC'

export interface QuotationFieldChange {
  field: string
  label: string
  oldValue: string
  newValue: string
  isPrice?: boolean
  delta?: number | null
  deltaPct?: number | null
}

export interface QuotationLineChange {
  lineNo: number
  ctkMpn: string
  type: 'added' | 'removed' | 'modified'
  hasPriceChange: boolean
  fields: QuotationFieldChange[]
}

export interface QuotationRevisionInput {
  id: number | string
  stage?: string | null
  action?: string | null
  comment_text?: string | null
  snapshot_json?: string | null
  operator_id?: number | string | null
  operator_name?: string | null
  create_time?: unknown
}

export interface QuotationLinePricePoint {
  revisionId: number
  round: number
  stage: string
  stageLabel: string
  action: string
  actionLabel: string
  operatorName: string
  createTime: string | null
  priceRmb: number | null
  priceUsd: number | null
  deltaRmb: number | null
  deltaPct: number | null
  isInitial: boolean
}

export interface QuotationRevisionDiffItem {
  id: number
  round: number
  stage: string
  stageLabel: string
  action: string
  actionLabel: string
  comment: string
  operatorId: number | null
  operatorName: string
  createTime: string | null
  isInitial: boolean
  lineCount: number
  changeCount: number
  hasPriceChange: boolean
  summary: string
  headerChanges: QuotationFieldChange[]
  lineChanges: QuotationLineChange[]
}

export interface QuotationDiffResult {
  revisions: QuotationRevisionDiffItem[]
  priceTrails: Record<number, QuotationLinePricePoint[]>
  stagePriceChanged: Record<string, boolean>
  stageDataChanged: Record<string, boolean>
}

const ACTION_LABELS_FOREIGN: Record<string, string> = {
  UPLOAD: '上传报价单',
  DRAFT_SAVE: '保存报价单草稿',
  SUBMIT_INITIAL: '提交初审',
  APPROVE_PRE_REVIEW: '初审通过并提交二审',
  APPROVE_INITIAL: '二审通过并提交三审',
  APPROVE_INITIAL_TO_FINAL: '二审通过并提交终审',
  APPROVE_SECOND: '三审通过并提交终审',
  RETURN_BY_PRE_REVIEW: '初审退回业务员',
  RETURN_BY_INITIAL: '二审退回业务员',
  RETURN_BY_SECOND: '三审退回业务员',
  RETURN_BY_FINAL: '终审退回业务员',
  APPROVE_FINAL: '终审通过',
  UNDO_PRE_REVIEW: '撤销初审通过',
  UNDO_INITIAL: '撤销二审通过',
  UNDO_SECOND: '撤销三审通过',
  UNDO_FINAL: '撤销终审通过',
  WITHDRAW_TO_DRAFT: '撤回为草稿',
  RESUBMIT_FINAL: '退回后再次提交终审',
  RETURN_TO_INITIAL: '退回初审',
  RETURN_TO_SECOND: '退回二审',
}

const ACTION_LABELS_DOMESTIC: Record<string, string> = {
  UPLOAD: '上传报价单',
  DRAFT_SAVE: '保存报价单草稿',
  SUBMIT_INITIAL: '提交初审',
  APPROVE_INITIAL: '初审通过并提交二审',
  APPROVE_INITIAL_TO_FINAL: '初审通过并提交终审',
  APPROVE_SECOND: '二审通过并提交终审',
  RETURN_BY_INITIAL: '初审退回业务员',
  RETURN_BY_SECOND: '二审退回业务员',
  RETURN_BY_FINAL: '终审退回业务员',
  APPROVE_FINAL: '终审通过',
  UNDO_INITIAL: '撤销初审通过',
  UNDO_SECOND: '撤销二审通过',
  UNDO_FINAL: '撤销终审通过',
  WITHDRAW_TO_DRAFT: '撤回为草稿',
  RESUBMIT_FINAL: '退回后再次提交终审',
  RETURN_TO_INITIAL: '退回初审',
  RETURN_TO_SECOND: '退回二审',
}

export function quotationStageLabel(stage: unknown, businessType: QuotationDiffBusinessType = 'FOREIGN'): string {
  const key = String(stage || '').toUpperCase()
  if (businessType === 'DOMESTIC') {
    return ({
      SALES: '业务员',
      SYSTEM: '业务员',
      INITIAL: '初审',
      SECOND: '二审',
      FINAL: '终审',
    } as Record<string, string>)[key] || key || '未知'
  }
  return ({
    SALES: '业务员',
    SYSTEM: '业务员',
    PRE: '初审',
    INITIAL: '二审',
    SECOND: '三审',
    FINAL: '终审',
  } as Record<string, string>)[key] || key || '未知'
}

export function quotationActionLabel(action: unknown, businessType: QuotationDiffBusinessType = 'FOREIGN'): string {
  const key = String(action || '')
  const map = businessType === 'DOMESTIC' ? ACTION_LABELS_DOMESTIC : ACTION_LABELS_FOREIGN
  return map[key] || key || ''
}

interface FieldSpec {
  key: string
  label: string
  numeric?: boolean
}

const HEADER_FIELDS: FieldSpec[] = [
  { key: 'customerName', label: '客户名称' },
  { key: 'endUser', label: '终端客户' },
  { key: 'country', label: '国家' },
  { key: 'city', label: '城市' },
  { key: 'customerStyle', label: '客户性质' },
  { key: 'rate', label: '基准汇率', numeric: true },
  { key: 'quoteDate', label: '报价日期' },
  { key: 'deliveryTerms', label: '贸易条款' },
  { key: 'validity', label: '有效期' },
  { key: 'paymentTerm', label: '付款方式' },
  { key: 'contactText', label: '联系人' },
  { key: 'customerApplication', label: '客户应用' },
  { key: 'customerAddress', label: '客户地址' },
  { key: 'customerPhone', label: '客户电话' },
]

const LINE_FIELDS: FieldSpec[] = [
  { key: 'ctkMpn', label: 'CTK型号' },
  { key: 'materialCode', label: 'ERP物料编码' },
  { key: 'customerMaterialName', label: '客户物料名称' },
  { key: 'packageName', label: '封装' },
  { key: 'qty', label: '数量', numeric: true },
  { key: 'unit', label: '单位' },
  { key: 'minPackCount', label: '最小包装数', numeric: true },
  { key: 'dieSize', label: '芯片尺寸' },
  { key: 'spqReel', label: 'SPQ/盘' },
  { key: 'manufacturer', label: '品牌' },
  { key: 'manufacturerMpn', label: '友商型号' },
  { key: 'customerTargetPriceRmb', label: '客户目标价', numeric: true },
  { key: 'leadTime', label: '交期' },
  { key: 'application', label: '应用' },
  { key: 'remark', label: '备注' },
]

function parseSnapshot(raw: unknown): { header: Record<string, any> | null; lines: Record<string, any>[] } | null {
  if (raw == null || raw === '') return null
  if (typeof raw === 'object') {
    const obj = raw as Record<string, any>
    return {
      header: obj.header && typeof obj.header === 'object' ? obj.header : null,
      lines: Array.isArray(obj.lines) ? obj.lines : [],
    }
  }
  try {
    const parsed = JSON.parse(String(raw))
    if (!parsed || typeof parsed !== 'object') return null
    return {
      header: parsed.header && typeof parsed.header === 'object' ? parsed.header : null,
      lines: Array.isArray(parsed.lines) ? parsed.lines : [],
    }
  } catch {
    return null
  }
}

function toFiniteNumber(value: unknown): number | null {
  if (value == null || value === '') return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

function normalizeText(value: unknown): string {
  if (value == null) return ''
  return String(value).trim()
}

function valuesEqual(a: unknown, b: unknown, numeric = false): boolean {
  if (numeric) {
    const na = toFiniteNumber(a)
    const nb = toFiniteNumber(b)
    if (na == null && nb == null) return true
    if (na == null || nb == null) return false
    return Math.abs(na - nb) < 1e-6
  }
  return normalizeText(a) === normalizeText(b)
}

function formatValue(value: unknown, numeric = false): string {
  if (numeric) {
    const num = toFiniteNumber(value)
    if (num == null) return ''
    return String(Number(num.toFixed(6)))
  }
  return normalizeText(value)
}

function formatPrice(value: number | null, businessType: QuotationDiffBusinessType): string {
  if (value == null || !Number.isFinite(value)) return ''
  if (businessType === 'DOMESTIC') {
    return String(Number(value.toFixed(5)))
  }
  return value.toFixed(2)
}

function effectivePriceRmb(line: Record<string, any> | null | undefined): number | null {
  if (!line) return null
  return toFiniteNumber(line.finalPriceRmb)
    ?? toFiniteNumber(line.initialPriceRmb)
    ?? toFiniteNumber(line.originalPriceRmb)
}

function effectivePriceUsd(line: Record<string, any> | null | undefined): number | null {
  if (!line) return null
  return toFiniteNumber(line.finalPriceUsd)
    ?? toFiniteNumber(line.initialPriceUsd)
    ?? toFiniteNumber(line.originalPriceUsd)
}

function roundTo(value: number, digits = 4): number {
  const factor = 10 ** digits
  return Math.round((value + Number.EPSILON) * factor) / factor
}

function formatDateTime(value: unknown): string | null {
  if (value == null || value === '') return null
  if (typeof value === 'string') return value.includes('T') ? value.slice(0, 19).replace('T', ' ') : value
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return String(value)
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`
}

function diffHeaders(
  prevHeader: Record<string, any> | null,
  currHeader: Record<string, any> | null,
): QuotationFieldChange[] {
  if (!prevHeader || !currHeader) return []
  const changes: QuotationFieldChange[] = []
  for (const spec of HEADER_FIELDS) {
    const oldRaw = prevHeader[spec.key]
    const newRaw = currHeader[spec.key]
    if (valuesEqual(oldRaw, newRaw, spec.numeric)) continue
    changes.push({
      field: spec.key,
      label: spec.label,
      oldValue: formatValue(oldRaw, spec.numeric),
      newValue: formatValue(newRaw, spec.numeric),
    })
  }
  return changes
}

function diffLines(
  prevLines: Record<string, any>[],
  currLines: Record<string, any>[],
  businessType: QuotationDiffBusinessType,
): QuotationLineChange[] {
  const prevByNo = new Map<number, Record<string, any>>()
  const currByNo = new Map<number, Record<string, any>>()
  for (const line of prevLines) {
    const no = Number(line.lineNo)
    if (Number.isFinite(no)) prevByNo.set(no, line)
  }
  for (const line of currLines) {
    const no = Number(line.lineNo)
    if (Number.isFinite(no)) currByNo.set(no, line)
  }

  const allLineNos = Array.from(new Set([...prevByNo.keys(), ...currByNo.keys()])).sort((a, b) => a - b)
  const changes: QuotationLineChange[] = []
  const rmbLabel = businessType === 'DOMESTIC' ? '含税单价(元/PCS)' : '单价(RMB/千只)'
  const usdLabel = '单价(USD/千只)'

  for (const lineNo of allLineNos) {
    const prev = prevByNo.get(lineNo)
    const curr = currByNo.get(lineNo)
    if (!prev && curr) {
      const price = effectivePriceRmb(curr)
      changes.push({
        lineNo,
        ctkMpn: normalizeText(curr.ctkMpn || curr.customerMaterialName || curr.manufacturerMpn) || `第${lineNo}行`,
        type: 'added',
        hasPriceChange: price != null,
        fields: price != null
          ? [{ field: 'effectivePriceRmb', label: rmbLabel, oldValue: '', newValue: formatPrice(price, businessType), isPrice: true }]
          : [],
      })
      continue
    }
    if (prev && !curr) {
      const price = effectivePriceRmb(prev)
      changes.push({
        lineNo,
        ctkMpn: normalizeText(prev.ctkMpn || prev.customerMaterialName || prev.manufacturerMpn) || `第${lineNo}行`,
        type: 'removed',
        hasPriceChange: price != null,
        fields: price != null
          ? [{ field: 'effectivePriceRmb', label: rmbLabel, oldValue: formatPrice(price, businessType), newValue: '', isPrice: true }]
          : [],
      })
      continue
    }
    if (!prev || !curr) continue

    const fields: QuotationFieldChange[] = []
    let hasPriceChange = false

    const prevRmb = effectivePriceRmb(prev)
    const currRmb = effectivePriceRmb(curr)
    if (!valuesEqual(prevRmb, currRmb, true)) {
      hasPriceChange = true
      const delta = prevRmb != null && currRmb != null ? roundTo(currRmb - prevRmb, 5) : null
      const deltaPct = prevRmb != null && currRmb != null && Math.abs(prevRmb) > 1e-9
        ? roundTo(((currRmb - prevRmb) / prevRmb) * 100, 2)
        : null
      fields.push({
        field: 'effectivePriceRmb',
        label: rmbLabel,
        oldValue: formatPrice(prevRmb, businessType),
        newValue: formatPrice(currRmb, businessType),
        isPrice: true,
        delta,
        deltaPct,
      })
    }

    if (businessType === 'FOREIGN') {
      const prevUsd = effectivePriceUsd(prev)
      const currUsd = effectivePriceUsd(curr)
      if (!valuesEqual(prevUsd, currUsd, true)) {
        hasPriceChange = true
        const delta = prevUsd != null && currUsd != null ? roundTo(currUsd - prevUsd, 4) : null
        const deltaPct = prevUsd != null && currUsd != null && Math.abs(prevUsd) > 1e-9
          ? roundTo(((currUsd - prevUsd) / prevUsd) * 100, 2)
          : null
        fields.push({
          field: 'effectivePriceUsd',
          label: usdLabel,
          oldValue: formatPrice(prevUsd, businessType),
          newValue: formatPrice(currUsd, businessType),
          isPrice: true,
          delta,
          deltaPct,
        })
      }
    }

    for (const spec of LINE_FIELDS) {
      if (businessType === 'DOMESTIC' && spec.key === 'customerTargetPriceRmb') continue
      const oldRaw = prev[spec.key]
      const newRaw = curr[spec.key]
      if (valuesEqual(oldRaw, newRaw, spec.numeric)) continue
      fields.push({
        field: spec.key,
        label: spec.label,
        oldValue: formatValue(oldRaw, spec.numeric),
        newValue: formatValue(newRaw, spec.numeric),
      })
    }

    if (fields.length) {
      changes.push({
        lineNo,
        ctkMpn: normalizeText(curr.ctkMpn || prev.ctkMpn || curr.customerMaterialName || curr.manufacturerMpn) || `第${lineNo}行`,
        type: 'modified',
        hasPriceChange,
        fields,
      })
    }
  }

  return changes
}

function buildSummary(
  isInitial: boolean,
  lineCount: number,
  action: string,
  headerChanges: QuotationFieldChange[],
  lineChanges: QuotationLineChange[],
): string {
  if (isInitial) {
    return lineCount > 0 ? `初始录入，共 ${lineCount} 项产品` : '初始创建报价单'
  }
  const parts: string[] = []
  const priceLines = lineChanges.filter((item) => item.type === 'modified' && item.hasPriceChange).length
  const addedLines = lineChanges.filter((item) => item.type === 'added').length
  const removedLines = lineChanges.filter((item) => item.type === 'removed').length
  const otherModifiedLines = lineChanges.filter((item) => item.type === 'modified' && !item.hasPriceChange).length

  if (priceLines > 0) parts.push(`调整 ${priceLines} 项单价`)
  if (addedLines > 0) parts.push(`新增 ${addedLines} 行`)
  if (removedLines > 0) parts.push(`删除 ${removedLines} 行`)
  if (otherModifiedLines > 0) parts.push(`修改 ${otherModifiedLines} 行明细`)
  if (headerChanges.length > 0) {
    const names = headerChanges.slice(0, 2).map((c) => c.label).join('、')
    parts.push(headerChanges.length > 2 ? `变更${names}等 ${headerChanges.length} 项抬头` : `变更${names}`)
  }

  if (parts.length > 0) return parts.join('，')
  if (action.startsWith('RETURN_')) return '退回修改（未改价）'
  if (action === 'APPROVE_FINAL') return '终审确认通过（无改动）'
  if (action.startsWith('APPROVE_')) return '核对通过（无改动）'
  if (action === 'WITHDRAW_TO_DRAFT') return '撤回草稿（无字段变动）'
  if (action.startsWith('UNDO_')) return '已撤销通过并恢复原数据'
  return '无字段改动'
}

export function buildQuotationRevisionDiffs(
  rows: QuotationRevisionInput[],
  businessType: QuotationDiffBusinessType = 'FOREIGN',
): QuotationDiffResult {
  const revisions: QuotationRevisionDiffItem[] = []
  const priceTrails: Record<number, QuotationLinePricePoint[]> = {}
  const stagePriceChanged: Record<string, boolean> = {}
  const stageDataChanged: Record<string, boolean> = {}

  let round = 0
  let prevSnapshot: { header: Record<string, any> | null; lines: Record<string, any>[] } | null = null

  rows.forEach((row, index) => {
    const action = String(row.action || '')
    const stage = String(row.stage || '').toUpperCase()
    if (action === 'SUBMIT_INITIAL' || action === 'UPLOAD') round += 1
    const currRound = Math.max(round, 1)
    const currSnapshot = parseSnapshot(row.snapshot_json)
    const isInitial = index === 0 && (prevSnapshot == null)
    const lineCount = currSnapshot?.lines.length ?? 0

    const headerChanges = !isInitial && prevSnapshot && currSnapshot
      ? diffHeaders(prevSnapshot.header, currSnapshot.header)
      : []
    const lineChanges = !isInitial && prevSnapshot && currSnapshot
      ? diffLines(prevSnapshot.lines, currSnapshot.lines, businessType)
      : []

    const changeCount = headerChanges.length + lineChanges.length
    const hasPriceChange = lineChanges.some((item) => item.hasPriceChange)

    const createTime = formatDateTime(row.create_time)
    const stageLabel = quotationStageLabel(stage, businessType)
    const actionLabel = quotationActionLabel(action, businessType)
    const operatorName = String(row.operator_name || '')
    const operatorId = row.operator_id == null ? null : Number(row.operator_id)

    if (changeCount > 0) stageDataChanged[stage] = true
    if (hasPriceChange) stagePriceChanged[stage] = true

    if (currSnapshot) {
      for (const line of currSnapshot.lines) {
        const lineNo = Number(line.lineNo)
        if (!Number.isFinite(lineNo)) continue
        const priceRmb = effectivePriceRmb(line)
        const priceUsd = businessType === 'FOREIGN' ? effectivePriceUsd(line) : null
        if (priceRmb == null) continue

        if (!priceTrails[lineNo]) {
          priceTrails[lineNo] = [{
            revisionId: Number(row.id),
            round: currRound,
            stage,
            stageLabel,
            action,
            actionLabel,
            operatorName,
            createTime,
            priceRmb,
            priceUsd,
            deltaRmb: null,
            deltaPct: null,
            isInitial: true,
          }]
        } else {
          const last = priceTrails[lineNo][priceTrails[lineNo].length - 1]
          if (last && !valuesEqual(last.priceRmb, priceRmb, true)) {
            const deltaRmb = last.priceRmb != null ? roundTo(priceRmb - last.priceRmb, 5) : null
            const deltaPct = last.priceRmb != null && Math.abs(last.priceRmb) > 1e-9
              ? roundTo(((priceRmb - last.priceRmb) / last.priceRmb) * 100, 2)
              : null
            priceTrails[lineNo].push({
              revisionId: Number(row.id),
              round: currRound,
              stage,
              stageLabel,
              action,
              actionLabel,
              operatorName,
              createTime,
              priceRmb,
              priceUsd,
              deltaRmb,
              deltaPct,
              isInitial: false,
            })
          }
        }
      }
      prevSnapshot = currSnapshot
    }

    revisions.push({
      id: Number(row.id),
      round: currRound,
      stage,
      stageLabel,
      action,
      actionLabel,
      comment: String(row.comment_text || ''),
      operatorId: Number.isFinite(operatorId as number) ? operatorId : null,
      operatorName,
      createTime,
      isInitial,
      lineCount,
      changeCount,
      hasPriceChange,
      summary: buildSummary(isInitial, lineCount, action, headerChanges, lineChanges),
      headerChanges,
      lineChanges,
    })
  })

  return {
    revisions,
    priceTrails,
    stagePriceChanged,
    stageDataChanged,
  }
}
