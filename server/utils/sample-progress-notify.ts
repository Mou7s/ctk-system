import { getMysqlPool, mysqlQueryOptions } from './mysql'
import { errorMessage } from './response'
import {
  onTimeStatusLabel,
  sampleSourceLabel,
  workflowStageLabel,
  type SampleSource,
} from './sample-progress-policy'

export type SampleNotifyRole = 'purchase' | 'merch' | 'qc' | 'sales'

export interface SampleNotifyTarget {
  sampleId: number
  sampleNo?: string | null
  sampleSource?: SampleSource | string | null
  partNo?: string | null
  packageName?: string | null
  quantity?: string | null
  customerName?: string | null
  customerCode?: string | null
  salesperson?: string | null
  createdByName?: string | null
  toStage?: string | null
  overallResult?: string | null
  onTimeStatus?: string | null
  roundNo?: number | null
  operatorName?: string | null
  remark?: string | null
  title: string
}

export interface SampleBatchNotifyItem {
  sampleId: number
  sampleNo?: string | null
  partNo?: string | null
  packageName?: string | null
  quantity?: string | null
  unit?: string | null
  sampleRequiredDate?: string | null
}

export interface SampleBatchNotifyTarget {
  title: string
  sampleSource?: SampleSource | string | null
  customerName?: string | null
  customerCode?: string | null
  salesperson?: string | null
  createdByName?: string | null
  toStage?: string | null
  operatorName?: string | null
  remark?: string | null
  items: SampleBatchNotifyItem[]
}

export interface SampleNotifyResult {
  status: 'sent' | 'failed' | 'skipped'
  role: SampleNotifyRole
  recipients: string[]
  message?: string
}

const CONFIG_KEYS = [
  'wx.work.corpId',
  'wx.work.corpSecret',
  'wx.work.agentId',
  'tk.sampleProgress.notify.purchase',
  'tk.sampleProgress.notify.merch',
  'tk.sampleProgress.notify.qc',
  'tk.sampleProgress.notify.sales',
] as const

const ROLE_CONFIG_KEYS: Record<SampleNotifyRole, string> = {
  purchase: 'tk.sampleProgress.notify.purchase',
  merch: 'tk.sampleProgress.notify.merch',
  qc: 'tk.sampleProgress.notify.qc',
  sales: 'tk.sampleProgress.notify.sales',
}

const ROLE_LABELS: Record<SampleNotifyRole, string> = {
  purchase: '外协采购',
  merch: '跟单员',
  qc: '质检',
  sales: '业务员',
}

type TokenState = { token: string; expiresAt: number }

const globalState = globalThis as typeof globalThis & {
  __sampleProgressNotifyWecomToken?: TokenState
}

const SEND_TIMEOUT_MS = 10_000

