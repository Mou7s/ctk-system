const IGNORED_PHRASES = new Set([
  '备货',
  '库存',
  '库存备货',
  '常备库存',
  '客户备库存',
  '备库存',
  '备料单',
  '库存样单',
  '库存订单',
  '合作客户常规备货',
  '用于价格审核',
  '报备客户列表',
  '出自己品牌',
  '品牌商',
  '终端',
  '分销商',
  '代理商',
  '政府',
  '未知',
  '未告知',
  '未提供',
  '未说明',
  '客户不透露',
  '不透露',
  '无终端客户',
  '无',
  '待定',
  '客户',
  '其他',
  '众多',
  'EMS',
  'OEM',
  'ODM',
  'NA',
  'N/A',
  'TBD',
  'NONE',
  'NULL',
  'STOCK',
  'WAITING',
  'APPLICAITON',
  'APPLICATION',
])

// 封闭硬停用词：法律组织形式（剥离后不进入 normalizedForm 与打分）
const ORG_LEGAL_STOPWORDS = new Set([
  'CO',
  'COMPANY',
  'LTD',
  'LIMITED',
  'PVT',
  'PRIVATE',
  'INC',
  'INCORPORATED',
  'CORP',
  'CORPORATION',
  'LLC',
  'LLP',
  'GMBH',
  'SRO',
  'SA',
  'SL',
  'SP',
  'SPK',
  'ZOO',
  'ZRT',
  'PLC',
  'DOO',
  'OOD',
  'SPOLKA',
  'AKCYJNA',
  'KOMANDYTOWA',
  'HOLDING',
  'HOLDINGS',
  'GROUP',
  'ENTERPRISE',
  'ENTERPRISES',
  'INTERNATIONAL',
  'INTL',
])

// 地域、占位、英文虚词（硬停用，不作为独立商号词）
const GEO_AND_FUNCTION_STOPWORDS = new Set([
  'INDIA',
  'MUMBAI',
  'FARIDABAD',
  'DELHI',
  'PUNE',
  'BANGALORE',
  'CHENNAI',
  'NOIDA',
  'GURGAON',
  'CHINA',
  'SHENZHEN',
  'KUNSHAN',
  'DONGGUAN',
  'HONGKONG',
  'HK',
  'SZ',
  'CZ',
  'POLSKA',
  'POLAND',
  'RUSSIA',
  'PSKOV',
  'AMERICA',
  'US',
  'USA',
  'UK',
  'ASIA',
  'GLOBAL',
  'EMS',
  'OEM',
  'ODM',
  'STOCK',
  'NA',
  'TBD',
  'NONE',
  'THE',
  'OF',
  'AND',
  'FOR',
  'IN',
  'AT',
  'TO',
  'BY',
  'ON',
  'NEW',
  'MS',
])

// 种子行业修饰词（软降权先验，不再一刀切删除；在无语料或冷启动时自动降权）
const SEED_INDUSTRY_WORDS = new Set([
  'ELECTRO',
  'ELECTRONICS',
  'ELECTRONIC',
  'ELECTRIC',
  'ELECTRICAL',
  'ELECTRICALS',
  'ELETRONICA',
  'ECOMPONENTS',
  'COMPONENTS',
  'COMPONENT',
  'TECHNOLOGY',
  'TECHNOLOGIES',
  'TECH',
  'TECHNICAL',
  'CENTRE',
  'CENTER',
  'SYSTEM',
  'SYSTEMS',
  'SOLUTION',
  'SOLUTIONS',
  'POWER',
  'ENERGY',
  'GREEN',
  'CONVERSION',
  'INDUSTRIES',
  'INDUSTRY',
  'INDUSTRIAL',
  'LIGHT',
  'LIGHTING',
  'CONTROL',
  'CONTROLS',
  'AUTOMATION',
  'MATERIAL',
  'MATERIALS',
  'PRECISION',
  'MOTOR',
  'MOTORS',
  'MOTOCORP',
  'AUTO',
  'AUTOMOTIVE',
  'PRODUCT',
  'PRODUCTS',
  'PLASTIC',
  'ASSEMBLIES',
  'ASSEMBLY',
  'OPTO',
  'WIRELESS',
  'NETWORK',
  'NETWORKED',
  'SERVICES',
  'SERVICE',
  'IMPEX',
  'TRADING',
  'MART',
  'INFOTECH',
  'DEVICES',
  'DEVICE',
  'SEMICONDUCTOR',
  'SEMICONDUCTORS',
  'MICRO',
  'APPLIANCE',
  'APPLIANCES',
  'SMART',
  'INTELLIGENT',
  'MOBILITY',
  'DRIVTRAIN',
  'DRIVETRAIN',
  'SENERGY',
  'SYNERGY',
  'SOLAR',
  'DIGITAL',
  'METAL',
  'METER',
  'METERS',
  'CABLE',
  'CABLES',
  'LAB',
  'LABS',
  'LABORATORY',
  'SWITCHGEAR',
  'CHARGER',
  'INVERTER',
  'BATTERY',
])

