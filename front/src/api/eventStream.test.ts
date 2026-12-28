import { describe, expect, it } from 'vitest'
import { EventStreamParser, readEventStream } from './eventStream'

describe('EventStreamParser', () => {
  it('reads events split across chunks', () => {
    const parser = new EventStreamParser()

    expect(parser.push('event: text\ndata: {"delta":"Ol')).toEqual([])
    expect(parser.push('á"}\n\nevent: done\r\n')).toEqual([{ event: 'text', data: '{"delta":"Olá"}' }])
    expect(parser.push('data: {}\r\n\r\n')).toEqual([{ event: 'done', data: '{}' }])
  })

  it('joins data lines, skips comments and defaults the event name', () => {
    const parser = new EventStreamParser()

    expect(parser.push(': ping\n\ndata: a\ndata: b\n\nevent: empty\n\n')).toEqual([{ event: 'message', data: 'a\nb' }])
  })
})

describe('readEventStream', () => {
  it('yields every event of a body, including one without the final blank line', async () => {
    const encoder = new TextEncoder()
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('event: action\ndata: {"id":"t1"}\n\nevent: upd'))
        controller.enqueue(encoder.encode('ate\ndata: </stream>'))
        controller.close()
      },
    })

    const events = []
    for await (const event of readEventStream(body))
      events.push(event)

    expect(events).toEqual([
      { event: 'action', data: '{"id":"t1"}' },
      { event: 'update', data: '</stream>' },
    ])
  })
})
