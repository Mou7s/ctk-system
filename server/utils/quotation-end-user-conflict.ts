import { getQuery, type H3Event } from 'h3'
import type { Pool, RowDataPacket } from 'mysql2/promise'
import {
  buildEndUserCorpusStats,
  evaluateQuotationEndUserConflict,
  extractEndUserMatchProfile,
} from '@ctk-system/shared'
import { canViewAllQuotations, QUOTATION_PERMISSIONS } from './quotation'
import { hasPermission } from './auth'
import { mysqlQueryOptions } from './mysql'
import { queryText, withReadSession } from './read'
import { apiError, apiSuccess } from './response'

export type EndUserConflictLevel = 'HIGH' | 'SUSPECTED'
export type EndUserConflictHighestLevel = EndUserConflictLevel | 'NONE'
export type EndUserConflictMatchType = 'EXACT' | 'CORE_TOKEN' | 'FUZZY'

export interface EndUserConflictItem {
  id: number
  quoteNo: string
  endUser: string
  salespersonId: number
  salespersonName: string
  quoteDate: string | null
  status: string
  statusLabel: string
  level: EndUserConflictLevel
  matchType: EndUserConflictMatchType
  score: number
  matchedTokens: string[]
  reason: string
}

export interface MaskedEndUserConflictItem {
  endUser: string
  salespersonName: string
  level: EndUserConflictLevel
  matchType: EndUserConflictMatchType
  matchedTokens: string[]
  reason: string
}

interface IndexedQuotationEndUser {
  id: number
  quoteNo: string
  endUser: string
  salespersonId: number
  salespersonName: string
  quoteDate: string | null
  status: string
  profile: ReturnType<typeof extractEndUserMatchProfile>
}

interface ConflictIndexCacheEntry {
  generation: number
  expiresAt: number
  entries: IndexedQuotationEndUser[]
  corpusStats: ReturnType<typeof buildEndUserCorpusStats>
}

const INDEX_CACHE_TTL_MS = 5 * 60 * 1000
const LEVEL_WEIGHT: Record<EndUserConflictLevel, number> = {
  HIGH: 2,
  SUSPECTED: 1,
}

const STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿',
  PENDING_PRE_REVIEW: '待初审',
  PENDING_INITIAL: '待二审',
  PENDING_SECOND: '待三审',
  PENDING_FINAL: '待终审',
  RETURNED: '已退回',
  APPROVED: '已通过',
  RETURNED_TO_INITIAL: '已退回',
  RETURNED_TO_SECOND: '已退回',
}

let cacheGeneration = 0
const indexCache = new WeakMap<Pool, ConflictIndexCacheEntry>()

/**
 * 主动清空终端客户冲突索引缓存（外贸报价单变更后调用）。
 * - 不传参数时通过递增 generation 使所有 pool 缓存立即失效
 * - 传入指定 pool 时同时移除该实例缓存
 */
export function invalidateEndUserConflictIndex(pool?: Pool): void {
  cacheGeneration += 1
  if (pool) {
    indexCache.delete(pool)
  }
}

function isMockQueryReset(pool: Pool): boolean {
  const queryFn = (pool as unknown as { query?: { mock?: { calls?: unknown[] } } })?.query
  return Boolean(queryFn?.mock && Array.isArray(queryFn.mock.calls) && queryFn.mock.calls.length === 0)
}