// 允许复合词尾缀粘连匹配的行业词尾（如 VOLTAIC + CABLES -> VOLTAICCABLES）
const COMPOUND_INDUSTRY_SUFFIXES = new Set([
  'CABLE',
  'CABLES',
  'TECH',
  'TECHNOLOGIES',
  'ELEC',
  'ELECTRO',
  'ELECTRONIC',
  'ELECTRONICS',
  'ELECTRIC',
  'POWER',
  'ENERGY',
  'IND',
  'INDUSTRIES',
  'SOLAR',
  'LIGHT',
  'LIGHTING',
  'AUTO',
  'MOTOR',
  'MOTORS',
  'CORP',
  'SYS',
  'SYSTEMS',
  'GROUP',
  'COMP',
  'COMPONENTS',
  'METER',
  'METERS',
  'SMART',
  'OPTICS',
  'LED',
])

const GENERIC_CHINESE_SUFFIXES = [
  '股份有限公司',
  '有限责任公司',
  '有限公司',
  '集团',
  '电子科技',
  '未来科技',
  '新能源',
  '光电',
  '电子',
  '科技',
  '电器',
  '电气',
  '照明',
  '实业',
  '工业',
  '国际',
  '贸易',
  '商贸',
  '技术',
  '智能',
  '控股',
  '中国',
  '深圳',
  '东莞',
  '昆山',
  '香港',
  '美国',
  '印度',
]

const CHINESE_NOISE_PATTERNS = [
  /参考价|价格更新|价格审核|历史价格|最新订单价格|录入系统|授权分销商|常规备货|库存样单|客户备库存|常备库存|备库存|备料单|报备客户|未报备|询.*替代|客户不透露|不透露|未说明/u,
  /^(?:备货|库存|客户|品牌商|终端|分销商|代理商|政府|其他|未告知|未提供|无终端客户|未知|众多|未说明)$/u,
  /^[\u4E00-\u9FFF]{1,6}(?:类客户|国客户|照明类客户|终端客户|终端)$/u,
]

const TRAILING_NOTE_PATTERN =
  /\s*[-—–_]+\s*(?:备货|库存|备库存|备料单|未告知|未提供|未说明|无终端客户|不透露|客户不透露|无|未知|询.*替代|未报备.*|参考.*|DC-?DC.*|CONVERTER.*|CHARGER.*|APPLICATION.*)$/iu

const COLD_START_MIN_DOCS = 20

function normalizeUnicodeText(raw) {
  let text = String(raw ?? '')
    .replace(/[\u00A0\u200B\uFEFF]/gu, ' ')
    .replace(/[Łł]/gu, (m) => (m === 'Ł' ? 'L' : 'l'))
    .replace(/[Øø]/gu, (m) => (m === 'Ø' ? 'O' : 'o'))
    .replace(/[Đđ]/gu, (m) => (m === 'Đ' ? 'D' : 'd'))
    .replace(/ß/gu, 'SS')
  if (typeof text.normalize === 'function') {
    text = text.normalize('NFKD').replace(/[\u0300-\u036F]/gu, '')
  }
  return text.replace(/\s+/g, ' ').trim()
}

