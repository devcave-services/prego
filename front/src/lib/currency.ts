/** A currency the workshop can price in: its ISO 4217 code, name in Portuguese and symbol. */
export interface CurrencyOption {
  code: string
  name: string
  symbol: string
}

/** Shown first in the picker: the default, Brazil, its neighbours and the usual reference currencies. */
export const COMMON_CURRENCIES = ['EUR', 'BRL', 'USD', 'ARS', 'UYU', 'PYG', 'CLP', 'BOB', 'PEN', 'COP', 'MXN', 'GBP', 'CAD', 'CHF', 'JPY', 'CNY']

const names = new Intl.DisplayNames(['pt-BR'], { type: 'currency' })

/** Every currency the browser knows, the common ones first and the rest by name. */
export function currencyOptions(): CurrencyOption[] {
  const known = new Set(Intl.supportedValuesOf('currency'))
  const rest = [...known].filter(code => !COMMON_CURRENCIES.includes(code))
  const options = rest.map(currencyOption).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))

  return [...COMMON_CURRENCIES.filter(code => known.has(code)).map(currencyOption), ...options]
}

export function currencyOption(code: string): CurrencyOption {
  return { code, name: currencyName(code), symbol: currencySymbol(code) }
}

/** "Real brasileiro", "Dólar americano"…; the code itself when the browser has no name for it. */
export function currencyName(code: string): string {
  const name = names.of(code) ?? code
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** The symbol prices show in Brazilian formatting: "R$", "US$", "€", "¥"… */
export function currencySymbol(code: string): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: code })
    .formatToParts(0)
    .find(part => part.type === 'currency')
    ?.value ?? code
}
