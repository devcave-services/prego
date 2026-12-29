import { describe, expect, it } from 'vitest'
import { COMMON_CURRENCIES, currencyName, currencyOptions, currencySymbol } from './currency'
import { formatCurrency } from './format'

describe('currencies', () => {
  it('lists every ISO currency once, the common ones first', () => {
    const options = currencyOptions()
    const codes = options.map(o => o.code)

    expect(codes.slice(0, 3)).toEqual(['EUR', 'BRL', 'USD'])
    expect(codes.length).toBeGreaterThan(100)
    expect(new Set(codes).size).toBe(codes.length)
    expect(codes).toEqual(expect.arrayContaining(['ARS', 'JPY', 'ZAR']))
    expect(codes.slice(0, COMMON_CURRENCIES.length)).toEqual(COMMON_CURRENCIES)
  })

  it('names and symbols come out in Portuguese formatting', () => {
    expect(currencyName('BRL')).toBe('Real brasileiro')
    expect(currencySymbol('BRL')).toBe('R$')
    expect(currencySymbol('USD')).toBe('US$')
    expect(currencySymbol('EUR')).toBe('€')
  })

  it('formats each currency with its own decimals', () => {
    // Intl puts a no-break space between the symbol and the number...
    const plain = (text: string) => text.replace(/\s/g, ' ')
    expect(plain(formatCurrency(1234.5, 'BRL'))).toBe('R$ 1.234,50')
    expect(plain(formatCurrency(1234.5, 'JPY'))).toBe('JP¥ 1.235')
  })
})
