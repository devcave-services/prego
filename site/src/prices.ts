import type { Locale } from './site'

export type PlanName = 'solo' | 'workshop' | 'group'

/**
 * What each plan costs, as people read it: `{ 'pt-PT': '00 € por mês', 'en': '€00 a month' }`.
 * A plan, or a language, with nothing here says the price is on request.
 */
export const prices: Record<PlanName, Partial<Record<Locale, string>>> = {
  solo: {},
  workshop: {},
  group: {},
}
