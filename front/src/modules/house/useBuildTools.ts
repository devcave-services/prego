import type { BuildTool } from './buildTools'
import type { Point, WallSpot } from '@/domain/house'
import type { ThreeViewport } from '@/three/useThreeViewport'
import type { HouseInput, WallSide } from '@/types'
import * as THREE from 'three'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { FloorPlan, HouseDocument, LooseWall, PlanBuilder, PlanSnapper, rectBetween, WALL_THICKNESS_MM } from '@/domain/house'
import { formatNumber } from '@/lib/format'
import { BuildPreview, WallGrips } from '@/three/BuildPreview'
import { toMm } from '@/three/units'
import { isOpeningTool } from './buildTools'
import { clamp } from '@/lib/numbers'

export type BuildAction
  = | { type: 'room', a: Point, b: Point }
    | { type: 'wall', a: Point, b: Point }
    | { type: 'opening', spot: WallSpot, kind: 'door' | 'window' | 'passage' }
    | { type: 'demolish', spot: WallSpot }
    | { type: 'light', point: Point, free: boolean }

const OPENING_PREVIEW = { door: [800, 0, 2100], window: [1200, 1000, 2200], passage: [1000, 0, 2100] } as const
/** Pull of a wall on the pointer, in pixels. */
const SNAP_PX = 14
const WALL_PICK_PX = 18

interface Host {
  tool: () => BuildTool
  house: () => HouseInput
  /** Height of new walls. */
  wallHeight: () => number
  selectedRoom: () => string | null
  /** Drawn meshes a wall can be picked from (their hits beat the point of the floor behind them). */
  walls: () => THREE.Object3D[]
  /** Where a light put at this point ends up, and what to say about it. */
  light: (point: Point, free: boolean) => { at: Point, text: string }
  act: (action: BuildAction) => void
  moveWall: (roomUid: string, side: WallSide, line: number) => void
  /** A wall drag starts and ends: one undo step. */
  gesture: (active: boolean) => void
}

