import type { AssistantApi, AssistantChatHost } from './AssistantChat'
import type { AssistantEvent, FurnitureInput } from '@/types'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api'
import { blankFurniture } from '@/domain/furniture'
import { AssistantChat } from './AssistantChat'

const nicho: FurnitureInput = { ...blankFurniture(), name: 'Nicho', width_mm: 600 }

function fakeApi(events: AssistantEvent[] | (() => AsyncGenerator<AssistantEvent>)): AssistantApi & { sent: unknown[] } {
  const sent: unknown[] = []
  return {
    sent,
    status: async () => ({ configured: true, model: 'fake' }),
    conversation: async () => ({
      configured: true,
      model: 'fake',
      messages: [
        { role: 'user', text: 'Um nicho', actions: [] },
        { role: 'assistant', text: 'Pronto.', actions: ['Adicionou 4 peças'] },
      ],
    }),
    clear: vi.fn(async () => {}),
    send: (_id, input, signal) => {
      sent.push(input)
      if (typeof events === 'function')
        return events()
      return (async function* () {
        for (const event of events) {
          if (signal?.aborted)
            throw new DOMException('Aborted', 'AbortError')
          yield event
        }
      })()
    },
  }
}

function host(overrides: Partial<AssistantChatHost> = {}): AssistantChatHost & { drafts: FurnitureInput[], ends: boolean[] } {
  const drafts: FurnitureInput[] = []
  const ends: boolean[] = []
  return {
    drafts,
    ends,
    furnitureId: () => 7,
    context: () => ({ furniture: blankFurniture(), issues: ['Sem peças'] }),
    applyDraft: furniture => drafts.push(furniture),
    onTurnEnd: changed => ends.push(changed),
    ...overrides,
  }
}

describe('AssistantChat', () => {
  it('loads the conversation with what each reply did', async () => {
    const chat = new AssistantChat(fakeApi([]), host())
    await chat.load()

    expect(chat.configured).toBe(true)
    expect(chat.messages.value.map(m => [m.role, m.text, m.actions.map(a => a.label)])).toEqual([
      ['user', 'Um nicho', []],
      ['assistant', 'Pronto.', ['Adicionou 4 peças']],
    ])
  })

  it('plays a turn back: text, actions, drafts for the editor and the end', async () => {
    const api = fakeApi([
      { type: 'text', delta: 'Vou montar ' },
      { type: 'text', delta: 'o nicho.' },
      { type: 'action', id: 't1', name: 'add_parts', label: 'Adicionou 4 peças' },
      { type: 'action_done', id: 't1', ok: true },
      { type: 'draft', furniture: nicho },
      { type: 'action', id: 't2', name: 'add_parts', label: 'Adicionou 1 peça' },
      { type: 'action_done', id: 't2', ok: false },
      { type: 'text', delta: 'Pronto!' },
      { type: 'done' },
    ])
    const designer = host()
    const chat = new AssistantChat(api, designer)

    await chat.send('  Um nicho de parede  ')

    expect(api.sent).toEqual([{ message: 'Um nicho de parede', furniture: blankFurniture(), issues: ['Sem peças'] }])
    expect(designer.drafts).toEqual([nicho])
    expect(designer.ends).toEqual([true])
    expect(chat.working.value).toBe(false)

    const [question, reply] = chat.messages.value
    expect(question).toMatchObject({ role: 'user', text: 'Um nicho de parede' })
    expect(reply).toMatchObject({ role: 'assistant', state: 'done', text: 'Vou montar o nicho.\n\nPronto!' })
    expect(reply!.actions.map(a => a.state)).toEqual(['ok', 'failed'])
  })

  it('shows the error the assistant sends and a dropped connection', async () => {
    const failing = new AssistantChat(fakeApi([{ type: 'error', message: 'Limite da Mistral' }]), host())
    await failing.send('Oi')
    expect(failing.messages.value[1]).toMatchObject({ state: 'failed', error: 'Limite da Mistral' })

    const dropped = new AssistantChat(fakeApi([{ type: 'action', id: 't1', name: 'get_furniture', label: 'Leu o móvel' }]), host())
    await dropped.send('Oi')
    expect(dropped.messages.value[1]).toMatchObject({ state: 'failed', error: expect.stringContaining('caiu') })
    expect(dropped.messages.value[1]!.actions[0]!.state).toBe('failed')
  })

  it('marks the assistant unconfigured on a 503', async () => {
    const api = fakeApi(async function* () {
      throw new ApiError(503, 'O assistente não está configurado: defina MISTRAL_API_KEY na API.')
    })
    const chat = new AssistantChat(api, host())
    await chat.load()
    await chat.send('Oi')

    expect(chat.configured).toBe(false)
    expect(chat.messages.value.at(-1)).toMatchObject({ state: 'failed', error: expect.stringContaining('MISTRAL_API_KEY') })
  })

  it('stops a turn and keeps the drafts already applied', async () => {
    let release!: () => void
    const api = fakeApi(async function* () {
      yield { type: 'draft', furniture: nicho } as AssistantEvent
      await new Promise<void>((resolve) => {
        release = resolve
      })
      throw new DOMException('Aborted', 'AbortError')
    })
    const designer = host()
    const chat = new AssistantChat(api, designer)

    const turn = chat.send('Uma estante')
    await vi.waitFor(() => expect(designer.drafts).toHaveLength(1))
    expect(chat.working.value).toBe(true)
    chat.stop()
    release()
    await turn

    expect(chat.messages.value[1]!.state).toBe('stopped')
    expect(designer.ends).toEqual([true])
  })

  it('needs a saved furniture and ignores blank messages', async () => {
    const api = fakeApi([{ type: 'done' }])
    const unsaved = new AssistantChat(api, host({ furnitureId: () => null }))
    await unsaved.load()
    await unsaved.send('Oi')
    expect(unsaved.messages.value).toEqual([])

    const chat = new AssistantChat(api, host())
    await chat.send('   ')
    expect(api.sent).toEqual([])
  })

  it('clears the conversation', async () => {
    const api = fakeApi([{ type: 'done' }])
    const chat = new AssistantChat(api, host())
    await chat.send('Oi')
    await chat.reset()

    expect(api.clear).toHaveBeenCalledWith(7)
    expect(chat.messages.value).toEqual([])
  })
})
