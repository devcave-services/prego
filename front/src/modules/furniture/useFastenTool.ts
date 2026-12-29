import type { Ref } from 'vue'
import type { Box, ManualFixing, Vec3 } from '@/engine'
import type { FurniturePart, HingeEdge, Material, PartFastener, PartFastenerKind } from '@/types'
import type { useThreeViewport } from '@/three/useThreeViewport'
import * as THREE from 'three'
import { computed, ref, shallowRef } from 'vue'
import { faceAxes, faceName, fastenerPoint, onFace, sizeOf } from '@/domain/furniture'
import { MaterialSpec } from '@/domain/material'
import { ownBox, partBox, PartSolid } from '@/engine'
import { isTilted, toOwnFrame } from '@/engine/rotation'
import { boundsOf } from '@/engine/solid'
import { uid } from '@/lib/format'
import { mm, toMm } from '@/three/units'

/** What the next click puts on a part. */
export interface FastenerChoice {
  kind: PartFastenerKind
  diameter_mm: number | null
  length_mm: number | null
}

/** How close (on screen, px) the pointer grabs a fastener, and (mm) a centre pulls it. */
const GRAB_PX = 12
const SNAP_MM = 8
const GRID_MM = 5
const NEAR_MM = 2

interface Spot {
  part: FurniturePart
  face: HingeEdge
  u_mm: number
  v_mm: number
}

/** What the pointer shows before the click. */
export interface FastenPreview {
  fixing: ManualFixing | null
  /** Distances from the part's edges, e.g. "15 × 120 mm". */
  at: string
  message?: string
  x: number
  y: number
}

/** The box of a part next to this one, seen from its own frame; where one is tilted, just the area they share. */
function beside(part: FurniturePart, other: FurniturePart): Box[] {
  if (isTilted(part) || isTilted(other)) {
    const shared = new PartSolid(part).touching(new PartSolid(other), NEAR_MM)
    return shared ? [boundsOf(shared.corners.map(p => toOwnFrame(part, p)))] : []
  }

  const [box, near] = [partBox(part), partBox(other)]
  return ([0, 1, 2] as const).every(a => near.min[a] <= box.max[a] + NEAR_MM && near.max[a] >= box.min[a] - NEAR_MM) ? [near] : []
}

/**
 * Pulls a spot on a face to where a joiner would drill: the middle of the part,
 * the middle of what it covers of another part, or (for welds) the seam. Away
 * from those it goes in steps of 5 mm.
 */
export function snapSpot(spot: Spot, parts: FurniturePart[], kind: PartFastenerKind): Spot {
  const box = ownBox(spot.part)
  const size = sizeOf(spot.part)
  const near = parts.filter(p => p.uid !== spot.part.uid).flatMap(p => beside(spot.part, p))
  const axes = faceAxes(spot.face)
  const point = toOwnFrame(spot.part, fastenerPoint(spot.part, spot))

  const pull = (value: number, axis: 0 | 1 | 2) => {
    const targets = [size[axis] / 2]
    for (const other of near) {
      // Only parts that are actually under the pointer (or right beside it) say where the middle is...
      if (axes.some(a => point[a] < other.min[a] - SNAP_MM || point[a] > other.max[a] + SNAP_MM))
        continue
      const from = Math.max(other.min[axis], box.min[axis])
      const to = Math.min(other.max[axis], box.max[axis])
      if (to > from)
        targets.push((from + to) / 2 - box.min[axis])
      if (kind === 'weld')
        targets.push(from - box.min[axis], to - box.min[axis])
    }
    const nearest = targets.reduce((best, t) => (Math.abs(t - value) < Math.abs(best - value) ? t : best))
    const snapped = Math.abs(nearest - value) <= SNAP_MM ? nearest : Math.round(value / GRID_MM) * GRID_MM

    return Math.round(Math.min(Math.max(snapped, 0), size[axis]) * 10) / 10
  }

  return { ...spot, u_mm: pull(spot.u_mm, axes[0]), v_mm: pull(spot.v_mm, axes[1]) }
}

/**
 * The "Fixar" mode of the 3D view: shows the fastener under the pointer with
 * what it would hold, puts it there on a click, and drags the ones already placed.
 */