function isNoiseSentence(segment) {
  const text = normalizeUnicodeText(segment)
  if (!text) return true
  if (IGNORED_PHRASES.has(text.toUpperCase())) return true
  for (const pattern of CHINESE_NOISE_PATTERNS) {
    if (pattern.test(text)) return true
  }
  return false
}

function isIndustrySeedWord(word) {
  if (SEED_INDUSTRY_WORDS.has(word)) return true
  if (/^ELECTR(?:O|I|A)/u.test(word) && word.length <= 12 && !word.endsWith('WYNK')) {
    // 常见 ELECTR* 变体（如 ELECTRO/ELECTRONIC/ELECTRONICS/ELECTRONICA/ELECTRICALS）
    if (/^ELECTR(?:O|IC|ICAL|ICALS|ONIC|ONICS|ONICA|ONIQUE|ONIK)$/u.test(word)) {
      return true
    }
  }
  return false
}

function cleanSegmentText(raw) {
  let text = normalizeUnicodeText(raw)
  if (!text) return ''
  // 去掉末尾常见的 -备货 / -未告知 / -未说明 / -DC-DC Converter 等备注
  text = text.replace(TRAILING_NOTE_PATTERN, ' ')
  // 剥离多国带点法律后缀
  text = text
    .replace(/\bsp\.?\s*z\s*o\.?\s*o\.?\b/giu, ' ')
    .replace(/\bsp\.?\s*k\.?\b/giu, ' ')
    .replace(/\bs\.?\s*r\.?\s*o\.?\b/giu, ' ')
    .replace(/\bs\.?\s*a\.?\b/giu, ' ')
    .replace(/\bs\.?\s*l\.?\b/giu, ' ')
    .replace(/\bd\.?\s*o\.?\s*o\.?\b/giu, ' ')
    .replace(/\bo\.?\s*o\.?\s*d\.?\b/giu, ' ')
    .replace(/\bpvt\.?\s*ltd\.?\b/giu, ' ')
    .replace(/\bco\.?,?\s*ltd\.?\b/giu, ' ')
    .replace(/\bspolka\s+z\s+ograniczona\s+odpowiedzialnoscia\b/giu, ' ')
    .replace(/\bspolka\s+akcyjna\b/giu, ' ')
    .replace(/\bspolka\s+komandytowa\b/giu, ' ')
  // 通用合并连续单字母带点缩写（如 M.N. -> MN, O.S. -> OS, J.C. -> JC）
  text = text.replace(/\b(?:[A-Za-z]\.\s*){2,4}(?![A-Za-z])/gu, (m) => m.replace(/[.\s]/g, ''))
  return text.replace(/\s+/g, ' ').trim()
}

function extractBracketCandidates(rawSegment) {
  const bracketContents = []
  const stripped = String(rawSegment ?? '').replace(
    /\(([^)]*)\)|（([^）]*)）|\[([^\]]*)\]|【([^】]*)】/gu,
    (_match, g1, g2, g3, g4) => {
      const inner = normalizeUnicodeText(g1 || g2 || g3 || g4 || '')
      if (inner) bracketContents.push(inner)
      return ' '
    },
  )
  return { mainText: stripped.trim(), bracketContents }
}

function stripChineseGeneric(text) {
  let result = text
  let changed = true
  while (changed) {
    changed = false
    for (const word of GENERIC_CHINESE_SUFFIXES) {
      if (result.length > word.length && result.includes(word)) {
        result = result.replaceAll(word, '')
        changed = true
      }
    }
  }
  return result.trim()
}

