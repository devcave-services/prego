/** One Server-Sent Event: its name and its `data` lines joined. */
export interface ServerSentEvent {
  event: string
  data: string
}

/**
 * Reads a `text/event-stream` body as it arrives. `EventSource` can't send the
 * Bearer token or a POST body, so the assistant's stream comes through `fetch`.
 */
export async function* readEventStream(body: ReadableStream<Uint8Array>): AsyncGenerator<ServerSentEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  const parser = new EventStreamParser()

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done)
        break
      yield * parser.push(decoder.decode(value, { stream: true }))
    }
    yield * parser.push(`${decoder.decode()}\n\n`)
  }
  finally {
    reader.releaseLock()
  }
}

/** Splits chunks of an event stream into events, whatever the chunk boundaries. */
export class EventStreamParser {
  private buffer = ''

  push(chunk: string): ServerSentEvent[] {
    this.buffer += chunk.replace(/\r\n?/g, '\n')
    const blocks = this.buffer.split('\n\n')
    this.buffer = blocks.pop() ?? ''

    return blocks.map(parseBlock).filter((event): event is ServerSentEvent => event !== null)
  }
}

function parseBlock(block: string): ServerSentEvent | null {
  let event = 'message'
  const data: string[] = []

  for (const line of block.split('\n')) {
    if (!line || line.startsWith(':'))
      continue

    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '')

    if (field === 'event')
      event = value
    else if (field === 'data')
      data.push(value)
  }

  return data.length ? { event, data: data.join('\n') } : null
}
