import type { AssistantConversation, AssistantEvent, AssistantStatus, AssistantTurnInput, FurnitureInput } from '@/types'
import type { ApiClient } from './ApiClient'

/** The design assistant: its status, and the chat of each furniture (`/furniture/{id}/assistant`). */
export class AssistantClient {
  private readonly http: ApiClient

  constructor(http: ApiClient) {
    this.http = http
  }

  status(): Promise<AssistantStatus> {
    return this.http.get<AssistantStatus>('/assistant')
  }

  conversation(furnitureId: number): Promise<AssistantConversation> {
    return this.http.get<AssistantConversation>(this.path(furnitureId))
  }

  /** Forgets the chat of a furniture; the furniture itself stays as it is. */
  clear(furnitureId: number): Promise<void> {
    return this.http.delete(this.path(furnitureId))
  }

  /** Sends one message and yields what the assistant does until it finishes the turn. */
  async* send(furnitureId: number, input: AssistantTurnInput, signal?: AbortSignal): AsyncGenerator<AssistantEvent> {
    for await (const { event, data } of this.http.stream(this.path(furnitureId), input, signal)) {
      const parsed = toAssistantEvent(event, data)
      if (parsed)
        yield parsed
    }
  }

  private path(furnitureId: number): string {
    return `/furniture/${furnitureId}/assistant`
  }
}

/** Maps one Server-Sent Event of the turn to an `AssistantEvent`; the stream's closing marker and unknown events give null. */
export function toAssistantEvent(event: string, data: string): AssistantEvent | null {
  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(data) as Record<string, unknown>
  }
  catch {
    return null
  }

  switch (event) {
    case 'text':
      return { type: 'text', delta: String(payload.delta ?? '') }
    case 'action':
      return { type: 'action', id: String(payload.id), name: String(payload.name), label: String(payload.label) }
    case 'action_done':
      return { type: 'action_done', id: String(payload.id), ok: payload.ok === true }
    case 'draft':
      return { type: 'draft', furniture: payload.furniture as FurnitureInput }
    case 'done':
      return { type: 'done' }
    case 'error':
      return { type: 'error', message: String(payload.message ?? 'O assistente parou com um erro.') }
    default:
      return null
  }
}
