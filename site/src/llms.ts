import type { PlanName } from './prices'
import type { Locale, PageName, Site } from './site'
import { prices } from './prices'
import { locales, paths, siteAt } from './site'

/** Where each language keeps its own: /llms.txt and /en/llms.txt. */
export const llmsPath = (locale: Locale) => `${paths[locale].home}llms.txt`

/**
 * The site in Markdown, for language models (https://llmstxt.org). Everything comes from the texts, pages and prices
 * the site itself shows, so it's never written by hand: each build makes it again.
 */
export async function llmsText(locale: Locale, address: string): Promise<string> {
  const { copy }: Site = await siteAt(paths[locale].home)
  const words = copy.llms
  const link = (name: string, path: string, about?: string) => `- [${name}](${address}${path})${about ? `: ${about}` : ''}`
  const others = (Object.keys(locales) as Locale[]).filter(other => other !== locale)

  return `${[
    '# Martellus',
    `> ${copy.meta.home.description}`,
    ...copy.assistant.text,
    `## ${words.pages}`,
    [
      ...(Object.keys(paths[locale]) as PageName[]).map(page => link(copy.meta[page].title, paths[locale][page], copy.meta[page].description)),
      link(`${words.app}: ${copy.nav.register}`, '/criar-conta'),
      link(`${words.app}: ${copy.nav.login}`, '/entrar'),
    ].join('\n'),
    `## ${words.features}`,
    copy.features.text,
    ...Object.values(copy.features.groups).flatMap(group => [
      `### ${group.title}`,
      group.text,
      group.list.map(({ name, text }) => `- **${name}**: ${text}`).join('\n'),
    ]),
    `## ${words.plans}`,
    copy.plans.text,
    Object.entries(copy.plans.list).map(([name, plan]) =>
      `- **${plan.name}** (${prices[name as PlanName][locale] ?? copy.plans.onRequest}): ${plan.text} ${plan.points.join('; ')}.`).join('\n'),
    `${copy.plans.included}: ${copy.plans.includes.join('; ')}.`,
    `## ${words.questions}`,
    ...copy.questions.list.flatMap(({ question, answer }) => [`### ${question}`, answer]),
    `## ${words.other}`,
    others.map(other => link(locales[other].name, llmsPath(other))).join('\n'),
  ].join('\n\n')}\n`
}