async function getConflictIndexCache(pool: Pool): Promise<ConflictIndexCacheEntry> {
  const now = Date.now()
  const cached = indexCache.get(pool)
  if (
    cached
    && cached.generation === cacheGeneration
    && cached.expiresAt > now
    && !isMockQueryReset(pool)
  ) {
    return cached
  }

  const [rows] = await pool.query<RowDataPacket[]>(
    mysqlQueryOptions(`
      SELECT
        q.id,
        q.quote_no AS quoteNo,
        TRIM(COALESCE(q.end_user, '')) AS headerEndUser,
        CASE
          WHEN TRIM(COALESCE(q.end_user, '')) <> '' THEN ''
          ELSE COALESCE((
            SELECT TRIM(l.end_user)
            FROM tk_quotation_line l
            WHERE l.quotation_id = q.id AND TRIM(COALESCE(l.end_user, '')) <> ''
            ORDER BY l.line_no ASC, l.id ASC
            LIMIT 1
          ), '')
        END AS lineEndUser,
        q.salesperson_id AS salespersonId,
        q.salesperson_name AS salespersonName,
        DATE_FORMAT(COALESCE(q.quote_date, q.create_time), '%Y-%m-%d') AS quoteDate,
        q.status
      FROM tk_quotation q
      WHERE q.business_type = 'FOREIGN'
        AND q.status NOT IN ('DELETED', 'DRAFT')
        AND (
          TRIM(COALESCE(q.end_user, '')) <> ''
          OR EXISTS (
            SELECT 1 FROM tk_quotation_line l2
            WHERE l2.quotation_id = q.id AND TRIM(COALESCE(l2.end_user, '')) <> ''
          )
        )
      ORDER BY COALESCE(q.update_time, q.create_time) DESC, q.id DESC
    `),
  )

  const entries: IndexedQuotationEndUser[] = []
  const profiles: Array<ReturnType<typeof extractEndUserMatchProfile>> = []

  for (const row of Array.isArray(rows) ? rows : []) {
    const candidateEndUser = String(row.headerEndUser || row.lineEndUser || '').trim()
    if (!candidateEndUser) continue
    const profile = extractEndUserMatchProfile(candidateEndUser)
    if (!profile.valid) continue
    entries.push({
      id: Number(row.id),
      quoteNo: String(row.quoteNo || ''),
      endUser: candidateEndUser,
      salespersonId: Number(row.salespersonId),
      salespersonName: String(row.salespersonName || ''),
      quoteDate: row.quoteDate ? String(row.quoteDate) : null,
      status: String(row.status || ''),
      profile,
    })
    profiles.push(profile)
  }

  const corpusStats = buildEndUserCorpusStats(profiles)

  const entry: ConflictIndexCacheEntry = {
    generation: cacheGeneration,
    expiresAt: now + INDEX_CACHE_TTL_MS,
    entries,
    corpusStats,
  }
  indexCache.set(pool, entry)
  return entry
}

/**
 * 查询某一个外贸终端客户是否与其他业务员的历史报价单存在冲突。
 * - 只比对外贸报价单（business_type = 'FOREIGN'）
 * - 排除已删除（DELETED）与未提交草稿（DRAFT）
 * - 排除当前业务员本人（salespersonId !== targetSalespersonId）与当前正在编辑/查看的单据（id !== excludeId）
 * - 基于历史语料动态 IDF 评分自动识别冲突
 * - 结果按 HIGH 在前、score 降序排列
 */
export async function findQuotationEndUserConflicts(
  pool: Pool,
  endUser: string,
  targetSalespersonId: number,
  excludeId = 0,
): Promise<EndUserConflictItem[]> {
  const inputProfile = extractEndUserMatchProfile(endUser)
  if (!inputProfile.valid || !Number.isSafeInteger(targetSalespersonId) || targetSalespersonId <= 0) {
    return []
  }

  const cache = await getConflictIndexCache(pool)
  const conflicts: Array<{ item: EndUserConflictItem; order: number }> = []

  for (let index = 0; index < cache.entries.length; index += 1) {
    const candidate = cache.entries[index]
    if (candidate.salespersonId === targetSalespersonId || candidate.id === excludeId) {
      continue
    }

    const evaluated = evaluateQuotationEndUserConflict(inputProfile, candidate.profile, cache.corpusStats)
    if (!evaluated.matched || evaluated.level === 'NONE' || evaluated.matchType === 'NONE') {
      continue
    }

    conflicts.push({
      order: index,
      item: {
        id: candidate.id,
        quoteNo: candidate.quoteNo,
        endUser: candidate.endUser,
        salespersonId: candidate.salespersonId,
        salespersonName: candidate.salespersonName,
        quoteDate: candidate.quoteDate,
        status: candidate.status,
        statusLabel: STATUS_LABELS[candidate.status] || candidate.status,
        level: evaluated.level,
        matchType: evaluated.matchType,
        score: evaluated.score,
        matchedTokens: evaluated.matchedTokens,
        reason: evaluated.reason,
      },
    })
  }

  conflicts.sort((a, b) => {
    const levelDiff = LEVEL_WEIGHT[b.item.level] - LEVEL_WEIGHT[a.item.level]
    if (levelDiff !== 0) return levelDiff
    const scoreDiff = b.item.score - a.item.score
    if (scoreDiff !== 0) return scoreDiff
    return a.order - b.order
  })

  return conflicts.map((entry) => entry.item)
}