function parseSingleSegment(cleanedText, { fromBracket = false } = {}) {
  if (!cleanedText || isNoiseSentence(cleanedText)) return null
  const upper = cleanedText.toUpperCase()
  const words = upper.match(/[A-Z0-9]+|[\u4E00-\u9FFF]+/gu) || []
  if (!words.length) return null

  const nonOrgWords = []
  const candidateTokens = []

  for (const word of words) {
    if (/^[A-Z0-9]+$/u.test(word)) {
      if (/^\d+$/u.test(word) || word.length < 2) continue
      if (ORG_LEGAL_STOPWORDS.has(word)) continue
      nonOrgWords.push(word)
      if (GEO_AND_FUNCTION_STOPWORDS.has(word)) continue
      candidateTokens.push({
        text: word,
        lang: 'en',
        isIndustrySeed: isIndustrySeedWord(word),
      })
    } else if (/^[\u4E00-\u9FFF]+$/u.test(word)) {
      if (isNoiseSentence(word)) continue
      const stripped = stripChineseGeneric(word)
      if (stripped.length >= 2 && !isNoiseSentence(stripped)) {
        nonOrgWords.push(stripped)
        candidateTokens.push({
          text: stripped,
          lang: 'zh',
          isIndustrySeed: false,
        })
      }
    }
  }

  if (!nonOrgWords.length) return null
  const normalizedForm = nonOrgWords.join(' ')
  const compactForm = normalizedForm.replace(/\s+/g, '')
  if (compactForm.length < 2 || isNoiseSentence(normalizedForm)) return null

  // 构建有序结构化 token（受控保留 pos===0 的 2 字母主商号，如 JC/LG/EI/DK/HY/MN）
  const tokens = []
  for (const item of candidateTokens) {
    const pos = tokens.length
    if (item.lang === 'en' && item.text.length === 2) {
      // 仅允许在首位（pos === 0）且非行业词时保留 2 字母受控主商号
      if (pos !== 0 || item.isIndustrySeed) continue
      tokens.push({
        text: item.text,
        lang: 'en',
        pos,
        isPrimary: true,
        isShortPrimary: true,
        isIndustrySeed: false,
      })
      continue
    }
    tokens.push({
      text: item.text,
      lang: item.lang,
      pos,
      isPrimary: pos === 0,
      isShortPrimary: false,
      isIndustrySeed: item.isIndustrySeed,
    })
  }

  // 来自括号内的候选分段必须至少包含 1 个非行业主商号词，避免 (India)/(Pvt) 等噪音误入
  if (fromBracket) {
    const hasDistinctiveToken = tokens.some(
      (t) => !t.isIndustrySeed && (t.lang === 'zh' ? t.text.length >= 2 : t.text.length >= 3),
    )
    if (!hasDistinctiveToken) return null
  }

  return {
    normalizedForm,
    compactForm,
    tokens,
    primaryToken: tokens[0] || null,
    fromBracket,
  }
}

/**
 * 提取终端客户的归一化结构化特征：
 * - valid / isNoise: 是否为有效可比对终端客户
 * - segments: 保留多主体边界与词位的结构化分段
 * - normalizedForms: 剥离组织后缀后的完整词组（向后兼容）
 * - coreTokens: 非行业核心商号词（向后兼容）
 */
