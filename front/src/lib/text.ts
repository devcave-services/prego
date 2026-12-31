/** Without accents or capitals, for searching. */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/** Whether the text has every word of the query, in any order. */
export function matches(text: string, query: string): boolean {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  const plain = normalize(text)

  return words.every(word => plain.includes(word))
}

/** The text as part of a file name; empty when it has no letter or number. */
export function slug(text: string): string {
  return normalize(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}
