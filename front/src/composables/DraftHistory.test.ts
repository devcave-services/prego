// @vitest-environment happy-dom
import type { EffectScope } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { DraftHistory } from './DraftHistory'

let scope: EffectScope
const draft = ref({ width: 870 })
let history: DraftHistory<{ width: number }>

async function change(width: number, wait = 1000) {
  draft.value.width = width
  await nextTick()
  vi.advanceTimersByTime(wait)
}

beforeEach(() => {
  vi.useFakeTimers()
  draft.value = { width: 870 }
  scope = effectScope()
  history = scope.run(() => new DraftHistory(draft))!
})
afterEach(() => {
  scope.stop()
  vi.useRealTimers()
})

describe('the history of a draft', () => {
  it('undoes only the last change, however soon, and can redo it', async () => {
    await change(710)
    await change(720, 50)

    history.undo()
    expect(draft.value.width).toBe(710)
    await change(710)
    history.redo()
    expect(draft.value.width).toBe(720)
    history.undo()
    history.undo()
    expect(draft.value.width).toBe(870)
  })

  it('makes one step of changes in a row, and of a whole gesture', async () => {
    await change(700, 50)
    await change(701, 50)
    await change(702)
    history.undo()
    expect(draft.value.width).toBe(870)

    history.pause()
    await change(600)
    await change(500)
    history.resume()
    history.undo()
    expect(draft.value.width).toBe(870)
  })

  it('counts nothing for a gesture that changed nothing', () => {
    history.pause()
    history.resume()
    expect(history.canUndo.value).toBe(false)
  })
})
