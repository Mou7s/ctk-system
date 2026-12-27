import * as XLSX from 'xlsx/xlsx.mjs'
import { unzipSync, zipSync } from 'fflate'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildQuotationTemplateWorkbook, populateQuotationWorkbook, patchUploadedQuotationWorkbook, quotationTemplatePath } from '../../server/utils/quotation.ts'
import { parseQuotationWorkbook } from '../../server/utils/quotation-parser.ts'

// 历史模板（21 列标准报价单模板）A..V 列：
// A序号 B报价日期 C国家 D客户性质 E客户 F终端客户 G应用 H友商 I友商型号 J数量 K CTK型号
// L CTK型号 M封装 N芯片大小 O SPQ/Reel P单价(元) Q汇率 R千只美元 S 1只美元 T交期 U规格书 V备注
const WEBSITE = 'https://example.com'

function _templateWorkbook() {
  const p = quotationTemplatePath()
  if (!p) throw new Error('quotation template not found')
  return XLSX.read(readFileSync(p), { type: 'buffer', cellStyles: true })
}

function legacyTemplateWorkbook() {
  const workbook = XLSX.utils.book_new()
  const rows = Array.from({ length: 12 }, () => Array(22).fill(null))
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), '8-14')
  return workbook
}

describe('quotation template generation', () => {
  it('writes form fields and extends the template row style for extra lines', () => {
    const workbook = legacyTemplateWorkbook()
    const lines = Array.from({ length: 42 }, (_, index) => ({
      line_no: index + 1,
      quote_to: '客户A',
      country: '印度',
      customer_style: '分销商',
      manufacturer_mpn: `MPN-${index + 1}`,
      qty: 100,
      unit: 'KPCS',
      ctk_mpn: `CTK-${index + 1}`,
      rate: 7.2,
      original_price_rmb: 12.5,
      original_price_usd: 1.74,
      initial_price_rmb: 11.5,
      initial_price_usd: 1.6,
      final_price_rmb: 10.5,
      final_price_usd: 1.46,
      lead_time: '30days',
      remark: '备注',
    }))

    populateQuotationWorkbook(workbook, {
      source_sheet_name: '8-14',
      customer_name: '客户A',
      delivery_terms: 'FOB Shenzhen',
      validity: '7days',
      payment_term: '30% deposit',
    }, lines)

    const sheet = workbook.Sheets['8-14']
    // 42 行明细 → 明细区占 9..50 行（模板起始行 9）。列位按 21 列新模板：
    // J 数量 / K CTK 型号 / O 单价（元）/ R 1只单价（美元）/ S 交期
    expect(sheet.J50.v).toBe(100)
    expect(sheet.K50.v).toBe('CTK-42')
    expect(sheet.O50.v).toBe(10.5)
    expect(sheet.Q50.v).toBe(1.46)     // 千只单价（美元）
    expect(sheet.R50.v).toBe(0.00146)  // 1只单价（美元）= 千只 ÷ 1000（五位小数）
    expect(sheet.O50.z).toContain('￥')
    expect(sheet.Q50.z).toContain('$')
  })

  it('populates the current foreign template in the core-field-first order', () => {
    const workbook = _templateWorkbook()
    populateQuotationWorkbook(workbook, {
      source_sheet_name: '报价单',
      customer_name: '客户A',
      rate: 7.2,
    }, [{
      line_no: 1,
      material_code: 'MAT-001',
      ctk_mpn: 'CTK-001',
      package_name: 'SOT23',
      original_price_rmb: 12.5,
      final_price_rmb: 10.5,
      final_price_usd: 1.46,
      application: 'Fridge',
      manufacturer: 'Vendor',
      manufacturer_mpn: 'MPN-001',
      qty: 100,
      die_size: '1x1',
      spq_reel: '3000',
      lead_time: '30days',
      datasheet: 'spec.pdf',
      remark: 'note',
    }])

    const sheet = workbook.Sheets['报价单']
    expect(sheet.B6.v).toBe('MAT-001')
    expect(sheet.C6.v).toBe('CTK-001')
    expect(sheet.D6.v).toBe('SOT23')
    expect(sheet.E6.v).toBe(10.5)
    expect(sheet.F6.v).toBe('Fridge')
    expect(sheet.G6.v).toBe('Vendor')
    expect(sheet.H6.v).toBe('MPN-001')
    expect(sheet.I6.v).toBe(100)
    expect(sheet.J6.v).toBe('1x1')
    expect(sheet.K6.v).toBe('3000')
    expect(sheet.L6.v).toBe(1.46)
    expect(sheet.M6.v).toBe(0.00146)
    expect(sheet.N6.v).toBe('30days')
    expect(sheet.O6.v).toBe('spec.pdf')
    expect(sheet.P6.v).toBe('note')
  })

  it('writes system-entry quotations to the content header layout with only the intentional logo image', () => {
    const template = readFileSync(quotationTemplatePath())
    const buffer = buildQuotationTemplateWorkbook(template, {
      salesperson_name: 'alice',
      salesperson_email: 'alice@example.test',
      salesperson_phone: '13800000001',
      rate: 7.2,
      customer_name: '客户<&',
      delivery_terms: 'FOB Shenzhen',
      validity: '7days',
      payment_term: '30% deposit,70% before shipping.',
    }, [{
      line_no: 42,
      quote_to: '客户<&',
      country: '印度',
      customer_style: '分销商',
      qty: 100,
      unit: 'KPCS',
      material_code: 'MAT-001',
      ctk_mpn: '101010096',
      package_name: 'SOD32',
      application: 'Fridge',
      manufacturer: 'Vendor',
      manufacturer_mpn: 'MPN-A',
      die_size: '1x1',
      spq_reel: '3000',
      rate: 7.2,
      original_price_rmb: 12.5,
      original_price_usd: 1.74,
      final_price_rmb: 10.5,
      final_price_usd: 1.46,
      lead_time: '30days',
      remark: '备注<&',
    }])
    const files = unzipSync(buffer)
    const sheetXml = new TextDecoder().decode(files['xl/worksheets/sheet1.xml'])
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false, cellStyles: true })
    const sheet = workbook.Sheets[workbook.SheetNames[0]]

    expect(Object.keys(files).filter(path => path.startsWith('xl/media/'))).toEqual(['xl/media/image1.png'])
    expect(sheetXml).not.toContain('#VALUE!')
    expect(sheet.B5.v).toBe('Material Code')
    expect(sheet.C5.v).toBe('Material Name')
    expect(sheet.D5.v).toBe('Package')
    expect(sheet.E5.v).toBe('Price/RMB (KPCS)')
    expect(sheet.H4.v).toBe('FOB Shenzhen')
    expect(sheet.I4.v).toBe('7days')
    expect(sheet.J4.v).toBe('30% deposit,70% before shipping.')
    expect(sheet.B47.v).toBe('MAT-001')
    expect(sheet.C47.v).toBe('101010096')
    expect(sheet.D47.v).toBe('SOD32')
    expect(sheet.E47.v).toBe(10.5)
    expect(sheet.F47.v).toBe('Fridge')
    expect(sheet.G47.v).toBe('Vendor')
    expect(sheet.H47.v).toBe('MPN-A')
    expect(sheet.I47.v).toBe(100)
    expect(sheet.J47.v).toBe('1x1')
    expect(sheet.K47.v).toBe('3000')
    expect(sheet.L47.f).toBe('IF(E47="","",IFERROR(E47/$F$4,""))')
    expect(sheet.L47.v).toBe(1.46)
    expect(sheet.M47.f).toBe('IF(L47="","",IFERROR(L47/1000,""))')
    expect(sheet.M47.v).toBe(0.00146)
    const parsed = parseQuotationWorkbook(new Uint8Array(buffer), 'foreign-template.xlsx', { requireLatestTemplate: true })
    expect(parsed.lines[0]).toMatchObject({
      materialCode: 'MAT-001',
      ctkMpn: '101010096',
      packageName: 'SOD32',
      originalPriceRmb: 10.5,
      application: 'Fridge',
      manufacturer: 'Vendor',
      manufacturerMpn: 'MPN-A',
      qty: 100,
      dieSize: '1x1',
      spqReel: '3000',
      unit: 'kpcs',
    })
  })

  it('writes company website and salesperson contact into their dedicated fields', () => {
    const template = readFileSync(quotationTemplatePath())
    const salesCases = [
      { name: 'admin', email: 'admin@example.test', phone: '13800000001' },
      { name: '业务员无电话', email: 'sales01@example.test', phone: '' },
      { name: '业务员全空', email: '', phone: '' },
    ]

    for (const testCase of salesCases) {
      const buffer = buildQuotationTemplateWorkbook(template, {
        salesperson_name: testCase.name,
        salesperson_email: testCase.email,
        salesperson_phone: testCase.phone,
        customer_name: '客户A',
        delivery_terms: 'FOB Shenzhen',
        validity: '7days',
        payment_term: '30% deposit',
      }, [{
        line_no: 1,
        quote_to: '客户A',
        qty: 10,
        unit: 'KPCS',
        ctk_mpn: 'CTK-1',
        rate: 7.2,
        final_price_rmb: 8.8,
      }])
      const workbook = XLSX.read(buffer, { type: 'buffer' })
      const sheet = workbook.Sheets[workbook.SheetNames[0]]
      expect(sheet.I2.v).toBe(WEBSITE)
      expect(sheet.L4.v).toBe(testCase.name)
      expect(sheet.M4?.v || '').toBe(testCase.email)
      const phone = testCase.phone ? '+8613800000001' : ''
      for (const address of ['N4', 'O4', 'P4']) {
        expect(sheet[address]?.v || '').toBe(phone)
      }
    }
  })

  it('preserves full original template styles when patching uploaded Excel', () => {
    const template = readFileSync(quotationTemplatePath())
    const buffer = patchUploadedQuotationWorkbook(template, {
      customer_name: '测试客户',
      rate: 7.2,
      salesperson_email: 'tester01@example.test',
      salesperson_phone: '13800000000',
    }, [
      { line_no: 1, rate: 7.2, final_price_rmb: 39.6, final_price_usd: 5.87 },
      { line_no: 2, rate: 7.2, final_price_rmb: 24.0, final_price_usd: 3.56 },
    ])
    const files = unzipSync(buffer)
    expect(files['xl/styles.xml']).toBeDefined()
    expect(files['xl/worksheets/sheet1.xml']).toBeDefined()
    expect(files['xl/styles.xml']).toEqual(unzipSync(template)['xl/styles.xml'])
    const workbook = XLSX.read(buffer, { type: 'buffer' })
    const sheet = workbook.Sheets[workbook.SheetNames[0]]
    expect(sheet.I2.v).toBe(WEBSITE)
    expect(sheet.M4.v).toBe('tester01@example.test')
    expect(sheet.N4.v).toBe('+8613800000000')
    expect(sheet.E6.v).toBe(39.6)
    expect(sheet.E7.v).toBe(24.0)
    expect(sheet.L6.f).toBe('IF(E6="","",IFERROR(E6/$F$4,""))')
    expect(sheet.L6.v).toBe(5.5)
    expect(sheet.L7.v).toBe(3.33)
  })

  it('uses the contact the salesperson typed in the template, falling back to their name', () => {
    const template = readFileSync(quotationTemplatePath())
    const header = { customer_name: '客户A', salesperson_name: 'alice', salesperson_email: 'alice@example.test', delivery_terms: 'EXW Dongguan' }

    const withContact = XLSX.read(buildQuotationTemplateWorkbook(template, { ...header, contact_text: '张三 (Alex)' }, []), { type: 'buffer' })
    const sheetWith = withContact.Sheets[withContact.SheetNames[0]]

    expect(sheetWith.H4.v).toBe('EXW Dongguan')
    expect(sheetWith.L4.v).toBe('张三 (Alex)')
    expect(sheetWith.M4.v).toBe('alice@example.test')

    const withoutContact = XLSX.read(buildQuotationTemplateWorkbook(template, header, []), { type: 'buffer' })
    expect(withoutContact.Sheets['报价单'].L4.v).toBe('alice')
  })

  it('generates a clean blank template with EXW default trade terms', () => {
    const template = readFileSync(quotationTemplatePath())
    const buffer = buildQuotationTemplateWorkbook(template, {
      salesperson_email: 'sales02@example.test',
      salesperson_phone: '13900001111',
      payment_term: '30% deposit,and 70% before shipping',
    }, [], { blank: true })

    const workbook = XLSX.read(buffer, { type: 'buffer' })
    const sheet = workbook.Sheets[workbook.SheetNames[0]]

    expect(sheet.I2.v).toBe(WEBSITE)
    expect(sheet.H4.v).toBe('EXW Dongguan')
    expect(sheet.I4.v).toBe('________')
    expect(sheet.J4.v).toBe('30% deposit,and 70% before shipping')
    expect(sheet.L4.v).toBe('________')
    expect(sheet.M4.v).toBe('sales02@example.test')
    expect(sheet.N4.v).toBe('+8613900001111')
    expect(sheet.O4.v).toBe('+8613900001111')
    expect(sheet.P4.v).toBe('+8613900001111')
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false })
    expect(rows.slice(5).every(row => row.slice(1).every(cell => cell == null || String(cell).trim() === ''))).toBe(true)
  })

  it('guarantees the compact header layout and sufficient column width', () => {
    const sheet = _templateWorkbook().Sheets['报价单']
    expect(sheet.A2.v).toBe('Address:')
    expect(sheet.H2.v).toBe('Website:')
    expect(sheet.I2.v).toBe(WEBSITE)
    expect(sheet.A3.v).toBe('Customer')
    expect(sheet.D3.v).toBe('City')
    expect(sheet.F3.v).toBe('Exchange Rate')
    expect(sheet.J3.v).toBe('Payment Terms')
    expect(sheet.J4.v).toBe('30% deposit,and 70% before shipping')
    expect(sheet.L3.v).toBe('Contact')
    expect(sheet.M3.v).toBe('Email')
    expect(sheet.N3.v).toBe('Phone')
    expect(sheet.O3.v).toBe('WhatsApp')
    expect(sheet.P3.v).toBe('WeChat')
    expect(sheet.A5.v).toBe('S/N')
    expect(sheet['!cols'][12].width).toBeGreaterThanOrEqual(15)
  })

  it('prefers NUXT_QUOTATION_TEMPLATE_DIR and falls back to bundled templates when missing', () => {
    const prevDir = process.env.NUXT_QUOTATION_TEMPLATE_DIR
    const tempDir = mkdtempSync(join(tmpdir(), 'ctk-quotation-tpl-'))
    const customForeignPath = join(tempDir, '外贸销售报价单模板.xlsx')
    try {
      writeFileSync(customForeignPath, readFileSync(quotationTemplatePath()))
      process.env.NUXT_QUOTATION_TEMPLATE_DIR = tempDir

      expect(quotationTemplatePath('外贸销售报价单模板.xlsx')).toBe(customForeignPath)
      expect(quotationTemplatePath('内贸销售报价单模板.xlsx')).toMatch(/server\/templates\/内贸销售报价单模板\.xlsx$/u)
    } finally {
      if (prevDir === undefined) delete process.env.NUXT_QUOTATION_TEMPLATE_DIR
      else process.env.NUXT_QUOTATION_TEMPLATE_DIR = prevDir
      rmSync(tempDir, { recursive: true, force: true })
    }
  })

  it('preserves private template company website in I2 unless overridden by env', () => {
    const prevWebsite = process.env.NUXT_QUOTATION_COMPANY_WEBSITE
    const template = readFileSync(quotationTemplatePath())
    const files = unzipSync(template)
    const decoder = new TextDecoder('utf-8')
    const encoder = new TextEncoder()
    const customWebsite = 'https://custom.example.test'
    if (files['xl/sharedStrings.xml']) {
      files['xl/sharedStrings.xml'] = encoder.encode(
        decoder.decode(files['xl/sharedStrings.xml']).replaceAll(WEBSITE, customWebsite),
      )
    }
    files['xl/worksheets/sheet1.xml'] = encoder.encode(
      decoder.decode(files['xl/worksheets/sheet1.xml']).replaceAll(WEBSITE, customWebsite),
    )
    const privateTemplate = Buffer.from(zipSync(files))

    try {
      delete process.env.NUXT_QUOTATION_COMPANY_WEBSITE
      const exported = buildQuotationTemplateWorkbook(privateTemplate, {
        customer_name: '客户A',
        rate: 7.2,
      }, [{ line_no: 1, ctk_mpn: 'CTK-1', final_price_rmb: 72 }])
      const wb = XLSX.read(exported, { type: 'buffer' })
      expect(wb.Sheets[wb.SheetNames[0]].I2?.v).toBe(customWebsite)

      process.env.NUXT_QUOTATION_COMPANY_WEBSITE = 'https://override.example.test'
      const overridden = buildQuotationTemplateWorkbook(privateTemplate, {
        customer_name: '客户A',
        rate: 7.2,
      }, [{ line_no: 1, ctk_mpn: 'CTK-1', final_price_rmb: 72 }])
      const wbOverridden = XLSX.read(overridden, { type: 'buffer' })
      expect(wbOverridden.Sheets[wbOverridden.SheetNames[0]].I2?.v).toBe('https://override.example.test')
    } finally {
      if (prevWebsite === undefined) delete process.env.NUXT_QUOTATION_COMPANY_WEBSITE
      else process.env.NUXT_QUOTATION_COMPANY_WEBSITE = prevWebsite
    }
  })
})