/** The pointer side of the building tools: turns presses and drags on the viewport into actions, with a preview and live sizes. */
export function useBuildTools(viewport: ThreeViewport, host: Host) {
  const preview = new BuildPreview()
  const grips = new WallGrips()
  viewport.scene.add(preview.group, grips.group)
  /** Sizes next to the pointer. */
  const tip = ref<{ x: number, y: number, text: string, bad: boolean } | null>(null)

  const canvas = viewport.renderer.domElement
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  let start: Point | null = null
  let pushing: { roomUid: string, side: WallSide, pointerId: number } | null = null

  function floorPoint(event: PointerEvent): Point | null {
    const hit = viewport.raycaster(event).ray.intersectPlane(floor, new THREE.Vector3())
    return hit && Math.abs(hit.x) < 90 && Math.abs(hit.z) < 90 ? { x: toMm(hit.x), z: toMm(hit.z) } : null
  }

  /** Millimetres of the plan under `pixels` of the screen, around a point. */
  function reach(point: Point, pixels: number): number {
    const camera = viewport.activeCamera()
    const height = canvas.clientHeight || 1
    if (camera instanceof THREE.OrthographicCamera)
      return ((camera.top - camera.bottom) / camera.zoom / height) * 1000 * pixels
    const distance = camera.position.distanceTo(new THREE.Vector3(point.x / 1000, 0, point.z / 1000))
    return ((2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / height) * 1000 * pixels
  }

  const options = (event: PointerEvent, point: Point) => ({ tolerance: Math.min(reach(point, SNAP_PX), 400), free: event.shiftKey })
  const builder = () => new PlanBuilder(new HouseDocument(host.house()))
  const snapper = () => new PlanSnapper(host.house())

  function spotAt(event: PointerEvent): WallSpot | null {
    const hit = viewport.pick(event, host.walls())
    const point = hit?.object.userData.wall ? { x: toMm(hit.point.x), z: toMm(hit.point.z) } : floorPoint(event)
    return point && builder().wallNear(point, Math.max(WALL_THICKNESS_MM * 2, Math.min(reach(point, WALL_PICK_PX), 500)))
  }

  function say(event: PointerEvent, text: string, bad = false) {
    const box = canvas.getBoundingClientRect()
    tip.value = { x: event.clientX - box.left, y: event.clientY - box.top, text, bad }
  }

  function reset() {
    start = null
    tip.value = null
    preview.clear()
    canvas.style.cursor = host.tool() === 'select' ? '' : 'crosshair'
  }

  const metres = (value: number) => `${formatNumber(value / 1000, 2)} m`

  function hover(event: PointerEvent) {
    const tool = host.tool()
    if (tool === 'room' || tool === 'wall') {
      const raw = floorPoint(event)
      if (!raw)
        return reset()
      if (!start)
        return preview.cursor(snapper().snap(raw, options(event, raw)))

      if (tool === 'room') {
        const end = snapper().snap(raw, options(event, raw))
        const rect = rectBetween(start, end)
        const problem = builder().roomProblem(start, end)
        preview.room(rect, host.wallHeight(), !problem)
        const [w, d] = [rect.maxX - rect.minX, rect.maxZ - rect.minZ]
        say(event, `${metres(w)} × ${metres(d)} · ${formatNumber(w * d / 1_000_000, 1)} m²`, Boolean(problem))
      }
      else {
        const end = snapper().wallEnd(start, raw, options(event, raw))
        preview.wall(start, end, WALL_THICKNESS_MM * 2, 0, host.wallHeight(), true)
        say(event, metres(Math.hypot(end.x - start.x, end.z - start.z)))
      }
      return
    }

    if (tool === 'light') {
      const raw = floorPoint(event)
      if (!raw)
        return reset()
      const { at, text } = host.light(raw, event.shiftKey)
      preview.cursor(at)
      return say(event, text)
    }

    const spot = spotAt(event)
    preview.clear()
    tip.value = null
    if (spot)
      hoverWall(event, spot, tool)
  }

  function hoverWall(event: PointerEvent, spot: WallSpot, tool: BuildTool) {
    const house = host.house()
    if (spot.kind === 'loose') {
      if (tool !== 'demolish')
        return say(event, 'Parede solta não recebe portas nem janelas', true)
      const wall = new LooseWall(house.walls.find(w => w.uid === spot.wallUid)!)
      return preview.wall(wall.from, wall.to, WALL_THICKNESS_MM * 2 + 20, 0, wall.wall.height_mm, false)
    }

    const plans = builder()
    const wall = new FloorPlan({ rooms: house.rooms, placements: [] }, new Map()).wall(house.rooms.find(r => r.uid === spot.roomUid)!, spot.side)
    const show = (from: number, to: number, bottom: number, top: number, ok: boolean) => preview.wall(wall.point(from, wall.line), wall.point(to, wall.line), WALL_THICKNESS_MM * 2 + 20, bottom, top, ok)
    const found = plans.openingAt(spot)

    if (tool === 'demolish') {
      if (found) {
        const room = house.rooms.find(r => r.uid === found.roomUid)!
        const from = (wall.horizontal ? room.x_mm : room.z_mm) + found.opening.offset_mm
        show(from, from + found.opening.width_mm, found.opening.sill_mm, found.opening.sill_mm + found.opening.height_mm, false)
        return say(event, 'Fechar a parede')
      }
      const stretch = plans.wallStretch(spot)
      if (stretch)
        show(stretch.from, stretch.to, 0, wall.room.height_mm, false)
    }
    else if (isOpeningTool(tool) && !found) {
      const [width, bottom, top] = OPENING_PREVIEW[tool]
      const half = Math.min(width, wall.length - 2 * WALL_THICKNESS_MM) / 2
      const at = clamp(wall.start + spot.along, wall.start + WALL_THICKNESS_MM + half, wall.end - WALL_THICKNESS_MM - half)
      show(at - half, at + half, bottom, top, true)
    }
  }

  function onDown(event: PointerEvent) {
    if (event.button !== 0)
      return

    const tool = host.tool()
    if (tool === 'select') {
      const side = viewport.pick(event, grips.group.children)?.object.userData.side as WallSide | undefined
      const roomUid = host.selectedRoom()
      if (!side || !roomUid)
        return
      pushing = { roomUid, side, pointerId: event.pointerId }
      viewport.setOrbitEnabled(false)
      canvas.setPointerCapture(event.pointerId)
      host.gesture(true)
      return
    }

    if (tool !== 'room' && tool !== 'wall')
      return
    const raw = floorPoint(event)
    if (!raw)
      return
    canvas.setPointerCapture(event.pointerId)
    start = snapper().snap(raw, options(event, raw))
    hover(event)
  }

  function onMove(event: PointerEvent) {
    if (pushing) {
      push(event)
      return
    }
    if (host.tool() !== 'select') {
      // Turning or panning the view with another button...
      if (event.buttons && !start)
        return
      hover(event)
      return
    }
    if (!event.buttons && grips.group.children.length)
      canvas.style.cursor = viewport.pick(event, grips.group.children) ? 'grab' : ''
  }

  function push(event: PointerEvent) {
    const point = floorPoint(event)
    if (!pushing || !point)
      return

    const { roomUid, side } = pushing
    const horizontal = side === 'top' || side === 'bottom'
    // The wall being dragged mustn't stick to itself...
    const others = { rooms: host.house().rooms.filter(r => r.uid !== roomUid), walls: host.house().walls }
    host.moveWall(roomUid, side, new PlanSnapper(others).line(horizontal, horizontal ? point.z : point.x, { ...options(event, point), tolerance: 60 }))
    const room = host.house().rooms.find(r => r.uid === roomUid)
    if (room)
      say(event, `${metres(room.width_mm)} × ${metres(room.depth_mm)}`)
  }

  function endPush() {
    pushing = null
    tip.value = null
    viewport.setOrbitEnabled(true)
    host.gesture(false)
  }

  /** The system took the pointer (a second finger, a system gesture): what was being drawn is dropped. */
  function onCancel() {
    if (pushing)
      endPush()
    else
      reset()
  }

  function onUp(event: PointerEvent) {
    if (pushing) {
      endPush()
      return
    }

    const tool = host.tool()
    if (event.button !== 0 || tool === 'select')
      return

    if (tool === 'room' || tool === 'wall') {
      const raw = floorPoint(event)
      const from = start
      reset()
      if (!from || !raw)
        return
      const end = tool === 'room' ? snapper().snap(raw, options(event, raw)) : snapper().wallEnd(from, raw, options(event, raw))
      // A click without a drag isn't a mistake worth a message...
      if (Math.hypot(end.x - from.x, end.z - from.z) >= 100)
        host.act({ type: tool, a: from, b: end })
      return
    }

    if (tool === 'light') {
      const point = floorPoint(event)
      reset()
      if (point)
        host.act({ type: 'light', point, free: event.shiftKey })
      return
    }

    const spot = spotAt(event)
    reset()
    if (spot)
      host.act(isOpeningTool(tool) ? { type: 'opening', spot, kind: tool } : { type: 'demolish', spot })
  }

  const onLeave = () => {
    if (!start && !pushing)
      reset()
  }

  /** Gives up the drag in progress; false when there was none. */
  function cancel(): boolean {
    const drawing = Boolean(start)
    reset()
    return drawing
  }

  const gripSize = (position: THREE.Vector3) => reach({ x: toMm(position.x), z: toMm(position.z) }, 8) / 1000

  function syncGrips() {
    const room = host.tool() === 'select' ? host.house().rooms.find(r => r.uid === host.selectedRoom()) : undefined
    if (!room) {
      grips.clear()
      return
    }

    const [cx, cz] = [room.x_mm + room.width_mm / 2, room.z_mm + room.depth_mm / 2]
    grips.show([
      { side: 'top', point: { x: cx, z: room.z_mm } },
      { side: 'bottom', point: { x: cx, z: room.z_mm + room.depth_mm } },
      { side: 'left', point: { x: room.x_mm, z: cz } },
      { side: 'right', point: { x: room.x_mm + room.width_mm, z: cz } },
    ], gripSize)
  }

  viewport.onFrame(() => grips.update(gripSize))
  watch(() => [host.tool(), host.selectedRoom(), host.house().rooms], syncGrips, { deep: true, immediate: true })
  watch(host.tool, (tool) => {
    reset()
    // While drawing, the left button draws and the right one turns the view...
    viewport.setDrawing(tool !== 'select')
  }, { immediate: true })

  onMounted(() => {
    canvas.addEventListener('pointerdown', onDown, { capture: true })
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onCancel)
    canvas.addEventListener('pointerleave', onLeave)
  })
  onBeforeUnmount(() => {
    canvas.removeEventListener('pointerdown', onDown, { capture: true })
    canvas.removeEventListener('pointermove', onMove)
    canvas.removeEventListener('pointerup', onUp)
    canvas.removeEventListener('pointercancel', onCancel)
    canvas.removeEventListener('pointerleave', onLeave)
    preview.clear()
    grips.clear()
  })

  return { tip, cancel, pushing: () => pushing !== null }
}