function nowText(): string {
  const now = new Date()
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`
}

async function readConfigValues(): Promise<Map<string, string>> {
  const [rows] = await getMysqlPool().query<{ config_key: string; config_value: string }[]>(
    mysqlQueryOptions(`SELECT config_key, config_value FROM sys_config WHERE config_key IN (${CONFIG_KEYS.map(() => '?').join(', ')})`),
    [...CONFIG_KEYS],
  )
  return new Map(rows.map((row) => [String(row.config_key), String(row.config_value || '').trim()]))
}

async function resolveUserIds(tokens: string[]): Promise<string[]> {
  if (!tokens.length) return []
  const placeholders = tokens.map(() => '?').join(', ')
  const [rows] = await getMysqlPool().query<{ userid: string; name: string }[]>(
    mysqlQueryOptions(`
      SELECT userid, name FROM wxuser
      WHERE status = 'active'
        AND (userid IN (${placeholders}) OR name IN (${placeholders}))
    `),
    [...tokens, ...tokens],
  )
  const byUserId = new Map(rows.map((row) => [String(row.userid), String(row.userid)]))
  const byName = new Map(rows.map((row) => [String(row.name), String(row.userid)]))
  return [...new Set(tokens.flatMap((token) => {
    const resolved = byUserId.get(token) || byName.get(token)
    return resolved ? [resolved] : []
  }))]
}

async function fetchJson(url: string, init: RequestInit, timeoutMs = SEND_TIMEOUT_MS): Promise<any> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    const body = await response.json().catch(() => null)
    if (!response.ok) throw new Error(`企业微信 HTTP ${response.status}`)
    return body
  } finally {
    clearTimeout(timer)
  }
}

async function getAccessToken(corpId: string, corpSecret: string): Promise<string> {
  const current = globalState.__sampleProgressNotifyWecomToken
  if (current && current.expiresAt > Date.now() + 60_000) return current.token
  const body = await fetchJson(
    `https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=${encodeURIComponent(corpId)}&corpsecret=${encodeURIComponent(corpSecret)}`,
    { method: 'GET' },
  )
  if (Number(body?.errcode || 0) !== 0 || !body?.access_token) {
    throw new Error(`企业微信获取令牌失败(${body?.errcode || '-'}): ${body?.errmsg || '无返回'}`)
  }
  const expiresIn = Math.max(60, Number(body.expires_in || 7200))
  globalState.__sampleProgressNotifyWecomToken = { token: String(body.access_token), expiresAt: Date.now() + expiresIn * 1000 }
  return String(body.access_token)
}

async function sendMarkdown(
  corpId: string,
  corpSecret: string,
  agentId: number,
  userId: string,
  content: string,
): Promise<void> {
  const token = await getAccessToken(corpId, corpSecret)
  const body = await fetchJson(`https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=${encodeURIComponent(token)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      touser: userId,
      toparty: '',
      totag: '',
      msgtype: 'markdown',
      agentid: agentId,
      markdown: { content },
      enable_id_trans: 0,
      enable_duplicate_check: 0,
    }),
  })
  if (Number(body?.errcode || 0) !== 0) {
    throw new Error(`发送给 ${userId} 失败(${body?.errcode || '-'}): ${body?.errmsg || '无返回'}`)
  }
}

/**
 * 构建样品进度企微提醒文案。
 * 安全硬约束：面向 purchase 与 qc 的消息严禁包含 customerName 或 customerCode。
 */
export function buildSampleNotifyMessage(role: SampleNotifyRole, target: SampleNotifyTarget): string {
  const redactCustomer = role === 'purchase' || role === 'qc'
  const lines = [
    `【${target.title}】`,
    `单号：${target.sampleNo || `#${target.sampleId}`}`,
  ]
  const sourceText = sampleSourceLabel(target.sampleSource)
  if (sourceText) lines.push(`来源：${sourceText}`)
  if (!redactCustomer) {
    if (target.customerCode) lines.push(`客户编号：${target.customerCode}`)
    if (target.customerName) lines.push(`客户名称：${target.customerName}`)
  }
  lines.push(`料号：${target.partNo || '-'}`)
  if (target.packageName) lines.push(`封装：${target.packageName}`)
  if (target.quantity) lines.push(`数量：${target.quantity}`)
  if (target.toStage) lines.push(`当前阶段：${workflowStageLabel(target.toStage)}`)
  if (target.roundNo != null) lines.push(`轮次：第 ${target.roundNo} 轮`)
  if (target.overallResult) lines.push(`综合结果：${target.overallResult}`)
  const onTimeLabel = onTimeStatusLabel(target.onTimeStatus)
  if (onTimeLabel) lines.push(`准时状态：${onTimeLabel}`)
  if (target.operatorName) lines.push(`操作人：${target.operatorName}`)
  if (target.remark) lines.push(`备注：${String(target.remark).trim()}`)
  lines.push(`时间：${nowText()}`)
  lines.push('请登录 ctk-system → 客户样品进度 处理。')
  return lines.join('\n')
}

