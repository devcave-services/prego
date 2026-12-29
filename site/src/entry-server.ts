import type { Locale, PageName, Site } from './site'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import App from './App.vue'
import { llmsPath, llmsText } from './llms'
import { paths, siteAt } from './site'

const SITE = '__SITE_URL__'

export const addresses = Object.values(paths).flatMap(pages => Object.values(pages))

/** The same page in every language, for search engines to show the right one. */
export function alternates(page: PageName): Array<{ language: string, url: string }> {
  return [
    ...(Object.keys(paths) as Locale[]).map(language => ({ language, url: SITE + paths[language][page] })),
    { language: 'x-default', url: SITE + paths['pt-PT'][page] },
  ]
}

/** An llms.txt for each language, and where it goes. */
export function llms(): Promise<Array<{ path: string, text: string }>> {
  return Promise.all((Object.keys(paths) as Locale[]).map(async locale => ({ path: llmsPath(locale), text: await llmsText(locale, SITE) })))
}

export async function render(path: string): Promise<{ html: string, head: string, lang: string, page: PageName }> {
  const site = await siteAt(path)

  return { html: await renderToString(createSSRApp(App, { site })), head: head(site, path), lang: site.locale, page: site.page }
}

function head({ copy, locale, page }: Site, path: string): string {
  const { title, description } = copy.meta[page]
  const meta = (key: string, name: string, content: string) => `<meta ${key}="${name}" content="${escape(content)}" />`
  const lines = [
    `<title>${escape(title)}</title>`,
    meta('name', 'description', description),
    `<link rel="canonical" href="${SITE}${path}" />`,
    ...alternates(page).map(({ language, url }) => `<link rel="alternate" hreflang="${language}" href="${url}" />`),
    meta('property', 'og:url', SITE + path),
    meta('property', 'og:locale', locale === 'en' ? 'en_US' : locale.replace('-', '_')),
    meta('property', 'og:title', page === 'home' ? copy.hero.title : title),
    meta('property', 'og:description', description),
  ]

  if (page === 'home') {
    lines.push(
      data({
        '@type': 'SoftwareApplication',
        'name': 'Martellus',
        'applicationCategory': 'DesignApplication',
        'operatingSystem': 'Web',
        // The application's own language, whatever the site's is...
        'inLanguage': 'pt-BR',
        'url': SITE + path,
        description,
      }),
      data({
        '@type': 'FAQPage',
        'inLanguage': locale,
        'mainEntity': copy.questions.list.map(({ question, answer }) => ({
          '@type': 'Question',
          'name': question,
          'acceptedAnswer': { '@type': 'Answer', 'text': answer },
        })),
      }),
    )
  }

  return lines.join('\n    ')
}

function data(content: object): string {
  return `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...content }).replaceAll('<', '\\u003c')}</script>`
}

function escape(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
}
