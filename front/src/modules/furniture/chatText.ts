/** A run of text in a chat reply, bold or as code. */
export interface ChatInline {
  text: string
  bold?: boolean
  code?: boolean
}

export type ChatBlock =
  | { kind: 'paragraph', inlines: ChatInline[] }
  | { kind: 'heading', inlines: ChatInline[] }
  | { kind: 'bullets', items: ChatInline[][] }
  | { kind: 'steps', items: ChatInline[][] }

const BULLET = /^\s*[-*•]\s+/
const STEP = /^\s*\d+[.)]\s+/
const HEADING = /^\s*#{1,6}\s+/

/**
 * The little Markdown the assistant writes (paragraphs, lists, headings, bold
 * and code) as blocks the chat renders with plain elements, never as HTML.
 */
export function chatBlocks(text: string): ChatBlock[] {
  const blocks: ChatBlock[] = []
  let paragraph: string[] = []

  const flush = () => {
    if (paragraph.length)
      blocks.push({ kind: 'paragraph', inlines: chatInlines(paragraph.join(' ')) })
    paragraph = []
  }

  for (const line of text.split('\n')) {
    const list = BULLET.test(line) ? 'bullets' : STEP.test(line) ? 'steps' : null

    if (!line.trim()) {
      flush()
    }
    else if (HEADING.test(line)) {
      flush()
      blocks.push({ kind: 'heading', inlines: chatInlines(line.replace(HEADING, '')) })
    }
    else if (list) {
      flush()
      const item = chatInlines(line.replace(list === 'bullets' ? BULLET : STEP, ''))
      const last = blocks.at(-1)
      if (last?.kind === list)
        last.items.push(item)
      else
        blocks.push({ kind: list, items: [item] })
    }
    else {
      paragraph.push(line.trim())
    }
  }
  flush()

  return blocks
}

export function chatInlines(text: string): ChatInline[] {
  const inlines: ChatInline[] = []
  const pattern = /\*\*(.+?)\*\*|`([^`]+)`/g
  let last = 0

  for (const match of text.matchAll(pattern)) {
    if (match.index > last)
      inlines.push({ text: text.slice(last, match.index) })
    inlines.push(match[1] !== undefined ? { text: match[1], bold: true } : { text: match[2]!, code: true })
    last = match.index + match[0].length
  }
  if (last < text.length)
    inlines.push({ text: text.slice(last) })

  return inlines
}
