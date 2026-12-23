// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TkQuotationGrid from '../packages/ui/TkQuotationGrid.vue'
import TkQuotationLineCards from '../packages/ui/TkQuotationLineCards.vue'

const UInputStub = {
  name: 'UInput',
  inheritAttrs: false,
  props: ['modelValue', 'type'],
  emits: ['update:modelValue', 'focus', 'blur'],
  template: '<input :type="type || \'text\'" :value="modelValue" v-bind="$attrs" @input="$emit(\'update:modelValue\', $event.target.value)" @focus="$emit(\'focus\', $event)" @blur="$emit(\'blur\', $event)" />',
}

const commonStubs = {
  UInput: UInputStub,
  UIcon: true,
  UBadge: true,
  UButton: true,
  UPopover: true,
  UInputMenu: true,
  USelectMenu: true,
  TkQuotationHistoryPrices: true,
}

describe('quotation price decimal input', () => {
  it('review mode uses text + decimal inputmode and keeps two-decimal intermediate values', async () => {
    const wrapper = mount(TkQuotationGrid, {
      props: {
        readonly: true,
        reviewPriceEditable: true,
        rate: 6.6,
        lines: [
          { id: 10, lineNo: 1, ctkMpn: 'TKBAT54A', originalPriceRmb: 33.2, reviewPriceRmb: 33.2 },
        ],
      },
      global: { stubs: commonStubs },
    })

    const input = wrapper.find('input[aria-label="第1行人民币单价"]')
    expect(input.exists()).toBe(true)
    expect(input.attributes('type')).toBe('text')
    expect(input.attributes('inputmode')).toBe('decimal')

    for (const typed of ['33.', '33.0', '33.05', '33.20', '33.259']) {
      await input.setValue(typed)
    }

    const emitted = wrapper.emitted('update:review-price').map((args) => args[0].priceRmb)
    expect(emitted).toEqual(['33.', '33.0', '33.05', '33.20', '33.25'])
  })

  it('edit mode preserves decimal draft while typing originalPriceRmb and customerTargetPriceRmb', async () => {
    const wrapper = mount(TkQuotationGrid, {
      props: {
        readonly: false,
        negotiation: true,
        rate: 6.6,
        lines: [
          { id: 11, lineNo: 1, ctkMpn: 'SS110', originalPriceRmb: 38, customerTargetPriceRmb: null },
        ],
      },
      global: { stubs: commonStubs },
    })

    const decimalInputs = wrapper.findAll('input[inputmode="decimal"]')
    expect(decimalInputs.length).toBe(2)
    for (const input of decimalInputs) {
      expect(input.attributes('type')).toBe('text')
    }

    const [targetInput, priceInput] = decimalInputs

    await priceInput.trigger('focus')
    await priceInput.setValue('33.')
    expect(priceInput.element.value).toBe('33.')
    await priceInput.setValue('33.05')
    expect(priceInput.element.value).toBe('33.05')
    await priceInput.setValue('33.20')
    expect(priceInput.element.value).toBe('33.20')
    await priceInput.trigger('blur')

    const updates = wrapper.emitted('update:lines')
    expect(updates[updates.length - 1][0][0].originalPriceRmb).toBe(33.2)

    await targetInput.trigger('focus')
    await targetInput.setValue('31.05')
    expect(targetInput.element.value).toBe('31.05')
    await targetInput.trigger('blur')
    expect(wrapper.emitted('update:lines').at(-1)[0][0].customerTargetPriceRmb).toBe(31.05)
  })

  it('mobile review card input uses text + decimal inputmode and sanitizes decimals', async () => {
    const wrapper = mount(TkQuotationLineCards, {
      props: {
        reviewPriceEditable: true,
        lines: [
          { id: 12, lineNo: 2, ctkMpn: 'TKBAT54A', originalPriceRmb: 33.2, reviewPriceRmb: 33.2 },
        ],
      },
      global: { stubs: commonStubs },
    })

    const input = wrapper.find('input[aria-label="第2行人民币单价"]')
    expect(input.exists()).toBe(true)
    expect(input.attributes('type')).toBe('text')
    expect(input.attributes('inputmode')).toBe('decimal')

    await input.setValue('33.05')
    await input.setValue('33.20')
    await input.setValue('33.259')
    expect(wrapper.emitted('update:review-price').map((args) => args[0].priceRmb)).toEqual(['33.05', '33.20', '33.25'])
  })
})