export function extractEndUserMatchProfile(rawValue) {
  const raw = String(rawValue ?? '').trim()
  const normalizedRaw = normalizeUnicodeText(raw)
  if (!normalizedRaw || isNoiseSentence(normalizedRaw)) {
    return {
      valid: false,
      isNoise: Boolean(normalizedRaw),
      raw,
      segments: [],
      normalizedForms: [],
      coreTokens: [],
    }
  }

  const rawParts = normalizedRaw
    .split(/[\/\\,，;；|、\r\n]+/u)
    .map((part) => part.trim())
    .filter(Boolean)

  const segments = []
  const seenCompact = new Set()

  for (const part of rawParts) {
    if (isNoiseSentence(part)) continue
    const { mainText, bracketContents } = extractBracketCandidates(part)
    const cleanedMain = cleanSegmentText(mainText)
    const mainSegment = parseSingleSegment(cleanedMain, { fromBracket: false })
    if (mainSegment && !seenCompact.has(mainSegment.compactForm)) {
      seenCompact.add(mainSegment.compactForm)
      segments.push(mainSegment)
    }

    for (const inner of bracketContents) {
      if (isNoiseSentence(inner)) continue
      const cleanedInner = cleanSegmentText(inner)
      const bracketSegment = parseSingleSegment(cleanedInner, { fromBracket: true })
      if (bracketSegment && !seenCompact.has(bracketSegment.compactForm)) {
        seenCompact.add(bracketSegment.compactForm)
        segments.push(bracketSegment)
      }
    }
  }

  const normalizedForms = segments.map((seg) => seg.normalizedForm)
  const coreTokenSet = new Set()
  for (const seg of segments) {
    for (const token of seg.tokens) {
      if (!token.isIndustrySeed) {
        coreTokenSet.add(token.text)
      }
    }
  }
  const coreTokens = Array.from(coreTokenSet)

  if (!segments.length) {
    return {
      valid: false,
      isNoise: true,
      raw,
      segments: [],
      normalizedForms: [],
      coreTokens: [],
    }
  }

  return {
    valid: true,
    isNoise: false,
    raw,
    segments,
    normalizedForms,
    coreTokens,
  }
}

function asProfile(input) {
  if (input && typeof input === 'object' && Array.isArray(input.segments)) {
    return input
  }
  return extractEndUserMatchProfile(input)
}

/**
 * 基于历史外贸报价单终端客户语料，按去重后的独立 compactForm 统计平滑 IDF 与动态通用修饰词。
 * @param {Array<string | object>} items
 */
export function buildEndUserCorpusStats(items = []) {
  const distinctSegments = new Map()
  for (const item of items || []) {
    const profile = asProfile(item)
    if (!profile.valid) continue
    for (const seg of profile.segments) {
      if (!distinctSegments.has(seg.compactForm)) {
        distinctSegments.set(seg.compactForm, seg)
      }
    }
  }

  const totalDocs = distinctSegments.size
  const docFreq = new Map()
  const nonPrimaryDocFreq = new Map()

  for (const seg of distinctSegments.values()) {
    const seenInSeg = new Set()
    const seenNonPrimary = new Set()
    for (const token of seg.tokens) {
      if (!seenInSeg.has(token.text)) {
        seenInSeg.add(token.text)
        docFreq.set(token.text, (docFreq.get(token.text) || 0) + 1)
      }
      if (!token.isPrimary && !seenNonPrimary.has(token.text)) {
        seenNonPrimary.add(token.text)
        nonPrimaryDocFreq.set(token.text, (nonPrimaryDocFreq.get(token.text) || 0) + 1)
      }
    }
  }

  const idfMap = new Map()
  const dynamicGenericSet = new Set()

  if (totalDocs >= COLD_START_MIN_DOCS) {
    const denom = Math.log(1 + totalDocs)
    const nonPrimaryThreshold = Math.max(5, Math.ceil(totalDocs * 0.03))
    const globalGenericThreshold = Math.max(8, Math.ceil(totalDocs * 0.06))

    for (const [tokenText, df] of docFreq.entries()) {
      const rawIdf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5))
      const normalizedIdf = Math.max(0.15, Math.min(1.0, rawIdf / denom))
      idfMap.set(tokenText, Number(normalizedIdf.toFixed(4)))

      const nonPrimaryDf = nonPrimaryDocFreq.get(tokenText) || 0
      if (
        (df >= nonPrimaryThreshold && nonPrimaryDf / df >= 0.5)
        || df >= globalGenericThreshold
      ) {
        dynamicGenericSet.add(tokenText)
      }
    }
  }

  return {
    totalDocs,
    docFreq,
    idfMap,
    dynamicGenericSet,
  }
}

function getTokenIdfWeight(token, corpusStats) {
  if (corpusStats && corpusStats.totalDocs >= COLD_START_MIN_DOCS && corpusStats.idfMap instanceof Map) {
    const idf = corpusStats.idfMap.get(token.text)
    if (typeof idf === 'number') return idf
    // 未出现在历史语料中的新商号词，稀缺度最高
    return token.isIndustrySeed ? 0.2 : 1.0
  }
  return token.isIndustrySeed ? 0.2 : 1.0
}

