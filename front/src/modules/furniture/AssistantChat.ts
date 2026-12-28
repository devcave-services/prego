import type { AssistantClient } from '@/api'
import type { AssistantEntry, AssistantEvent, AssistantStatus, FurnitureInput } from '@/types'
import { ref } from 'vue'
import { ApiError } from '@/api'

export interface ChatAction {
  id: string
  label: string
  state: 'running' | 'ok' | 'failed'
}

export interface ChatMessage {
  id: number
  role: 'user' | 'assistant'
  text: string
  /** What the assistant did in this reply, in order. */
  actions: ChatAction[]
  state: 'done' | 'working' | 'failed' | 'stopped'
  error: string | null
}

/** What the chat needs from the designer that hosts it. */
export interface AssistantChatHost {
  /** The saved furniture the chat belongs to; null while it isn't saved yet. */
  furnitureId: () => number | null
  /** The draft as the editor holds it right now, and the problems its analysis found. */
  context: () => { furniture: FurnitureInput, issues: string[] }
  /** The assistant changed the furniture: apply it to the editor. */
  applyDraft: (furniture: FurnitureInput) => void
  onTurnStart?: () => void
  /** `changed`: whether the turn sent at least one new draft. */
  onTurnEnd?: (changed: boolean) => void
}

/** The calls the chat makes (an `AssistantClient`, or a fake in tests). */
export type AssistantApi = Pick<AssistantClient, 'status' | 'conversation' | 'clear' | 'send'>

export const MAX_MESSAGE_LENGTH = 4000

/**
 * The design assistant's chat for one furniture: loads what was said before,
 * sends a message with the editor's current draft, and plays back what the
 * assistant streams (its text, each tool it runs and every new draft) until it
 * finishes, fails or is stopped.
 */
export class AssistantChat {
  readonly messages = ref<ChatMessage[]>([])
  readonly status = ref<AssistantStatus | null>(null)
  readonly loading = ref(false)
  readonly working = ref(false)
  readonly loadError = ref<string | null>(null)

  private readonly client: AssistantApi
  private readonly host: AssistantChatHost
  private controller: AbortController | null = null
  private nextId = 1

  constructor(client: AssistantApi, host: AssistantChatHost) {
    this.client = client
    this.host = host
  }

  get configured(): boolean {
    return this.status.value?.configured ?? false
  }

  /** Reads the status and, for a saved furniture, its conversation so far. */
  async load(): Promise<void> {
    const furnitureId = this.host.furnitureId()
    this.loading.value = true
    this.loadError.value = null
    try {
      if (furnitureId === null) {
        this.status.value = await this.client.status()
        this.messages.value = []
        return
      }

      const { messages, ...status } = await this.client.conversation(furnitureId)
      this.status.value = status
      this.messages.value = messages.map(entry => this.fromEntry(entry))
    }
    catch (error) {
      this.loadError.value = ApiError.from(error).describe()
    }
    finally {
      this.loading.value = false
    }
  }

  /** Sends a message; resolves when the assistant's turn is over (finished, failed or stopped). */
  async send(text: string): Promise<void> {
    const message = text.trim().slice(0, MAX_MESSAGE_LENGTH)
    const furnitureId = this.host.furnitureId()
    if (!message || this.working.value || furnitureId === null)
      return

    this.messages.value.push(this.message('user', message, 'done'))
    this.messages.value.push(this.message('assistant', '', 'working'))
    // The reactive copy, so every change below reaches the view...
    const reply = this.messages.value.at(-1)!
    const turn = new TurnPlayback(reply)
    const controller = new AbortController()
    this.controller = controller
    this.working.value = true
    this.host.onTurnStart?.()

    try {
      const { furniture, issues } = this.host.context()
      for await (const event of this.client.send(furnitureId, { message, furniture, issues }, controller.signal)) {
        turn.apply(event)
        if (event.type === 'draft')
          this.host.applyDraft(event.furniture)
      }
      turn.end()
    }
    catch (error) {
      if (controller.signal.aborted) {
        turn.stop()
      }
      else {
        const failure = ApiError.from(error)
        if (failure.status === 503 && this.status.value)
          this.status.value = { ...this.status.value, configured: false }
        turn.fail(failure.describe())
      }
    }
    finally {
      this.controller = null
      this.working.value = false
      this.host.onTurnEnd?.(turn.changed)
    }
  }

  stop(): void {
    this.controller?.abort()
  }

  /** Stops the assistant and forgets the conversation (the furniture keeps every change). */
  async reset(): Promise<void> {
    const furnitureId = this.host.furnitureId()
    this.stop()
    if (furnitureId !== null)
      await this.client.clear(furnitureId)
    this.messages.value = []
  }

  private fromEntry(entry: AssistantEntry): ChatMessage {
    const message = this.message(entry.role, entry.text, 'done')
    message.actions = entry.actions.map((label, i) => ({ id: `history-${message.id}-${i}`, label, state: 'ok' }))
    return message
  }

  private message(role: ChatMessage['role'], text: string, state: ChatMessage['state']): ChatMessage {
    return { id: this.nextId++, role, text, actions: [], state, error: null }
  }
}

/** Folds the events of one turn into the assistant's reply. */
export class TurnPlayback {
  /** Whether the assistant sent at least one new draft. */
  changed = false

  private readonly reply: ChatMessage
  /** Text that comes after a tool call starts a new paragraph. */
  private breakBeforeText = false

  constructor(reply: ChatMessage) {
    this.reply = reply
  }

  apply(event: AssistantEvent): void {
    const reply = this.reply

    switch (event.type) {
      case 'text':
        if (this.breakBeforeText && reply.text.trim() && event.delta.trim())
          reply.text = `${reply.text.trimEnd()}\n\n`
        if (event.delta.trim())
          this.breakBeforeText = false
        reply.text += event.delta
        break
      case 'action':
        reply.actions.push({ id: event.id, label: event.label, state: 'running' })
        this.breakBeforeText = true
        break
      case 'action_done': {
        const action = reply.actions.find(a => a.id === event.id)
        if (action)
          action.state = event.ok ? 'ok' : 'failed'
        break
      }
      case 'draft':
        this.changed = true
        break
      case 'done':
        reply.state = 'done'
        break
      case 'error':
        this.fail(event.message)
        break
    }
  }

  /** The stream closed: without a `done` or `error`, the connection dropped mid-turn. */
  end(): void {
    if (this.reply.state === 'working')
      this.fail('A conexão com a API caiu antes de o assistente terminar.')
  }

  stop(): void {
    this.settleActions()
    this.reply.state = 'stopped'
  }

  fail(message: string): void {
    this.settleActions()
    this.reply.state = 'failed'
    this.reply.error = message
  }

  private settleActions(): void {
    for (const action of this.reply.actions) {
      if (action.state === 'running')
        action.state = 'failed'
    }
  }
}
