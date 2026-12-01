import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildEndUserCorpusStats,
  evaluateQuotationEndUserConflict,
  extractEndUserMatchProfile,
  isQuotationEndUserConflict,
} from '@ctk-system/shared'

const state = vi.hoisted(() => ({
  query: {},
  authenticated: {
    token: 'test-token',
    session: {
      userId: 7,
      deptId: 1,
      userName: 'salesA',
      user: { userId: 7, userName: 'salesA', nickName: '业务员甲' },
      roles: [],
      permissions: ['tk_custom:quotation:upload'],
    },
  },
  permission: true,
  rows: [],
  pool: { query: vi.fn() },
}))

vi.mock('h3', () => ({
  getQuery: vi.fn(() => state.query),
  getRouterParam: vi.fn(() => undefined),
  getHeader: vi.fn(() => undefined),
  setHeader: vi.fn(),
  readBody: vi.fn(async () => ({})),
  readMultipartFormData: vi.fn(async () => []),
}))

vi.mock('../../server/utils/auth.ts', () => ({
  getAuthSession: vi.fn(async () => state.authenticated),
  hasPermission: vi.fn((session, permission) => {
    if (!state.permission) return false
    return Array.isArray(session?.permissions) && session.permissions.includes(permission)
  }),
}))

vi.mock('../../server/utils/mysql.ts', () => ({
  getMysqlPool: vi.fn(() => state.pool),
  mysqlQueryOptions: vi.fn((sql) => ({ sql })),
}))

vi.mock('../../server/utils/redis.ts', () => ({
  getGarnet: vi.fn(() => ({ get: vi.fn(), set: vi.fn(), del: vi.fn() })),
  getCache: vi.fn(() => ({ get: vi.fn(), set: vi.fn(), del: vi.fn() })),
}))