function isTokenDynamicGeneric(token, corpusStats) {
  return Boolean(
    corpusStats
      && corpusStats.totalDocs >= COLD_START_MIN_DOCS
      && corpusStats.dynamicGenericSet instanceof Set
      && corpusStats.dynamicGenericSet.has(token.text),
  )
}

function isGenericToken(token, corpusStats) {
  return token.isIndustrySeed || isTokenDynamicGeneric(token, corpusStats)
}

function getPositionalWeight(pos) {
  if (pos === 0) return 1.0
  if (pos === 1) return 0.45
  return 0.25
}

function getTokenWeight(token, corpusStats) {
  const posWeight = getPositionalWeight(token.pos)
  const idfWeight = getTokenIdfWeight(token, corpusStats)
  const seedMultiplier = token.isIndustrySeed ? 0.25 : 1.0
  return posWeight * idfWeight * seedMultiplier
}

function damerauLevenshtein(a, b) {
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = 0; i <= m; i++) dp[i][0] = i
  for (let j = 0; j <= n; j++) dp[0][j] = j

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + cost)
      }
    }
  }
  return dp[m][n]
}

function matchExactOrZhContain(tokenA, tokenB) {
  if (tokenA.text === tokenB.text) {
    // 2 字母受控主商号仅允许双主位精确匹配
    if ((tokenA.isShortPrimary || tokenB.isShortPrimary) && !(tokenA.isPrimary && tokenB.isPrimary)) {
      return 0
    }
    return 1.0
  }
  if (tokenA.lang === 'zh' && tokenB.lang === 'zh' && tokenA.text.length >= 2 && tokenB.text.length >= 2) {
    if (tokenA.text.includes(tokenB.text) || tokenB.text.includes(tokenA.text)) {
      const shorterLen = Math.min(tokenA.text.length, tokenB.text.length)
      const longerLen = Math.max(tokenA.text.length, tokenB.text.length)
      if (shorterLen / longerLen >= 0.5) return 0.85
    }
  }
  return 0
}

function evaluateControlledPrimaryPrefix(primaryA, primaryB, corpusStats) {
  if (!primaryA || !primaryB) return null
  if (primaryA.lang !== 'en' || primaryB.lang !== 'en') return null
  if (primaryA.isShortPrimary || primaryB.isShortPrimary) return null
  if (primaryA.text === primaryB.text) return null

  const shorter = primaryA.text.length <= primaryB.text.length ? primaryA : primaryB
  const longer = primaryA.text.length <= primaryB.text.length ? primaryB : primaryA

  // 三重防线：双主位 + 非通用词 + 高覆盖率或行业尾缀粘连
  if (shorter.text.length < 4) return null
  if (isGenericToken(shorter, corpusStats) || isGenericToken(longer, corpusStats)) return null
  if (!longer.text.startsWith(shorter.text)) return null

  const ratio = shorter.text.length / longer.text.length
  const diff = longer.text.length - shorter.text.length
  const tail = longer.text.slice(shorter.text.length)

  if (ratio >= 0.65 && diff <= 3) {
    return {
      matched: true,
      level: 'SUSPECTED',
      matchType: 'FUZZY',
      score: Number(Math.min(0.85, 0.72 + ratio * 0.14).toFixed(2)),
      matchedTokens: [shorter.text, longer.text],
      reason: `主商号前缀相似: ${shorter.text} → ${longer.text}`,
    }
  }

  if (shorter.text.length >= 5 && COMPOUND_INDUSTRY_SUFFIXES.has(tail)) {
    return {
      matched: true,
      level: 'SUSPECTED',
      matchType: 'FUZZY',
      score: 0.85,
      matchedTokens: [shorter.text, longer.text],
      reason: `主商号复合词相似: ${shorter.text} → ${longer.text}`,
    }
  }

  return null
}

