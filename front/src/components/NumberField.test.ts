// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import NumberField from './NumberField.vue'

function field(value: number | null, props: Record<string, unknown> = {}) {
  const wrapper = mount(NumberField, {
    props: { ...props, 'modelValue': value, 'onUpdate:modelValue': (next: number | null) => wrapper.setProps({ modelValue: next }) },
  })
  const input = wrapper.get('input')

  return {
    input,
    given: () => wrapper.emitted('update:modelValue')?.flat() ?? [],
    async type(text: string) {
      // Digit by digit, like the keyboard does...
      for (let i = 1; i <= text.length; i++) {
        input.element.value = text.slice(0, i)
        await input.trigger('input')
      }
    },
    leave: async () => {
      await input.trigger('change')
      await wrapper.vm.$nextTick()
    },
  }
}

describe('a number field', () => {
  it('gives the number when it is left, not each digit on the way', async () => {
    const { given, type, leave } = field(3000, { min: 500 })

    await type('4200')
    expect(given()).toEqual([])

    await leave()
    expect(given()).toEqual([4200])
  })

  it('stays within the limits and shows what was kept', async () => {
    const { input, given, type, leave } = field(3000, { min: 500, max: 6000 })

    await type('20')
    await leave()

    expect(given()).toEqual([500])
    expect(input.element.value).toBe('500')
  })

  it('goes back to what it was when left blank, unless blank means something', async () => {
    const kept = field(3000)
    await kept.type(' ')
    await kept.leave()
    expect(kept.given()).toEqual([])
    expect(kept.input.element.value).toBe('3000')

    const cleared = field(3000, { nullable: true })
    await cleared.type(' ')
    await cleared.leave()
    expect(cleared.given()).toEqual([null])
  })
})