export function extractConflictHighestLevel(conflicts: EndUserConflictItem[]): EndUserConflictHighestLevel {
  if (!conflicts.length) return 'NONE'
  return conflicts.some((item) => item.level === 'HIGH') ? 'HIGH' : 'SUSPECTED'
}

export function extractConflictSalespersons(conflicts: EndUserConflictItem[]): string[] {
  const seen = new Set<string>()
  const names: string[] = []
  for (const item of conflicts) {
    const name = String(item.salespersonName || '').trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    names.push(name)
  }
  return names
}

/**
 * 脱敏冲突条目：供普通业务员查看命中依据，严禁暴露 id / quoteNo / quoteDate / status / salespersonId。
 */
export function toMaskedEndUserConflictItems(conflicts: EndUserConflictItem[]): MaskedEndUserConflictItem[] {
  return conflicts.map((item) => ({
    endUser: item.endUser,
    salespersonName: item.salespersonName,
    level: item.level,
    matchType: item.matchType,
    matchedTokens: Array.isArray(item.matchedTokens) ? [...item.matchedTokens] : [],
    reason: item.reason,
  }))
}

/**
 * HTTP 处理：前端录入或上传 Excel 时实时检查终端客户冲突。
 * - 普通业务员视角：返回 hasConflict、conflictCount、highestLevel、matchedEndUsers、conflictSalespersons、items（脱敏命中依据）、isNoiseInput
 * - 审核人/管理员视角（canViewAllQuotations）：额外返回完整 conflicts 列表（含业务员、单号、状态、日期、分值与依据）
 */
export function checkQuotationEndUserConflict(event: H3Event) {
  return withReadSession(event, 'QuotationEndUserConflict', async (session, pool) => {
    if (
      !hasPermission(session, QUOTATION_PERMISSIONS.list)
      && !hasPermission(session, QUOTATION_PERMISSIONS.upload)
    ) {
      return apiError('没有报价单访问权限', 403)
    }

    const query = getQuery(event) as Record<string, unknown>
    const endUser = queryText(query.endUser)
    const excludeId = Number(query.excludeId || query.id || 0)
    if (!Number.isSafeInteger(excludeId) || excludeId < 0) {
      return apiError('报价单ID不符合规范', 400)
    }

    const inputProfile = extractEndUserMatchProfile(endUser)
    const isNoiseInput = Boolean(endUser && inputProfile.isNoise)

    let targetSalespersonId = session.userId
    if (excludeId > 0) {
      const [headers] = await pool.query<RowDataPacket[]>(
        mysqlQueryOptions('SELECT salesperson_id FROM tk_quotation WHERE id = ? AND business_type = ? LIMIT 1'),
        [excludeId, 'FOREIGN'],
      )
      if (headers[0]?.salesperson_id) {
        targetSalespersonId = Number(headers[0].salesperson_id)
      }
    }

    const conflicts = inputProfile.valid
      ? await findQuotationEndUserConflicts(pool, endUser, targetSalespersonId, excludeId)
      : []
    const matchedEndUsers = Array.from(new Set(conflicts.map((item) => item.endUser)))
    const conflictSalespersons = extractConflictSalespersons(conflicts)
    const highestLevel = extractConflictHighestLevel(conflicts)
    const items = toMaskedEndUserConflictItems(conflicts)
    const canViewAll = canViewAllQuotations(session, 'FOREIGN')

    return apiSuccess({
      hasConflict: conflicts.length > 0,
      conflictCount: conflicts.length,
      highestLevel,
      matchedEndUsers,
      conflictSalespersons,
      items,
      conflicts: canViewAll ? conflicts : [],
      isNoiseInput,
    })
  }, '终端客户冲突检测失败，请稍后重试')
}
