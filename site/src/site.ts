import type { InjectionKey } from 'vue'
import type { Copy } from './i18n/pt-PT'
import { inject } from 'vue'

export type Locale = 'pt-PT' | 'en'
export type PageName = 'home' | 'features' | 'plans' | 'contact'

export const locales: Record<Locale, { name: string, short: string }> = {
  'pt-PT': { name: 'Português', short: 'PT' },
  'en': { name: 'English', short: 'EN' },
}

/** Every page there is, and its address: each becomes an HTML file of its own. */
export const paths: Record<Locale, Record<PageName, string>> = {
  'pt-PT': { home: '/', features: '/funcionalidades/', plans: '/planos/', contact: '/contacto/' },
  'en': { home: '/en/', features: '/en/features/', plans: '/en/plans/', contact: '/en/contact/' },
}

const copies: Record<Locale, () => Promise<{ default: Copy }>> = {
  'pt-PT': () => import('./i18n/pt-PT'),
  'en': () => import('./i18n/en'),
}

export interface Site {
  locale: Locale
  page: PageName
  copy: Copy
}

export async function siteAt(pathname: string): Promise<Site> {
  const path = pathname.endsWith('/') ? pathname : `${pathname}/`
  for (const locale of Object.keys(paths) as Locale[]) {
    for (const page of Object.keys(paths[locale]) as PageName[]) {
      if (paths[locale][page] === path)
        return { locale, page, copy: (await copies[locale]()).default }
    }
  }

  return { locale: 'pt-PT', page: 'home', copy: (await copies['pt-PT']()).default }
}

export const siteKey: InjectionKey<Site> = Symbol('site')

export function useSite() {
  const site = inject(siteKey)!

  return { ...site, path: (page: PageName) => paths[site.locale][page] }
}

/** In production the site's server sends these to the app, wherever it is (`APP_URL`). */
const app = import.meta.env.DEV ? 'http://127.0.0.1:5173' : ''
export const links = {
  login: app ? `${app}/login` : '/entrar',
  register: app ? `${app}/cadastro` : '/criar-conta',
}
