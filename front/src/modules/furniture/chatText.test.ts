import { describe, expect, it } from 'vitest'
import { chatBlocks, chatInlines } from './chatText'

describe('chatBlocks', () => {
  it('splits paragraphs, headings and lists', () => {
    const text = '### Estante\nMontei a estante\ncom 4 prateleiras.\n\n- **Laterais** em MDF\n- Fundo de `HDF 3 mm`\n1. Corte\n2. Montagem'

    expect(chatBlocks(text)).toEqual([
      { kind: 'heading', inlines: [{ text: 'Estante' }] },
      { kind: 'paragraph', inlines: [{ text: 'Montei a estante com 4 prateleiras.' }] },
      { kind: 'bullets', items: [[{ text: 'Laterais', bold: true }, { text: ' em MDF' }], [{ text: 'Fundo de ' }, { text: 'HDF 3 mm', code: true }]] },
      { kind: 'steps', items: [[{ text: 'Corte' }], [{ text: 'Montagem' }]] },
    ])
  })

  it('keeps markup as text, never HTML', () => {
    expect(chatInlines('<img src=x onerror=alert(1)> **ok**')).toEqual([
      { text: '<img src=x onerror=alert(1)> ' },
      { text: 'ok', bold: true },
    ])
  })
})