export function collectNotifyTokens(
  role: SampleNotifyRole,
  target: Pick<SampleNotifyTarget, 'salesperson' | 'createdByName'>,
  rawConfigValue: string,
): string[] {
  const splitTokens = (raw?: string | null) => String(raw || '')
    .split(/[,|;，；、/]/)
    .map((item) => item.trim())
    .filter(Boolean)

  const configTokens = splitTokens(rawConfigValue)
  if (role !== 'sales') return [...new Set(configTokens)]

  const salesTokens = splitTokens(target.salesperson)
  const ownerTokens = salesTokens.length ? salesTokens : splitTokens(target.createdByName)
  return [...new Set([...ownerTokens, ...configTokens])]
}

/**
 * 发送样品进度提醒到指定角色列表。任何错误均捕获并返回 failed/skipped，绝不抛错或回滚业务写入。
 */
export async function sendSampleNotify(
  roles: SampleNotifyRole[],
  target: SampleNotifyTarget,
): Promise<SampleNotifyResult[]> {
  const uniqueRoles = [...new Set(roles)]
  if (!uniqueRoles.length) return []

  let config: Map<string, string>
  try {
    config = await readConfigValues()
  } catch (error) {
    const message = errorMessage(error, '读取样品通知配置失败')
    console.error('[SampleProgressNotify] config load failed:', message)
    return uniqueRoles.map((role) => ({ status: 'failed', role, recipients: [], message }))
  }

  const corpId = config.get('wx.work.corpId') || ''
  const corpSecret = config.get('wx.work.corpSecret') || ''
  const agentId = Number(config.get('wx.work.agentId') || 0)

  const results: SampleNotifyResult[] = []
  for (const role of uniqueRoles) {
    try {
      const rawRecipients = config.get(ROLE_CONFIG_KEYS[role]) || ''
      const tokens = collectNotifyTokens(role, target, rawRecipients)
      const recipients = await resolveUserIds(tokens)
      if (!corpId || !corpSecret || !agentId) {
        results.push({ status: 'skipped', role, recipients, message: '企业微信应用配置不完整（sys_config wx.work.*）' })
        continue
      }
      if (!recipients.length) {
        results.push({
          status: 'skipped',
          role,
          recipients,
          message: role === 'sales'
            ? '单据业务员为空或未匹配到在职wxuser，且未配置抄送人'
            : `未配置${ROLE_LABELS[role]}提醒接收人或未匹配有效wxuser`,
        })
        continue
      }

      const content = buildSampleNotifyMessage(role, target)
      const failed: string[] = []
      for (const userId of recipients) {
        try {
          await sendMarkdown(corpId, corpSecret, agentId, userId, content)
        } catch (error) {
          failed.push(errorMessage(error, '发送失败'))
        }
      }
      if (failed.length) {
        console.error(`[SampleProgressNotify:${role}]`, failed.join('；'))
        results.push({ status: 'failed', role, recipients, message: failed.join('；') })
      } else {
        results.push({ status: 'sent', role, recipients })
      }
    } catch (error) {
      const message = errorMessage(error, '企业微信提醒发送失败')
      console.error(`[SampleProgressNotify:${role}]`, message)
      results.push({ status: 'failed', role, recipients: [], message })
    }
  }
  return results
}

/**
 * 构建批量提交样品进度的汇总企微提醒文案。
 * 安全硬约束：面向 purchase 与 qc 的消息严禁包含 customerName 或 customerCode。
 */