function evaluatePrimaryTypo(primaryA, primaryB, corpusStats) {
  if (!primaryA || !primaryB) return null
  if (primaryA.lang !== 'en' || primaryB.lang !== 'en') return null
  if (primaryA.isShortPrimary || primaryB.isShortPrimary) return null
  if (primaryA.text === primaryB.text) return null
  if (isGenericToken(primaryA, corpusStats) || isGenericToken(primaryB, corpusStats)) return null

  const lenA = primaryA.text.length
  const lenB = primaryB.text.length
  if (lenA < 6 || lenB < 6) return null
  if (primaryA.text[0] !== primaryB.text[0]) return null
  if (Math.abs(lenA - lenB) > 2) return null

  const maxLen = Math.max(lenA, lenB)
  const dist = damerauLevenshtein(primaryA.text, primaryB.text)
  const allowedDist = maxLen >= 8 ? 2 : 1
  const sim = 1 - dist / maxLen
  if (dist <= allowedDist && sim >= 0.8) {
    return {
      matched: true,
      level: 'SUSPECTED',
      matchType: 'FUZZY',
      score: Number((0.72 + sim * 0.08).toFixed(2)),
      matchedTokens: [primaryA.text, primaryB.text],
      reason: `主商号拼写相近: ${primaryA.text} ≈ ${primaryB.text}`,
    }
  }
  return null
}

function computeAsymmetricWeightedScore(segFrom, segTo, corpusStats) {
  if (!segFrom.tokens.length || !segTo.tokens.length) {
    return { score: 0, matchedTokens: [], hasHighInfoMatch: false, hasPrimaryMatch: false }
  }
  let totalWeight = 0
  let matchedWeight = 0
  const matchedSet = new Set()
  let hasHighInfoMatch = false
  let hasPrimaryMatch = false

  for (const tA of segFrom.tokens) {
    const wA = getTokenWeight(tA, corpusStats)
    totalWeight += wA
    let bestSim = 0
    let bestTokenB = null
    for (const tB of segTo.tokens) {
      const sim = matchExactOrZhContain(tA, tB)
      if (sim > bestSim) {
        bestSim = sim
        bestTokenB = tB
      }
    }
    if (bestSim > 0 && bestTokenB) {
      matchedWeight += wA * bestSim
      matchedSet.add(tA.text)
      if (bestTokenB.text !== tA.text) matchedSet.add(bestTokenB.text)
      if (tA.isPrimary || bestTokenB.isPrimary) hasPrimaryMatch = true
      const idfA = getTokenIdfWeight(tA, corpusStats)
      if (!isGenericToken(tA, corpusStats) && idfA >= 0.55) {
        hasHighInfoMatch = true
      }
    }
  }

  return {
    score: totalWeight > 0 ? matchedWeight / totalWeight : 0,
    matchedTokens: Array.from(matchedSet),
    hasHighInfoMatch,
    hasPrimaryMatch,
  }
}

