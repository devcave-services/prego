import type { Designer } from './Designer'
import type { CameraView, DesignerGizmo } from './DesignerView'
import type { Ref } from 'vue'
import type { Shortcut } from '@/composables/useShortcuts'
import { useShortcuts } from '@/composables/useShortcuts'
import { partClipboard } from './partClipboard'

const CAMERAS: Record<string, CameraView> = { 1: '3d', 2: 'front', 3: 'side', 4: 'top' }
const GIZMOS: Record<string, DesignerGizmo> = { g: 'move', e: 'rotate', s: 'resize', p: 'fasten' }

/** The keyboard of the designer. */
export function useDesignerShortcuts(designer: Designer): void {
  const { editor: { history }, view, selection, motion, parts, models } = designer
  const toggles: Record<string, Ref<boolean>> = { f: view.fasteners, c: view.dimensions, x: view.xray, a: view.problems, m: view.magnet, t: motion.active }

  const ctrl: Record<string, Shortcut> = {
    z: event => (event.shiftKey ? history.redo() : history.undo()),
    y: () => history.redo(),
    a: () => selection.parts.set(designer.doc.value.parts.map(p => p.uid)),
    c: () => canCopy() && parts.copy(),
    x: () => canCopy() && parts.cut(),
    v: event => partClipboard.count.value > 0 && !motion.active.value && (event.shiftKey ? parts.pasteInPlace() : parts.paste()),
    d: () => (selection.object.value ? models.duplicate() : parts.duplicate()),
    s: () => void designer.save(),
  }

  /** Text selected on the page is what the browser should copy. */
  function canCopy(): boolean {
    return selection.uids.length > 0 && !motion.active.value && !window.getSelection()?.toString()
  }

  function remove() {
    if (selection.object.value)
      models.remove()
    else if (selection.fixingUid.value)
      parts.removeFixing()
    else
      parts.remove()
  }

  /** Out of one thing at a time: the test, the fastener, the fastening mode, the selection. */
  function escape() {
    if (motion.active.value)
      motion.active.value = false
    else if (selection.fixingUid.value)
      selection.fixingUid.value = null
    else if (view.gizmo.value === 'fasten')
      view.gizmo.value = 'move'
    else
      selection.select(null)
  }

  /** A quarter turn about the vertical; with Shift, tipped forward (about X). */
  function turn(event: KeyboardEvent) {
    if (motion.active.value)
      return
    if (selection.object.value)
      models.turn()
    else if (selection.uids.length)
      parts.turn(event.shiftKey ? 0 : 1)
  }

  useShortcuts({
    ctrl,
    plain: {
      ...Object.fromEntries(Object.entries(toggles).map(([key, shown]) => [key, () => { shown.value = !shown.value }])),
      ...Object.fromEntries(Object.entries(CAMERAS).map(([key, camera]) => [key, () => view.viewport.value?.setView(camera)])),
      ...Object.fromEntries(Object.entries(GIZMOS).map(([key, gizmo]) => [key, () => !motion.active.value && (view.gizmo.value = gizmo)])),
      delete: remove,
      backspace: remove,
      escape,
      home: () => view.frame(),
      r: turn,
    },
  })
}
