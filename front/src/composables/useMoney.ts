import { computed } from 'vue'
import { currencySymbol } from '@/lib/currency'
import { formatCurrency } from '@/lib/format'
import { useSettingsStore } from '@/stores'

/** Prices in the currency the tenant works with. */
export function useMoney() {
  const settings = useSettingsStore()
  const currency = computed(() => settings.settings.currency)
  const symbol = computed(() => currencySymbol(currency.value))

  return { currency, symbol, money: (value: number) => formatCurrency(value, currency.value) }
}
