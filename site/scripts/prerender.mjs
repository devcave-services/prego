// Writes every page in every language as an HTML file, so search engines and link previews read it without running
// anything, the sitemap that lists them, and the llms.txt files that sum them up for language models.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { addresses, alternates, llms, render } from '../dist-ssr/entry-server.js'

const dist = new URL('../dist/', import.meta.url)
const template = await readFile(new URL('index.html', dist), 'utf8')
const urls = []

for (const slot of ['<html lang="pt-PT">', '<!--head-->', '<!--app-->']) {
  if (!template.includes(slot))
    throw new Error(`index.html has no ${slot}`)
}

for (const path of addresses) {
  const { html, head, lang, page } = await render(path)
  const folder = new URL(`.${path}`, dist)
  await mkdir(folder, { recursive: true })
  // Functions, because "$" in the text would mean something to replace()...
  await writeFile(new URL('index.html', folder), template
    .replace('<html lang="pt-PT">', `<html lang="${lang}">`)
    .replace('<!--head-->', () => head)
    .replace('<!--app-->', () => html))

  const links = alternates(page).map(({ language, url }) => `<xhtml:link rel="alternate" hreflang="${language}" href="${url}"/>`).join('')
  urls.push(`  <url><loc>__SITE_URL__${path}</loc>${links}</url>`)
}

await writeFile(new URL('sitemap.xml', dist), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`)
for (const { path, text } of await llms())
  await writeFile(new URL(`.${path}`, dist), text)

await rm(new URL('../dist-ssr', import.meta.url), { recursive: true })
console.log(`prerendered ${addresses.length} pages`)