function evaluateSegmentPair(segA, segB, corpusStats) {
  // Rule 1: 规范化完整词组精确相等
  if (segA.compactForm && segA.compactForm === segB.compactForm) {
    return {
      matched: true,
      level: 'HIGH',
      matchType: 'EXACT',
      score: 1.0,
      matchedTokens: [segA.normalizedForm],
      reason: `规范名称完全一致: ${segA.normalizedForm}`,
    }
  }

  const pA = segA.primaryToken
  const pB = segB.primaryToken

  // Rule 2: 主商号位精确命中（含受控 2 字母主商号）
  if (pA && pB) {
    const primarySim = matchExactOrZhContain(pA, pB)
    if (primarySim > 0 && !isGenericToken(pA, corpusStats) && !isGenericToken(pB, corpusStats)) {
      // 3 字母英文短商号若第二核心商号明确冲突（如 ABC Alpha vs ABC Omega），降级为 SUSPECTED
      if (pA.lang === 'en' && pA.text.length === 3 && pA.text === pB.text) {
        const secondA = segA.tokens.find((t, idx) => idx > 0 && !isGenericToken(t, corpusStats))
        const secondB = segB.tokens.find((t, idx) => idx > 0 && !isGenericToken(t, corpusStats))
        if (secondA && secondB && matchExactOrZhContain(secondA, secondB) === 0) {
          return {
            matched: true,
            level: 'SUSPECTED',
            matchType: 'CORE_TOKEN',
            score: 0.72,
            matchedTokens: [pA.text],
            reason: `短主商号重合但次词不同: ${pA.text}`,
          }
        }
      }
      const tokens = pA.text === pB.text ? [pA.text] : [pA.text, pB.text]
      return {
        matched: true,
        level: 'HIGH',
        matchType: 'CORE_TOKEN',
        score: primarySim === 1.0 ? 0.92 : 0.88,
        matchedTokens: tokens,
        reason: `主商号词命中: ${tokens.join(' / ')}`,
      }
    }
  }

  // Rule 3a: 主商号受控前缀/复合词匹配
  const prefixResult = evaluateControlledPrimaryPrefix(pA, pB, corpusStats)
  if (prefixResult) return prefixResult

  // Rule 3b: 加权非对称包含度（兼容主商号不在首位的倒装写法，如 "Shenzhen VVDN Tech"）
  const simAB = computeAsymmetricWeightedScore(segA, segB, corpusStats)
  const simBA = computeAsymmetricWeightedScore(segB, segA, corpusStats)
  const bestWeighted = simAB.score >= simBA.score ? simAB : simBA

  if (bestWeighted.hasHighInfoMatch && bestWeighted.score >= 0.55) {
    const isHigh = bestWeighted.score >= 0.75 && bestWeighted.hasPrimaryMatch
    return {
      matched: true,
      level: isHigh ? 'HIGH' : 'SUSPECTED',
      matchType: 'CORE_TOKEN',
      score: Number(Math.min(0.88, bestWeighted.score).toFixed(2)),
      matchedTokens: bestWeighted.matchedTokens,
      reason: `核心商号词重合: ${bestWeighted.matchedTokens.join(', ')}`,
    }
  }

  // Rule 3c: 主商号拼写容错（受控编辑距离）
  const typoResult = evaluatePrimaryTypo(pA, pB, corpusStats)
  if (typoResult) return typoResult

  return {
    matched: false,
    level: 'NONE',
    matchType: 'NONE',
    score: 0,
    matchedTokens: [],
    reason: '',
  }
}

const LEVEL_RANK = {
  NONE: 0,
  SUSPECTED: 1,
  HIGH: 2,
}

/**
 * 评估两个终端客户名称是否冲突，返回置信度分层与命中依据。
 */
export function evaluateQuotationEndUserConflict(inputA, inputB, corpusStats = null) {
  const profileA = asProfile(inputA)
  const profileB = asProfile(inputB)
  if (!profileA.valid || !profileB.valid) {
    return {
      matched: false,
      level: 'NONE',
      matchType: 'NONE',
      score: 0,
      matchedTokens: [],
      reason: '',
    }
  }

  let best = {
    matched: false,
    level: 'NONE',
    matchType: 'NONE',
    score: 0,
    matchedTokens: [],
    reason: '',
  }

  for (const segA of profileA.segments) {
    for (const segB of profileB.segments) {
      const candidate = evaluateSegmentPair(segA, segB, corpusStats)
      if (!candidate.matched) continue
      const rankDiff = LEVEL_RANK[candidate.level] - LEVEL_RANK[best.level]
      if (rankDiff > 0 || (rankDiff === 0 && candidate.score > best.score)) {
        best = candidate
      }
    }
  }

  return best
}

/**
 * 判断两个终端客户名称是否指向同一终端客户（兼容旧布尔签名）
 */
export function isQuotationEndUserConflict(inputA, inputB, corpusStats = null) {
  return evaluateQuotationEndUserConflict(inputA, inputB, corpusStats).matched
}