export function useFastenTool(options: {
  viewport: ReturnType<typeof useThreeViewport>
  partsGroup: THREE.Group
  parts: () => FurniturePart[]
  materials: () => Map<number, Material>
  fixings: () => ManualFixing[]
  design: (partUid: string, fastener: PartFastener) => ManualFixing | null
  choice: () => FastenerChoice
  magnet: Ref<boolean>
  put: (partUid: string, fastener: PartFastener) => void
  select: (uid: string | null) => void
  gesture: (active: boolean) => void
}) {
  const { viewport } = options
  const canvas = viewport.renderer.domElement
  const preview = shallowRef<FastenPreview | null>(null)
  const hovered = ref<string | null>(null)
  let dragged: PartFastener | null = null
  let grabbed = false

  /** The flat face of a part under the pointer. */
  function spotAt(event: PointerEvent): Spot | { message: string } | null {
    const hit = viewport.pick(event, options.partsGroup.children)
    const part = hit && options.parts().find(p => p.uid === hit.object.userData.partUid)
    if (!hit?.face || !part)
      return null

    const size = sizeOf(part)
    // Shapes are drawn in unit space: undo the scale to know where the face really looks...
    const normal = new THREE.Vector3(hit.face.normal.x / size[0], hit.face.normal.y / size[1], hit.face.normal.z / size[2]).normalize().toArray()
    const axis = normal.reduce((best, n, a) => (Math.abs(n) > Math.abs(normal[best]!) ? a : best), 0)
    const round = MaterialSpec.of(options.materials().get(part.material_id)).sectionShape === 'round'
    const lengthwise = size.indexOf(Math.max(...size))
    if (Math.abs(normal[axis]!) < 0.99 && !(round && axis !== lengthwise))
      return { message: 'Esta é a face do corte em ângulo: fixe por uma das faces retas.' }

    const face = faceName(axis, normal[axis]!)
    const point = hit.point.toArray().map(metres => toMm(metres)) as Vec3
    const spot = { part, face, ...onFace(part, face, point) }
    // A round tube is drilled through its middle...
    if (round && axis !== lengthwise)
      spot[faceAxes(face)[0] === lengthwise ? 'v_mm' : 'u_mm'] = size[faceAxes(face).find(a => a !== lengthwise)!] / 2

    return options.magnet.value ? snapSpot(spot, options.parts(), options.choice().kind) : { ...spot, u_mm: Math.round(spot.u_mm), v_mm: Math.round(spot.v_mm) }
  }

  /** The placed fastener under the pointer, by its distance on screen: they're too thin to hit exactly. */
  function fixingAt(event: PointerEvent): ManualFixing | null {
    const rect = canvas.getBoundingClientRect()
    const camera = viewport.activeCamera()
    const onScreen = (p: Vec3) => {
      const v = new THREE.Vector3(...p.map(mm) as Vec3).project(camera)
      return new THREE.Vector2(rect.left + ((v.x + 1) / 2) * rect.width, rect.top + ((1 - v.y) / 2) * rect.height)
    }
    const pointer = new THREE.Vector2(event.clientX, event.clientY)
    const closest = new THREE.Vector2()
    const near = options.fixings().map((fixing) => {
      const line = new THREE.Line3(
        new THREE.Vector3(...onScreen(fixing.marker.head).toArray(), 0),
        new THREE.Vector3(...onScreen(fixing.marker.tip).toArray(), 0),
      )
      const at = line.closestPointToPoint(new THREE.Vector3(pointer.x, pointer.y, 0), true, new THREE.Vector3())
      return { fixing, distance: closest.set(at.x, at.y).distanceTo(pointer) }
    }).sort((a, b) => a.distance - b.distance)[0]

    return near && near.distance <= GRAB_PX ? near.fixing : null
  }

  function fastenerAt(spot: Spot, from: PartFastener | null): PartFastener {
    const base = from ?? { uid: 'preview', ...options.choice() }
    return { ...base, face: spot.face, u_mm: spot.u_mm, v_mm: spot.v_mm }
  }

  function describe(spot: Spot): string {
    const size = sizeOf(spot.part)
    const [u, v] = faceAxes(spot.face)
    const edge = (value: number, axis: 0 | 1 | 2) => Math.round(Math.min(value, size[axis] - value) * 10) / 10
    return `${edge(spot.u_mm, u).toLocaleString('pt-BR')} × ${edge(spot.v_mm, v).toLocaleString('pt-BR')} mm das bordas`
  }

  function show(event: PointerEvent, spot: ReturnType<typeof spotAt>, from: PartFastener | null = null) {
    const rect = canvas.getBoundingClientRect()
    const place = { x: event.clientX - rect.left, y: event.clientY - rect.top }
    if (!spot)
      preview.value = null
    else if ('message' in spot)
      preview.value = { fixing: null, at: '', message: spot.message, ...place }
    else
      preview.value = { fixing: options.design(spot.part.uid, fastenerAt(spot, from)), at: describe(spot), ...place }
  }

  function onDown(event: PointerEvent) {
    const fixing = fixingAt(event)
    grabbed = fixing !== null
    if (!fixing)
      return

    dragged = options.parts().find(p => p.uid === fixing.part_uid)?.fasteners.find(f => f.uid === fixing.uid) ?? null
    options.select(fixing.uid)
    options.gesture(true)
    viewport.setOrbitEnabled(false)
    canvas.setPointerCapture(event.pointerId)
    canvas.style.cursor = 'grabbing'
  }

  function onMove(event: PointerEvent) {
    if (dragged) {
      const spot = spotAt(event)
      show(event, spot, dragged)
      if (spot && !('message' in spot))
        options.put(spot.part.uid, { ...fastenerAt(spot, dragged) })
      return
    }
    // The camera is turning...
    if (event.buttons) {
      preview.value = null
      return
    }

    const fixing = fixingAt(event)
    hovered.value = fixing?.uid ?? null
    canvas.style.cursor = fixing ? 'grab' : 'crosshair'
    if (fixing)
      preview.value = null
    else
      show(event, spotAt(event))
  }

  /** True when a drag of this tool ended. */
  function onUp(event: PointerEvent): boolean {
    if (!dragged)
      return false

    dragged = null
    preview.value = null
    options.gesture(false)
    viewport.setOrbitEnabled(true)
    if (canvas.hasPointerCapture(event.pointerId))
      canvas.releasePointerCapture(event.pointerId)
    canvas.style.cursor = 'grab'

    return true
  }

  function onClick(event: PointerEvent) {
    // The press already picked the fastener under it...
    if (grabbed)
      return

    const spot = spotAt(event)
    if (!spot || 'message' in spot) {
      if (!spot)
        options.select(null)
      return
    }

    const fastener = { ...fastenerAt(spot, null), uid: uid() }
    options.put(spot.part.uid, fastener)
    options.select(fastener.uid)
    preview.value = null
  }

  function leave() {
    if (dragged)
      options.gesture(false)
    dragged = null
    grabbed = false
    hovered.value = null
    preview.value = null
    viewport.setOrbitEnabled(true)
    canvas.style.cursor = ''
  }

  return { preview, hovered: computed(() => hovered.value), onDown, onMove, onUp, onClick, leave }
}
