// @vitest-environment happy-dom
import type { VueWrapper } from '@vue/test-utils'
import type { HouseInput, Room, SceneModel } from '@/types'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick } from 'vue'
import { toast } from 'vue-sonner'
import { clone, useFurnitureStore } from '@/stores'
import { furnitureSeed } from '@/test/fixtures/furniture'
import { housesSeed } from '@/test/fixtures/houses'
import { HouseSession } from './HouseSession'
import { useHouseShortcuts } from './useHouseShortcuts'

vi.mock('vue-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }))
vi.mock('vue-router', () => ({ onBeforeRouteLeave: vi.fn() }))

const plant = { id: 7, name: 'Planta', width_mm: 400, height_mm: 900, depth_mm: 400 } as SceneModel

let house: HouseSession
let page: VueWrapper

beforeEach(() => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  useFurnitureStore().items = clone(furnitureSeed)
  page = mount(defineComponent({
    setup() {
      house = new HouseSession(clone(housesSeed[0]!) as HouseInput, 1)
      useHouseShortcuts(house)
      return () => null
    },
  }))
})
afterEach(() => {
  page.unmount()
  vi.useRealTimers()
  vi.clearAllMocks()
})

/** Whether the editor took the key from the browser. */
async function press(key: string, options: KeyboardEventInit = {}, target: Element = document.body): Promise<boolean> {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
  target.dispatchEvent(event)
  await nextTick()

  return event.defaultPrevented
}

/** Lets the undo history take note of the last change. */
async function settle() {
  await nextTick()
  vi.advanceTimersByTime(1000)
}

const furnitureAt = (index: number) => house.draft.value.placements[index]!
const pick = (kind: 'placement' | 'room', uid: string) => house.selection.select({ kind, uid })
const roomWithOpening = () => house.draft.value.rooms.find(r => r.openings.length)!
const centreOf = (room: Room) => ({ x: Math.round(room.x_mm + room.width_mm / 2), z: Math.round(room.z_mm + room.depth_mm / 2) })

describe('the keyboard of the house editor', () => {
  it('chooses building tools, and Esc puts them away', async () => {
    await press('c')
    expect(house.view.tool.value).toBe('room')

    await press('Escape')
    expect(house.view.tool.value).toBe('select')
  })

  it('puts the warning colours away and back', async () => {
    await press('a')
    expect(house.view.problems.value).toBe(false)
    await press('a')
    expect(house.view.problems.value).toBe(true)
  })

  it('turns only in 3D and scales only imported models', async () => {
    await press('s')
    expect(house.view.gizmo.value).toBe('move')
    await press('2')
    await press('e')
    expect(house.view.gizmo.value).toBe('move')
    await press('1')
    await press('e')
    expect(house.view.gizmo.value).toBe('rotate')
  })

  it('removes the furniture but never a room, and goes from an opening to its room', async () => {
    const { uid } = furnitureAt(0)
    pick('placement', uid)
    await press('Delete')
    expect(house.doc.value.placement(uid)).toBeUndefined()
    expect(house.selection.target.value).toBeNull()

    const room = roomWithOpening()
    pick('room', room.uid)
    await press('Delete')
    expect(house.doc.value.room(room.uid)).toBeDefined()

    house.selection.select({ kind: 'opening', uid: room.openings[0]!.uid, roomUid: room.uid })
    await press('Escape')
    expect(house.selection.target.value).toEqual({ kind: 'room', uid: room.uid })
    await press('Escape')
    expect(house.selection.target.value).toBeNull()
  })

  it('leaves Ctrl+C to the browser with no furniture selected, and pastes a copy selected', async () => {
    expect(await press('c', { ctrlKey: true })).toBe(false)
    expect(house.view.tool.value).toBe('select')

    const { uid, furniture_id } = furnitureAt(0)
    const before = house.draft.value.placements.length
    pick('placement', uid)
    expect(await press('c', { ctrlKey: true })).toBe(true)
    expect(await press('v', { ctrlKey: true })).toBe(true)

    expect(house.draft.value.placements).toHaveLength(before + 1)
    expect(house.selection.item.value?.uid).not.toBe(uid)
    expect(house.selection.item.value?.placement.furniture_id).toBe(furniture_id)
  })

  it('does nothing while something is being typed', async () => {
    const input = document.body.appendChild(document.createElement('input'))
    await press('c', {}, input)
    expect(house.view.tool.value).toBe('select')
    input.remove()
  })
})

describe('the house editor', () => {
  it('undoes a whole drag at once, even with a pause in the middle', async () => {
    const { uid, x_mm, z_mm } = furnitureAt(0)
    house.view.magnet.value = false
    house.gesture(true)
    house.placements.move(uid, { x: x_mm + 50, z: z_mm })
    await settle()
    house.placements.move(uid, { x: x_mm + 90, z: z_mm })
    await settle()
    house.gesture(false)
    await settle()
    expect(house.doc.value.placement(uid)?.x_mm).toBe(x_mm + 90)

    house.editor.history.undo()
    expect(house.doc.value.placement(uid)?.x_mm).toBe(x_mm)
  })

  it('puts new models beside each other in the middle of the selected room', () => {
    const room = house.draft.value.rooms.at(-1)!
    pick('room', room.uid)
    house.insertModel(plant)
    pick('room', room.uid)
    house.insertModel(plant)

    const { x, z } = centreOf(room)
    expect(house.draft.value.objects.slice(-2).map(o => [o.x_mm, o.y_mm, o.z_mm])).toEqual([[x, 0, z], [x + 400, 0, z]])
    expect(house.selection.object.value?.uid).toBe(house.draft.value.objects.at(-1)!.uid)
  })

  it('selects the room that was drawn, and tells what is wrong with the selected thing', () => {
    house.building.act({ type: 'room', a: { x: 40000, z: 40000 }, b: { x: 43000, z: 42000 } })
    const room = house.selection.room.value!
    expect([room.width_mm, room.depth_mm]).toEqual([3000, 2000])

    const { uid } = furnitureAt(0)
    house.doc.value.updatePlacement(uid, { x_mm: -50000 })
    pick('placement', uid)
    expect(house.selection.issues.value.map(i => i.code)).toContain('outside')
  })

  it('keeps the furniture of a room that is removed', () => {
    const room = house.plan.value.room(furnitureAt(0).room_uid)!
    const before = house.draft.value.placements.length
    pick('room', room.uid)
    house.building.removeRoom()

    expect(house.doc.value.room(room.uid)).toBeUndefined()
    expect(house.draft.value.placements).toHaveLength(before)
  })

  it('asks for a name before saving', async () => {
    house.draft.value.name = '  '
    await house.save()

    expect(toast.error).toHaveBeenCalledWith('Dê um nome à planta antes de salvar.')
    expect(house.editor.state.value).toBe('dirty')
  })
})
