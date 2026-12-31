import type { HouseSession } from './HouseSession'
import type { Shortcut } from '@/composables/useShortcuts'
import { useShortcuts } from '@/composables/useShortcuts'
import { BUILD_TOOLS } from '../buildTools'
import { placementClipboard } from './placementClipboard'

/** The keyboard of the house editor. */
export function useHouseShortcuts(house: HouseSession): void {
  const { editor: { history }, view, selection, placements, models } = house
  const remove = () => house.removeSelected()

  /** Out of one thing at a time: the drawing, the tool, the selection. */
  function escape() {
    if (view.tool.value === 'select')
      selection.leave()
    else if (!view.viewport.value?.cancelDrawing())
      view.tool.value = 'select'
  }

  function turn(event: KeyboardEvent) {
    if (selection.item.value)
      placements.turn(event.shiftKey ? -90 : 90)
    else
      models.turn()
  }

  const tools: Record<string, Shortcut> = Object.fromEntries(BUILD_TOOLS.map(({ key, value }) => [key.toLowerCase(), () => { view.tool.value = value }]))

  useShortcuts({
    ctrl: {
      z: event => (event.shiftKey ? history.redo() : history.undo()),
      y: () => history.redo(),
      s: () => void house.save(),
      d: () => house.duplicateSelected(),
      // Text selected on the page is what the browser should copy...
      c: () => Boolean(selection.item.value) && !window.getSelection()?.toString() && placements.copy(),
      v: () => placementClipboard.filled.value && placements.paste(),
    },
    plain: {
      ...tools,
      'delete': remove,
      'backspace': remove,
      escape,
      'r': turn,
      's': () => selection.object.value && (view.gizmo.value = 'scale'),
      'e': () => view.mode.value === '3d' && (view.gizmo.value = 'rotate'),
      'g': () => { view.gizmo.value = 'move' },
      'w': () => { view.fullWalls.value = !view.fullWalls.value },
      'n': () => { view.lit.value = !view.lit.value },
      'a': () => { view.problems.value = !view.problems.value },
      'm': () => { view.magnet.value = !view.magnet.value },
      '1': () => { view.mode.value = '3d' },
      '2': () => { view.mode.value = '2d' },
      'home': () => view.frame(),
    },
  })
}