describe('外贸报价单终端客户冲突匹配规则与接口', () => {
  describe('共享算法层：预处理、分词、评分与分级', () => {
    it('忽略备货、库存、EMS、中文噪声模式等通用词，标记 isNoise 且不产生误报', () => {
      const noiseList = [
        '',
        '备货',
        '库存备货',
        '常备库存，系统价格，给大家做历史价格参考',
        '客户备库存',
        '备库存',
        '未说明',
        '客户不透露',
        '不透露',
        '无终端客户',
        '照明类客户',
        '印度国客户',
        'EMS',
        '品牌商',
        '终端',
        '政府',
        '出自己品牌',
        '用于价格审核',
        'N/A',
        'TBD',
      ]
      for (const item of noiseList) {
        const profile = extractEndUserMatchProfile(item)
        expect(profile.valid, `「${item}」应当被识别为无效/噪音词`).toBe(false)
        if (item.trim()) {
          expect(profile.isNoise, `非空噪声「${item}」应标记 isNoise=true`).toBe(true)
        } else {
          expect(profile.isNoise).toBe(false)
        }
      }
      expect(isQuotationEndUserConflict('备货', '库存备货')).toBe(false)
      expect(isQuotationEndUserConflict('EMS', 'EMS')).toBe(false)
      expect(isQuotationEndUserConflict('客户X-未说明', '未说明')).toBe(false)
      expect(isQuotationEndUserConflict('ABC Electronics India Pvt Ltd', 'XYZ Electronics India Pvt Ltd')).toBe(false)
    })

    it('不需要输入全称即可识别同一终端客户（既有 15 组正例全通过）', () => {
      const positivePairs = [
        ['VVDN', 'Vvdn Technologies Private Limited'],
        ['TYRI', 'TYRI INTELLIGENT  LIGHTING SOLUTIONS'],
        ['ACCORD', 'Accord Power Conversion Pvt Ltd.'],
        ['IFB', 'IFB Industries'],
        ['Axiom', 'Axiom Energy Conversion Private Limited'],
        ['HERO', 'Hero MotoCorp'],
        ['Eternity', 'Ergen ， Eternity Green'],
        ['electrowynk industries', 'Eagle Electric/ ELECTROWYNK'],
        ['ILJIN ELECTRONICS (I) Pvt. Ltd.', 'ILJIN ELECTRONICS INDIA PVT LTD'],
        ['Ei EMS India Pvt. Ltd', 'Ei EMS India Pvt. Ltd.,'],
        ['INTERCODE', 'INTERCODE-未告知'],
        ['INTERCODE', 'INTERCODE（无终端客户）'],
        ['Binary', 'BINARY-备货'],
        ['SINGOD', 'SINGODIA ELECTRONICS (P) LTD.'],
        ['汉胜', '汉胜未来科技'],
      ]

      for (const [a, b] of positivePairs) {
        expect(isQuotationEndUserConflict(a, b), `「${a}」与「${b}」应当判定为冲突`).toBe(true)
        expect(isQuotationEndUserConflict(b, a), `「${b}」与「${a}」应当判定为冲突`).toBe(true)
      }
    })

    it('ELECTRO 与 ELECTROWYNK 等行业词反例严格判定为 NONE，避免子串/前缀误报', () => {
      const res1 = evaluateQuotationEndUserConflict(
        'Lightronics Electro Components Private Limited',
        'Eagle Electric/ ELECTROWYNK',
      )
      expect(res1.matched).toBe(false)
      expect(res1.level).toBe('NONE')
      expect(res1.matchType).toBe('NONE')

      const res2 = evaluateQuotationEndUserConflict(
        'Lightronics Electro Components Private Limited',
        'electrowynk industries',
      )
      expect(res2.matched).toBe(false)
      expect(res2.level).toBe('NONE')
      expect(res2.matchType).toBe('NONE')
    })

    it('2 字母受控主商号（如 JC）双主位精确命中 HIGH，且不触发前缀或非首位误报', () => {
      const hit = evaluateQuotationEndUserConflict('JC ELETRONICA LTDA', 'JC Ecomponents Pvt Ltd')
      expect(hit.matched).toBe(true)
      expect(hit.level).toBe('HIGH')
      expect(hit.matchType).toBe('CORE_TOKEN')
      expect(hit.matchedTokens).toContain('JC')

      // 2 字母主商号禁止参与前缀扩展（JC 不得误匹配 JCL）
      const noPrefix = evaluateQuotationEndUserConflict('JC Tech', 'JCL Tech')
      expect(noPrefix.matched).toBe(false)
      expect(noPrefix.level).toBe('NONE')

      // 2 字母出现在非首位时不作为主商号误撞
      const noNonPrimary = evaluateQuotationEndUserConflict('JC Tech', 'Alpha JC Systems')
      expect(noNonPrimary.matched).toBe(false)
    })

    it('拉丁变音符、带点单字母缩写、欧洲法律后缀与中文顿号分隔均可正确归一化', () => {
      const polish = evaluateQuotationEndUserConflict('XYZ SPÓŁKA AKCYJNA', 'XYZ')
      expect(polish.matched).toBe(true)
      expect(polish.level).toBe('HIGH')

      const diacritic = evaluateQuotationEndUserConflict('Škoda Electric s.r.o.', 'Skoda Power')
      expect(diacritic.matched).toBe(true)
      expect(diacritic.level).toBe('HIGH')

      const dottedAbbr = evaluateQuotationEndUserConflict('M.N. Electronics', 'MN Tech')
      expect(dottedAbbr.matched).toBe(true)
      expect(dottedAbbr.level).toBe('HIGH')
      expect(dottedAbbr.matchedTokens).toContain('MN')

      const euroSuffix = evaluateQuotationEndUserConflict('Nordex d.o.o.', 'Nordex o.o.d.')
      expect(euroSuffix.matched).toBe(true)
      expect(euroSuffix.level).toBe('HIGH')
      expect(euroSuffix.matchType).toBe('EXACT')

      const cnComma = evaluateQuotationEndUserConflict('星河电子、蓝鲸光电', '蓝鲸科技')
      expect(cnComma.matched).toBe(true)
      expect(cnComma.level).toBe('HIGH')
    })

    it('括号分类处理：有效商号别名保留参与比对，地域/单字母/噪声括号自动剥离', () => {
      const aliasHit = evaluateQuotationEndUserConflict('Amica S.A. (Amica Group)', 'AMICA')
      expect(aliasHit.matched).toBe(true)
      expect(aliasHit.level).toBe('HIGH')

      const brandInBracket = evaluateQuotationEndUserConflict('Apex Holding (ZenithCore)', 'ZenithCore Tech')
      expect(brandInBracket.matched).toBe(true)
      expect(brandInBracket.level).toBe('HIGH')

      // 地域括号与单字母括号不得引发无关公司误报
      expect(isQuotationEndUserConflict('Alpha Corp (India)', 'Beta Corp (India)')).toBe(false)
      expect(isQuotationEndUserConflict('Alpha Corp (P)', 'Beta Corp (P)')).toBe(false)
      expect(isQuotationEndUserConflict('Alpha Corp (无终端客户)', 'Beta Corp (无终端客户)')).toBe(false)
    })

    it('动态 IDF 自动降权：语料充足时高频通用词进入 dynamicGenericSet，冷启动时退化为行业词软先验', () => {
      // 冷启动（N < 20）：dynamicGenericSet 为空
      const coldStats = buildEndUserCorpusStats(['Alpha Tech', 'Beta Tech', 'Gamma Tech'])
      expect(coldStats.totalDocs).toBe(3)
      expect(coldStats.dynamicGenericSet.size).toBe(0)

      // 构造 >= 20 条独立客户语料，其中 "PHOTONIX" 高频出现在非首位修饰位
      const corpus = []
      for (let i = 1; i <= 25; i += 1) {
        corpus.push(`Brand${String(i).padStart(2, '0')} Photonix Systems`)
      }
      // 加入重复记录验证按 compactForm 去重
      corpus.push('Brand01 Photonix Systems')
      corpus.push('Brand01 Photonix Systems Pvt Ltd')

      const warmStats = buildEndUserCorpusStats(corpus)
      expect(warmStats.totalDocs).toBe(25)
      expect(warmStats.dynamicGenericSet.has('PHOTONIX')).toBe(true)

      // 共享被动态降权的高频词时不再误报
      const evaluated = evaluateQuotationEndUserConflict(
        'Omega Photonix',
        'Sigma Photonix',
        warmStats,
      )
      expect(evaluated.matched).toBe(false)
      expect(evaluated.level).toBe('NONE')
    })

    it('受控前缀、复合词粘连与拼写容错归入 SUSPECTED + FUZZY 并输出清晰依据', () => {
      const prefix = evaluateQuotationEndUserConflict('SINGOD', 'SINGODIA ELECTRONICS (P) LTD.')
      expect(prefix.matched).toBe(true)
      expect(prefix.level).toBe('SUSPECTED')
      expect(prefix.matchType).toBe('FUZZY')
      expect(prefix.matchedTokens).toEqual(['SINGOD', 'SINGODIA'])
      expect(prefix.reason).toContain('前缀相似')

      const compound = evaluateQuotationEndUserConflict('VOLTAIC', 'VOLTAICCABLES Pvt Ltd')
      expect(compound.matched).toBe(true)
      expect(compound.level).toBe('SUSPECTED')
      expect(compound.matchType).toBe('FUZZY')
      expect(compound.reason).toContain('复合词相似')

      const typo = evaluateQuotationEndUserConflict('Lightronics', 'Lightronix')
      expect(typo.matched).toBe(true)
      expect(typo.level).toBe('SUSPECTED')
      expect(typo.matchType).toBe('FUZZY')
      expect(typo.reason).toContain('拼写相近')
    })
  })

  describe('服务端冲突检测与脱敏控制', () => {
    let checkQuotationEndUserConflict
    let findQuotationEndUserConflicts
    let invalidateEndUserConflictIndex

    function mockPoolQueries({ rows = state.rows } = {}) {
      state.pool.query.mockReset().mockResolvedValue([rows, []])
    }

    beforeEach(async () => {
      ;({
        checkQuotationEndUserConflict,
        findQuotationEndUserConflicts,
        invalidateEndUserConflictIndex,
      } = await import('../../server/utils/quotation-end-user-conflict.ts'))
      invalidateEndUserConflictIndex(state.pool)
      state.permission = true
      state.query = { endUser: 'VVDN' }
      state.rows = [
        {
          id: 88,
          quoteNo: 'BJ-DEMO-001',
          headerEndUser: 'Vvdn Technologies Private Limited',
          lineEndUser: '',
          salespersonId: 9,
          salespersonName: '业务员乙',
          quoteDate: '2026-10-15',
          status: 'APPROVED',
        },
        {
          id: 89,
          quoteNo: 'BJ-DEMO-002',
          headerEndUser: 'Halonix',
          lineEndUser: '',
          salespersonId: 10,
          salespersonName: '业务员丙',
          quoteDate: '2026-10-16',
          status: 'PENDING_SECOND',
        },
      ]
      mockPoolQueries()
    })

    it('普通业务员调用时返回分级与脱敏 items，严格不暴露对方单号/日期/状态/ID', async () => {
      state.authenticated.session = {
        userId: 7,
        deptId: 1,
        userName: 'salesA',
        user: { userId: 7, userName: 'salesA', nickName: '业务员甲' },
        roles: [],
        permissions: ['tk_custom:quotation:upload'],
      }

      const res = await checkQuotationEndUserConflict({})
      expect(res.code).toBe(200)
      expect(res.data).toEqual({
        hasConflict: true,
        conflictCount: 1,
        highestLevel: 'HIGH',
        matchedEndUsers: ['Vvdn Technologies Private Limited'],
        conflictSalespersons: ['业务员乙'],
        items: [
          {
            endUser: 'Vvdn Technologies Private Limited',
            salespersonName: '业务员乙',
            level: 'HIGH',
            matchType: 'CORE_TOKEN',
            matchedTokens: ['VVDN'],
            reason: '主商号词命中: VVDN',
          },
        ],
        conflicts: [],
        isNoiseInput: false,
      })

      // 显式断言脱敏条目不含敏感业务字段
      const maskedItem = res.data.items[0]
      expect(maskedItem).not.toHaveProperty('id')
      expect(maskedItem).not.toHaveProperty('quoteNo')
      expect(maskedItem).not.toHaveProperty('quoteDate')
      expect(maskedItem).not.toHaveProperty('status')
      expect(maskedItem).not.toHaveProperty('statusLabel')
      expect(maskedItem).not.toHaveProperty('salespersonId')
      expect(maskedItem).not.toHaveProperty('score')
    })

    it('噪声输入时返回 isNoiseInput=true 且不触发冲突', async () => {
      state.query = { endUser: '客户不透露' }
      state.authenticated.session = {
        userId: 7,
        deptId: 1,
        userName: 'salesA',
        user: { userId: 7, userName: 'salesA', nickName: '业务员甲' },
        roles: [],
        permissions: ['tk_custom:quotation:upload'],
      }

      const res = await checkQuotationEndUserConflict({})
      expect(res.code).toBe(200)
      expect(res.data).toEqual({
        hasConflict: false,
        conflictCount: 0,
        highestLevel: 'NONE',
        matchedEndUsers: [],
        conflictSalespersons: [],
        items: [],
        conflicts: [],
        isNoiseInput: true,
      })
    })

    it('同一终端客户有多份冲突单据时，conflictSalespersons 按顺序去重', async () => {
      state.rows = [
        {
          id: 88,
          quoteNo: 'BJ-DEMO-001',
          headerEndUser: 'Vvdn Technologies Private Limited',
          lineEndUser: '',
          salespersonId: 9,
          salespersonName: '业务员乙',
          quoteDate: '2026-10-15',
          status: 'APPROVED',
        },
        {
          id: 90,
          quoteNo: 'BJ-DEMO-003',
          headerEndUser: 'VVDN',
          lineEndUser: '',
          salespersonId: 9,
          salespersonName: '业务员乙',
          quoteDate: '2026-10-18',
          status: 'PENDING_SECOND',
        },
        {
          id: 91,
          quoteNo: 'BJ-DEMO-004',
          headerEndUser: 'VVDN Tech',
          lineEndUser: '',
          salespersonId: 10,
          salespersonName: '业务员丙',
          quoteDate: '2026-10-19',
          status: 'APPROVED',
        },
      ]
      mockPoolQueries({ rows: state.rows })
      state.authenticated.session = {
        userId: 7,
        deptId: 1,
        userName: 'salesA',
        user: { userId: 7, userName: 'salesA', nickName: '业务员甲' },
        roles: [],
        permissions: ['tk_custom:quotation:upload'],
      }

      const res = await checkQuotationEndUserConflict({})
      expect(res.code).toBe(200)
      expect(res.data.conflictCount).toBe(3)
      expect(res.data.highestLevel).toBe('HIGH')
      expect(res.data.conflictSalespersons).toEqual(['业务员乙', '业务员丙'])
      expect(res.data.conflicts).toEqual([])
      expect(res.data.items).toHaveLength(3)
    })

    it('二审/终审审核人调用时返回完整冲突单据详情（含等级、匹配类型、分值与命中依据）', async () => {
      state.authenticated.session = {
        userId: 2,
        deptId: 1,
        userName: 'reviewer',
        user: { userId: 2, userName: 'reviewer', nickName: '审核人' },
        roles: [],
        permissions: ['tk_custom:quotation:list', 'tk_custom:quotation:secondReview'],
      }

      const res = await checkQuotationEndUserConflict({})
      expect(res.code).toBe(200)
      expect(res.data.hasConflict).toBe(true)
      expect(res.data.conflictCount).toBe(1)
      expect(res.data.highestLevel).toBe('HIGH')
      expect(res.data.conflictSalespersons).toEqual(['业务员乙'])
      expect(res.data.conflicts).toEqual([
        {
          id: 88,
          quoteNo: 'BJ-DEMO-001',
          endUser: 'Vvdn Technologies Private Limited',
          salespersonId: 9,
          salespersonName: '业务员乙',
          quoteDate: '2026-10-15',
          status: 'APPROVED',
          statusLabel: '已通过',
          level: 'HIGH',
          matchType: 'CORE_TOKEN',
          score: 0.92,
          matchedTokens: ['VVDN'],
          reason: '主商号词命中: VVDN',
        },
      ])
    })

    it('findQuotationEndUserConflicts 全量索引仅查外贸非草稿/非删除，并在内存中过滤本人与当前编辑单据', async () => {
      state.rows = [
        {
          id: 88,
          quoteNo: 'BJ-DEMO-001',
          headerEndUser: 'Vvdn Technologies Private Limited',
          lineEndUser: '',
          salespersonId: 9,
          salespersonName: '业务员乙',
          quoteDate: '2026-10-15',
          status: 'APPROVED',
        },
        {
          id: 99,
          quoteNo: 'BJ-DEMO-SELF',
          headerEndUser: 'VVDN',
          lineEndUser: '',
          salespersonId: 7,
          salespersonName: '业务员甲',
          quoteDate: '2026-10-16',
          status: 'APPROVED',
        },
        {
          id: 100,
          quoteNo: 'BJ-DEMO-CURR',
          headerEndUser: 'VVDN Tech',
          lineEndUser: '',
          salespersonId: 11,
          salespersonName: '业务员丁',
          quoteDate: '2026-10-17',
          status: 'APPROVED',
        },
      ]
      mockPoolQueries({ rows: state.rows })

      const list = await findQuotationEndUserConflicts(state.pool, 'VVDN', 7, 100)
      expect(list).toHaveLength(1)
      expect(list[0].id).toBe(88)
      const [options] = state.pool.query.mock.calls[0]
      expect(options.sql).toContain("q.business_type = 'FOREIGN'")
      expect(options.sql).toContain("q.status NOT IN ('DELETED', 'DRAFT')")
    })
  })

  describe('options?type=end-user 终端客户联想数据隔离', () => {
    let listQuotationEndUserOptions

    beforeEach(async () => {
      ;({ listQuotationEndUserOptions } = await import('../../server/utils/quotation.ts'))
      state.permission = true
      state.query = { type: 'end-user', keyword: 'VV', limit: '50' }
      state.pool.query.mockReset().mockResolvedValue([
        [{ name: 'VVDN Technologies' }, { name: 'VVDN' }],
        [],
      ])
    })

    it('普通业务员仅查询本人历史非空外贸终端客户（SQL 强制带 salesperson_id 过滤）', async () => {
      state.authenticated.session = {
        userId: 7,
        deptId: 1,
        userName: 'salesA',
        user: { userId: 7, userName: 'salesA', nickName: '业务员甲' },
        roles: [],
        permissions: ['tk_custom:quotation:upload'],
      }

      const res = await listQuotationEndUserOptions({})
      expect(res.code).toBe(200)
      expect(res.data).toEqual(['VVDN Technologies', 'VVDN'])
      const [options, params] = state.pool.query.mock.calls[0]
      expect(options.sql).toContain("q.business_type = 'FOREIGN'")
      expect(options.sql).toContain('q.salesperson_id = ?')
      expect(params).toEqual([7, 'VV', 50])
    })

    it('审核人查询全量外贸终端客户（SQL 不加 salesperson_id 限制）', async () => {
      state.authenticated.session = {
        userId: 2,
        deptId: 1,
        userName: 'reviewer',
        user: { userId: 2, userName: 'reviewer', nickName: '审核人' },
        roles: [],
        permissions: ['tk_custom:quotation:list', 'tk_custom:quotation:initialReview'],
      }

      const res = await listQuotationEndUserOptions({})
      expect(res.code).toBe(200)
      expect(res.data).toEqual(['VVDN Technologies', 'VVDN'])
      const [options, params] = state.pool.query.mock.calls[0]
      expect(options.sql).not.toContain('q.salesperson_id = ?')
      expect(params).toEqual(['VV', 50])
    })

    it('无报价单权限时返回 403', async () => {
      state.permission = false
      const res = await listQuotationEndUserOptions({})
      expect(res.code).toBe(403)
    })
  })
})