export function buildSampleBatchNotifyMessage(role: SampleNotifyRole, target: SampleBatchNotifyTarget): string {
  const redactCustomer = role === 'purchase' || role === 'qc'
  const items = Array.isArray(target.items) ? target.items : []
  const lines = [
    `【${target.title}】`,
    `批量数量：共 ${items.length} 条样单`,
  ]
  const sourceText = sampleSourceLabel(target.sampleSource)
  if (sourceText) lines.push(`来源：${sourceText}`)
  if (!redactCustomer) {
    if (target.customerCode) lines.push(`客户编号：${target.customerCode}`)
    if (target.customerName) lines.push(`客户名称：${target.customerName}`)
  }
  if (target.toStage) lines.push(`当前阶段：${workflowStageLabel(target.toStage)}`)

  const previewLimit = 10
  const previewItems = items.slice(0, previewLimit)
  if (previewItems.length) {
    lines.push('样品明细：')
    previewItems.forEach((item, idx) => {
      const no = item.sampleNo || `#${item.sampleId}`
      const part = item.partNo || '-'
      const pkg = item.packageName ? ` / ${item.packageName}` : ''
      const qty = item.quantity ? ` × ${item.quantity}${item.unit ? ` ${item.unit}` : ''}` : ''
      const reqDate = item.sampleRequiredDate ? `（交期 ${item.sampleRequiredDate}）` : ''
      lines.push(`${idx + 1}. ${no}｜${part}${pkg}${qty}${reqDate}`)
    })
    if (items.length > previewLimit) {
      lines.push(`… 其余 ${items.length - previewLimit} 条请登录后查看`)
    }
  }

  if (target.operatorName) lines.push(`操作人：${target.operatorName}`)
  if (target.remark) lines.push(`备注：${String(target.remark).trim()}`)
  lines.push(`时间：${nowText()}`)
  lines.push('请登录 ctk-system → 客户样品进度 处理。')
  return lines.join('\n')
}

/**
 * 批量提交汇总发送企微提醒，避免同批多条样单刷屏。任何错误均捕获不抛错。
 */
export async function sendSampleBatchNotify(
  roles: SampleNotifyRole[],
  target: SampleBatchNotifyTarget,
): Promise<SampleNotifyResult[]> {
  const uniqueRoles = [...new Set(roles)]
  if (!uniqueRoles.length || !target.items?.length) return []

  let config: Map<string, string>
  try {
    config = await readConfigValues()
  } catch (error) {
    const message = errorMessage(error, '读取样品通知配置失败')
    console.error('[SampleProgressBatchNotify] config load failed:', message)
    return uniqueRoles.map((role) => ({ status: 'failed', role, recipients: [], message }))
  }

  const corpId = config.get('wx.work.corpId') || ''
  const corpSecret = config.get('wx.work.corpSecret') || ''
  const agentId = Number(config.get('wx.work.agentId') || 0)

  const results: SampleNotifyResult[] = []
  for (const role of uniqueRoles) {
    try {
      const rawRecipients = config.get(ROLE_CONFIG_KEYS[role]) || ''
      const tokens = collectNotifyTokens(role, target, rawRecipients)
      const recipients = await resolveUserIds(tokens)
      if (!corpId || !corpSecret || !agentId) {
        results.push({ status: 'skipped', role, recipients, message: '企业微信应用配置不完整（sys_config wx.work.*）' })
        continue
      }
      if (!recipients.length) {
        results.push({
          status: 'skipped',
          role,
          recipients,
          message: role === 'sales'
            ? '单据业务员为空或未匹配到在职wxuser，且未配置抄送人'
            : `未配置${ROLE_LABELS[role]}提醒接收人或未匹配有效wxuser`,
        })
        continue
      }

      const content = buildSampleBatchNotifyMessage(role, target)
      const failed: string[] = []
      for (const userId of recipients) {
        try {
          await sendMarkdown(corpId, corpSecret, agentId, userId, content)
        } catch (error) {
          failed.push(errorMessage(error, '发送失败'))
        }
      }
      if (failed.length) {
        console.error(`[SampleProgressBatchNotify:${role}]`, failed.join('；'))
        results.push({ status: 'failed', role, recipients, message: failed.join('；') })
      } else {
        results.push({ status: 'sent', role, recipients })
      }
    } catch (error) {
      const message = errorMessage(error, '企业微信提醒发送失败')
      console.error(`[SampleProgressBatchNotify:${role}]`, message)
      results.push({ status: 'failed', role, recipients: [], message })
    }
  }
  return results
}
