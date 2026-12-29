<script setup lang="ts">
import type { FastenerKind, FastenerMarker, ManualFixing, SlideRail, Vec3 } from '@/engine'
import type { MechanismFrame, RigidTransform } from '@/engine/kinematics'
import type { Matrix } from '@/engine/rotation'
import type { FurnitureSimulation } from '@/physics/simulation'
import type { FaceHandle } from '@/three/ResizeHandles'
import type { CameraView, DesignerGizmo } from '@/modules/furniture/designer/DesignerView'
import type { FurniturePart, Material, Mounting, PartFastener, SceneObject } from '@/types'
import { Bolt, Crosshair, Focus, Magnet, Move, Pencil, Play, RotateCw, Ruler, Scaling, ScanEye } from '@lucide/vue'
import * as THREE from 'three'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import FasteningToolbar from '@/modules/furniture/components/FasteningToolbar.vue'
import { useFastenTool } from '@/modules/furniture/useFastenTool'
import type { FastenerChoice } from '@/modules/furniture/useFastenTool'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { groupBox, GroupStretch } from '@/domain/furniture'
import { MaterialSpec } from '@/domain/material'
import { partBox, snapOffset } from '@/engine'
import { valueToward } from '@/engine/kinematics'
import { isTilted, quaternionOf } from '@/engine/rotation'
import { hardwareKindLabels, formatMm, formatNumber } from '@/lib/format'
import { boundingBox } from '@/lib/parts'
import { clearGroup } from '@/three/dispose'
import { buildDimensions } from '@/three/dimensions'
import { buildFastenerMarkers, FASTENER_COLORS } from '@/three/fasteners'
import { applyEdgePalette, buildSlideRails, posePartMeshes, syncPartMeshes } from '@/three/furniture'
import { models, objectUidOf, syncSceneObjects } from '@/three/models'
import { ObjectDrag, showObjectHandles, surfaceUnder } from '@/three/ObjectDrag'
import type { ObjectGizmo } from '@/three/ObjectDrag'
import { ResizeHandles } from '@/three/ResizeHandles'
import { createLabel, createWall, labelColors } from '@/three/scene'
import { mm, toMm } from '@/three/units'
import { useThreeViewport } from '@/three/useThreeViewport'

const props = defineProps<{
  parts: FurniturePart[]
  materials: Map<number, Material>
  /** Imported models standing on the furniture, only for looks. */
  objects: SceneObject[]
  selectedObjectUid: string | null
  selectedUids: string[]
  levels: Map<string, 'warning' | 'error'>
  mounting: Mounting
  markers: FastenerMarker[]
  /** Markers of the selected joint, drawn bigger. */
  highlighted: FastenerMarker[]
  /** Fasteners the user placed, which can be dragged in the fasten mode. */
  fixings: ManualFixing[]
  /** What a fastener would hold if it were put on this part. */
  designFixing: (partUid: string, fastener: PartFastener) => ManualFixing | null
  /** Bodies of the drawer slides. */
  rails: SlideRail[]
  /** Test mode: doors and drawers that can be dragged, and where they are. */
  frames: MechanismFrame[]
  values: Map<string, number>
  transforms: Map<string, RigidTransform>
  simulation: FurnitureSimulation | null
  /** Where the test load hangs (kinematic mode). */
  loadAt: Vec3 | null
  loadKg: number
}>()

const emit = defineEmits<{
  /** `add` with Ctrl or Shift held: toggles the part in the selection. */
  select: [uid: string | null, add: boolean]
  /** Right click on a part, or on empty space, at this point of the window. */
  menu: [uid: string | null, x: number, y: number]
  selectObject: [uid: string]
  objectMenu: [uid: string, x: number, y: number]
  /** An imported model moved, turned or scaled by the gizmo. */
  changeObject: [uid: string, patch: Partial<SceneObject>]
  /** The selection dragged by this much (mm). */
  move: [offset: Vec3]
  /** The selection turned by the rotate gizmo (row-major 3 × 3). */
  rotate: [matrix: Matrix]
  /** What dragging a face turned the selected parts into. */
  resize: [parts: FurniturePart[]]
  /** A fastener put on a part, or moved to another spot (maybe of another part). */
  putFixing: [partUid: string, fastener: PartFastener]
  selectFixing: [uid: string | null]
  /** A move, turn or stretch began or ended: everything between is one change. */
  gesture: [active: boolean]
  /** A door or drawer dragged toward `value` (degrees or mm). */
  drag: [frameUid: string, value: number]
}>()

const showFasteners = defineModel<boolean>('fasteners', { default: true })
const showDimensions = defineModel<boolean>('dimensions', { default: true })
const xray = defineModel<boolean>('xray', { default: false })
const magnet = defineModel<boolean>('magnet', { default: true })
const testing = defineModel<boolean>('testing', { default: false })
const gizmo = defineModel<DesignerGizmo>('gizmo', { default: 'move' })

const SNAP_MM = 10
/** Steps of the rotate gizmo with and without the magnet. */
const TURN_STEPS_DEG = { snapped: 15, free: 1 }
const fastenerChoice = ref<FastenerChoice>({ kind: 'screw', diameter_mm: null, length_mm: null })

const views: Array<{ value: CameraView, label: string, from: THREE.Vector3 }> = [
  { value: '3d', label: '3D', from: new THREE.Vector3(0.9, 0.75, 1.2) },
  { value: 'front', label: 'Frente', from: new THREE.Vector3(0, 0.06, 1) },
  { value: 'side', label: 'Lado', from: new THREE.Vector3(1, 0.06, 0) },
  { value: 'top', label: 'Topo', from: new THREE.Vector3(0, 1, 0.02) },
]
const view = ref<CameraView>('3d')

const fastenerLabels = hardwareKindLabels
const legend = computed(() => {
  const kinds = new Set(props.markers.map(m => m.kind))
  return (Object.keys(fastenerLabels) as FastenerKind[]).filter(k => kinds.has(k))
})

const container = ref<HTMLElement | null>(null)
const viewport = useThreeViewport(container)
const canvas = viewport.renderer.domElement

viewport.addGround(10)
applyEdgePalette(viewport.palette.value)

const partsGroup = new THREE.Group()
const markersGroup = new THREE.Group()
const dimensionsGroup = new THREE.Group()
const wallGroup = new THREE.Group()
const loadGroup = new THREE.Group()
const railsGroup = new THREE.Group()
const objectsGroup = new THREE.Group()
viewport.scene.add(objectsGroup, partsGroup, railsGroup, markersGroup, dimensionsGroup, wallGroup, loadGroup)

const selected = computed(() => new Set(props.selectedUids))
const selectedParts = computed(() => props.parts.filter(p => selected.value.has(p.uid)))
/** What the gizmo holds: the centre of the box around the selected parts. */
const pivot = new THREE.Object3D()
viewport.scene.add(pivot)

const transform = new TransformControls(viewport.perspective, canvas)
transform.setTranslationSnap(0.001)
transform.size = 0.8
viewport.scene.add(transform.getHelper())

const previewGroup = new THREE.Group()
viewport.scene.add(previewGroup)
const fastenTool = useFastenTool({
  viewport,
  partsGroup,
  parts: () => props.parts,
  materials: () => props.materials,
  fixings: () => props.fixings,
  design: (partUid, fastener) => props.designFixing(partUid, fastener),
  choice: () => fastenerChoice.value,
  magnet,
  put: (partUid, fastener) => emit('putFixing', partUid, fastener),
  select: uid => emit('selectFixing', uid),
  gesture: active => emit('gesture', active),
})
const fastenPreview = fastenTool.preview
const fastening = computed(() => gizmo.value === 'fasten' && !testing.value)

watch(() => [fastenPreview.value, fastenTool.hovered.value] as const, ([preview, hovered]) => {
  clearGroup(previewGroup)
  const marker = preview?.fixing?.marker ?? props.fixings.find(f => f.uid === hovered)?.marker
  if (marker)
    previewGroup.add(buildFastenerMarkers([marker], { emphasis: true }))
})
watch(fastening, (on) => {
  if (on)
    showFasteners.value = true
  else
    fastenTool.leave()
})

const handles = new ResizeHandles()
viewport.scene.add(handles.group)

transform.addEventListener('dragging-changed', (event) => {
  viewport.setOrbitEnabled(!event.value)
  emit('gesture', Boolean(event.value))
})
const objectModes: Partial<Record<DesignerGizmo, ObjectGizmo>> = { move: 'translate', rotate: 'rotate', resize: 'scale' }
let objectDrag: ObjectDrag | null = null
transform.addEventListener('mouseDown', () => {
  const object = props.objects.find(o => o.uid === transform.object?.userData.objectUid)
  objectDrag = object ? new ObjectDrag(object) : null
})
transform.addEventListener('objectChange', () => {
  if (transform.object?.userData.objectUid) {
    if (objectDrag)
      emit('changeObject', transform.object.userData.objectUid, objectDrag.read(transform.object, transform.mode as ObjectGizmo, 1))
    return
  }
  // Turning is previewed on the meshes and applied once, on release...
  if (transform.mode === 'rotate')
    previewTurn()
  else
    dragSelection()
})

/** Moves the selection to where the gizmo is, pulling its faces onto nearby faces of the other parts (and the floor and the wall). */
function dragSelection() {
  if (!selectedParts.value.length)
    return

  const box = groupBox(selectedParts.value)
  const half = box.max.map((max, i) => (max - box.min[i]!) / 2)
  // Whole millimetres from where the parts are, so sizes like 1,5 mm of gap survive a move along another axis...
  const offset = [pivot.position.x, pivot.position.y, pivot.position.z]
    .map((at, i) => Math.round(at * 1000 - half[i]! - box.min[i]!)) as [number, number, number]

  if (magnet.value && transform.axis) {
    const others = props.parts.filter(p => !selected.value.has(p.uid)).map(partBox)

    for (const letter of transform.axis) {
      const axis = 'XYZ'.indexOf(letter) as 0 | 1 | 2
      if (axis < 0)
        continue

      const moved = {
        min: box.min.map((v, i) => v + offset[i]!) as Vec3,
        max: box.max.map((v, i) => v + offset[i]!) as Vec3,
      }
      offset[axis] += snapOffset(moved, others, axis, SNAP_MM)
    }
  }
  offset[1] = Math.max(offset[1], -box.min[1])

  pivot.position.set(...box.min.map((min, i) => mm(min + offset[i]! + half[i]!)) as Vec3)
  if (offset.some(Boolean))
    emit('move', offset)
}

/** How far the rotate gizmo has turned, while it's held (degrees). */
const turning = ref<number | null>(null)

/** Swings the selected meshes with the rotate gizmo, as one block. */
function previewTurn() {
  turning.value = Math.round(THREE.MathUtils.radToDeg(pivot.quaternion.angleTo(new THREE.Quaternion())))
  const box = groupBox(selectedParts.value)
  const centre = new THREE.Vector3(...box.max.map((max, i) => mm(max + box.min[i]!) / 2) as Vec3)

  for (const mesh of partsGroup.children) {
    const part = mesh.userData.part as FurniturePart
    if (!selected.value.has(part.uid))
      continue
    mesh.position
      .set(mm(part.x_mm + part.width_mm / 2), mm(part.y_mm + part.height_mm / 2), mm(part.z_mm + part.depth_mm / 2))
      .sub(centre)
      .applyQuaternion(pivot.quaternion)
      .add(centre)
    mesh.quaternion.set(...quaternionOf(part.rotation)).premultiply(pivot.quaternion)
  }
}

transform.addEventListener('mouseUp', () => {
  turning.value = null
  if (transform.mode !== 'rotate' || !selectedParts.value.length)
    return

  // Matrix4 is column-major; the parts want rows...
  const e = new THREE.Matrix4().makeRotationFromQuaternion(pivot.quaternion).elements
  pivot.quaternion.identity()
  emit('rotate', [e[0]!, e[4]!, e[8]!, e[1]!, e[5]!, e[9]!, e[2]!, e[6]!, e[10]!])
  syncParts()
})

function syncParts() {
  syncPartMeshes(partsGroup, props.parts, props.materials, {
    selectedUids: props.selectedUids,
    levels: props.levels,
    xray: xray.value,
  })
  if (!props.simulation) {
    posePartMeshes(partsGroup, props.transforms)
    posePartMeshes(railsGroup, props.transforms)
  }

  if (testing.value || gizmo.value === 'fasten' || !selectedParts.value.length) {
    handles.hide()
    holdObject()
    return
  }
  transform.setMode(gizmo.value === 'rotate' ? 'rotate' : 'translate')
  transform.setRotationSnap(THREE.MathUtils.degToRad(magnet.value ? TURN_STEPS_DEG.snapped : TURN_STEPS_DEG.free))
  transform.showX = transform.showY = transform.showZ = true

  if (gizmo.value === 'resize') {
    transform.detach()
    // A part alone is stretched along itself, however it's tilted...
    const [part, ...others] = selectedParts.value
    const tilt = new THREE.Quaternion(...(others.length ? [] : quaternionOf(part!.rotation)))
    handles.show(GroupStretch.boxOf(selectedParts.value), GroupStretch.axes(selectedParts.value, props.materials), tilt)
    handles.update(viewport.activeCamera())
    return
  }

  handles.hide()
  const box = groupBox(selectedParts.value)
  pivot.position.set(...box.max.map((max, i) => mm(max + box.min[i]!) / 2) as Vec3)
  if (transform.object !== pivot)
    transform.attach(pivot)
}

/** Gives the gizmo to the selected imported model, or puts it away. */
function holdObject() {
  const mode = objectModes[gizmo.value]
  const node = testing.value || !mode ? undefined : objectsGroup.children.find(child => child.userData.objectUid === props.selectedObjectUid)
  if (!node || !mode) {
    transform.detach()
    return
  }

  transform.setMode(mode)
  transform.setRotationSnap(Math.PI / 12)
  showObjectHandles(transform, mode)
  if (transform.object !== node)
    transform.attach(node)
}

function syncObjects() {
  syncSceneObjects(objectsGroup, props.objects, props.selectedObjectUid)
  // They have no hinges or physics, so they'd hang in the air when something opens...
  objectsGroup.visible = !testing.value
  if (!selectedParts.value.length)
    holdObject()
}

/** Height (mm) of what an imported model can stand on where it is. */
function surfaceFor(uid: string, on: 'below' | 'top'): number {
  const node = objectsGroup.children.find(child => child.userData.objectUid === uid)
  const object = props.objects.find(o => o.uid === uid)
  return node && object ? surfaceUnder(node, [partsGroup, objectsGroup], on === 'top' ? 50 : mm(object.y_mm + object.height_mm)) : 0
}

function syncRails() {
  clearGroup(railsGroup)
  const rails = buildSlideRails(props.rails)
  if (rails.length)
    railsGroup.add(...rails)
  posePartMeshes(railsGroup, props.simulation?.transforms() ?? props.transforms)
}

function applyGizmo() {
  syncParts()
}

function syncMarkers() {
  clearGroup(markersGroup)
  if (!showFasteners.value || testing.value)
    return

  markersGroup.add(buildFastenerMarkers(props.markers, { dimmed: props.highlighted.length > 0 }))
  if (props.highlighted.length)
    markersGroup.add(buildFastenerMarkers(props.highlighted, { emphasis: true }))
}

const bounds = computed(() => boundingBox(props.parts))
const boundsKey = computed(() => {
  const boxes = props.parts.map(partBox)
  const min = [0, 1, 2].map(a => Math.min(...boxes.map(b => b.min[a]!)))
  const max = [0, 1, 2].map(a => Math.max(...boxes.map(b => b.max[a]!)))
  return `${min.join(',')}|${max.join(',')}|${props.mounting}|${showDimensions.value}|${testing.value}`
})

/** Box of the parts at rest (doors closed), so the camera and dimensions do not jump while testing. */
function partsBox(): THREE.Box3 {
  const box = new THREE.Box3()
  for (const { min, max } of props.parts.map(partBox)) {
    box.expandByPoint(new THREE.Vector3(...min.map(mm) as Vec3))
    box.expandByPoint(new THREE.Vector3(...max.map(mm) as Vec3))
  }
  return box
}

function syncFrame() {
  clearGroup(dimensionsGroup)
  clearGroup(wallGroup)
  const box = partsBox()

  if (showDimensions.value && !testing.value && !box.isEmpty()) {
    dimensionsGroup.add(buildDimensions(box, {
      width: `${formatNumber(bounds.value.width_mm)} mm`,
      height: `${formatNumber(bounds.value.height_mm)} mm`,
      depth: `${formatNumber(bounds.value.depth_mm)} mm`,
    }, viewport.palette.value))
  }

  if (props.mounting !== 'floor')
    wallGroup.add(createWall(box, viewport.palette.value.backdrop))
}

// Dark mode: labels and the wall are drawn with the palette, so they're rebuilt...
viewport.onPalette((palette) => {
  applyEdgePalette(palette)
  syncFrame()
  loadLabelKg = -1
  placeLoad(props.simulation ? null : props.loadAt)
})

// --- Test load arrow -------------------------------------------------------------------------

const ARROW_M = 0.3
const loadArrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(), ARROW_M, 0xDC2626, 0.08, 0.05)
for (const material of [loadArrow.line.material, loadArrow.cone.material] as THREE.Material[]) {
  material.depthTest = false
  material.transparent = true
}
loadArrow.renderOrder = 20
loadGroup.add(loadArrow)
let loadLabel: THREE.Sprite | null = null
let loadLabelKg = 0

function placeLoad(at: Vec3 | null) {
  loadGroup.visible = !!at && testing.value
  if (!at)
    return

  if (!loadLabel || loadLabelKg !== props.loadKg) {
    if (loadLabel) {
      loadGroup.remove(loadLabel)
      loadLabel.material.map?.dispose()
      loadLabel.material.dispose()
    }
    loadLabel = createLabel([`${formatNumber(props.loadKg)} kg`], 0.22, labelColors(viewport.palette.value))
    loadLabel.material.depthTest = false
    loadLabelKg = props.loadKg
    loadGroup.add(loadLabel)
  }

  const tip = new THREE.Vector3(mm(at[0]), mm(at[1]), mm(at[2]))
  loadArrow.position.copy(tip).add(new THREE.Vector3(0, ARROW_M, 0))
  loadLabel.position.copy(tip).add(new THREE.Vector3(0, ARROW_M + 0.06, 0))
}

watch(() => [props.parts, props.materials, props.selectedUids, props.levels, xray.value, props.transforms, testing.value, props.simulation], syncParts, { deep: true, immediate: true })
watch(() => [props.objects, props.selectedObjectUid, models.revision.value, testing.value], syncObjects, { deep: true, immediate: true })
watch(() => props.rails, syncRails, { immediate: true })
watch([gizmo, magnet], applyGizmo)
watch(() => [props.markers, props.highlighted, showFasteners.value, testing.value], syncMarkers, { immediate: true })
watch(boundsKey, syncFrame, { immediate: true })
watch(() => [props.loadAt, testing.value, props.simulation, props.loadKg], () => {
  if (!props.simulation)
    placeLoad(props.loadAt)
}, { immediate: true })

viewport.onFrame((dt) => {
  handles.update(viewport.activeCamera())

  const simulation = props.simulation
  if (!simulation)
    return

  simulation.step(dt)
  const poses = simulation.transforms()
  posePartMeshes(partsGroup, poses)
  posePartMeshes(railsGroup, poses)
  placeLoad(props.loadAt ? simulation.loadAt() : null)
})

viewport.onClick((event) => {
  const menu = event.button === 2
  if (event.button !== 0 && !menu)
    return
  // A press on the gizmo or on a stretch grip is not a click on the part behind it...
  if (!menu && (transform.dragging || transform.axis || pressedGrip))
    return

  const hit = viewport.pick(event, testing.value || fastening.value ? partsGroup.children : [...partsGroup.children, ...objectsGroup.children])?.object
  const objectUid = objectUidOf(hit)
  if (objectUid) {
    if (menu)
      emit('objectMenu', objectUid, event.clientX, event.clientY)
    else
      emit('selectObject', objectUid)
    return
  }

  const uid = hit?.userData.partUid as string | undefined
  if (menu) {
    if (!testing.value)
      emit('menu', uid ?? null, event.clientX, event.clientY)
    return
  }

  if (!menu && fastening.value) {
    fastenTool.onClick(event)
    return
  }

  const add = event.ctrlKey || event.metaKey || event.shiftKey
  // Missing a part while adding to the selection shouldn't lose it...
  if (uid || !add)
    emit('select', uid ?? null, add)
})

// --- Dragging doors and drawers in test mode ---------------------------------------------------

interface Drag {
  frame: MechanismFrame
  plane: THREE.Plane
  grab: Vec3
  grabAngle: number
  start: number
}
let drag: Drag | null = null

function frameAt(event: PointerEvent): { frame: MechanismFrame, point: THREE.Vector3 } | null {
  const hit = viewport.pick(event, partsGroup.children)
  const uid = hit?.object.userData.partUid as string | undefined
  const frame = uid ? props.frames.find(f => f.partUids.includes(uid)) : undefined

  return hit && frame ? { frame, point: hit.point } : null
}

function toMmVec(v: THREE.Vector3): Vec3 {
  return [toMm(v.x), toMm(v.y), toMm(v.z)]
}

function onPointerDown(event: PointerEvent) {
  pressedGrip = false
  if (event.button !== 0)
    return
  if (!testing.value) {
    if (gizmo.value === 'resize')
      startResize(event)
    else if (gizmo.value === 'fasten')
      fastenTool.onDown(event)
    return
  }

  const found = frameAt(event)
  if (!found)
    return

  const { frame, point } = found
  const axis = new THREE.Vector3(...frame.axis)
  let normal = axis.clone()

  // Slides move in the plane that contains their axis and faces the camera...
  if (frame.kind === 'slide') {
    const look = viewport.activeCamera().getWorldDirection(new THREE.Vector3())
    normal = axis.clone().cross(look.clone().cross(axis))
    if (normal.lengthSq() < 1e-6)
      normal.set(0, 1, 0)
    normal.normalize()
  }

  const grab = toMmVec(point)
  drag = {
    frame,
    plane: new THREE.Plane().setFromNormalAndCoplanarPoint(normal, point),
    grab,
    grabAngle: frame.kind === 'hinge' ? valueToward(frame, grab, grab, 0) : 0,
    start: props.values.get(frame.uid) ?? 0,
  }

  viewport.setOrbitEnabled(false)
  canvas.setPointerCapture(event.pointerId)
  canvas.style.cursor = 'grabbing'
}

function onPointerMove(event: PointerEvent) {
  if (!testing.value) {
    if (gizmo.value === 'fasten')
      fastenTool.onMove(event)
    else
      moveResize(event)
    return
  }

  if (!drag) {
    canvas.style.cursor = event.buttons === 0 && frameAt(event) ? 'grab' : ''
    return
  }

  const point = viewport.raycaster(event).ray.intersectPlane(drag.plane, new THREE.Vector3())
  if (!point)
    return

  const at = toMmVec(point)
  const value = drag.frame.kind === 'hinge'
    ? drag.start + valueToward(drag.frame, at, drag.grab, 0) - drag.grabAngle
    : valueToward(drag.frame, at, drag.grab, drag.start)

  emit('drag', drag.frame.uid, value)
}

function onPointerUp(event: PointerEvent) {
  if (fastenTool.onUp(event))
    return
  if (resizing.value) {
    endResize(event)
    return
  }
  if (!drag)
    return

  drag = null
  viewport.setOrbitEnabled(true)
  if (canvas.hasPointerCapture(event.pointerId))
    canvas.releasePointerCapture(event.pointerId)
  canvas.style.cursor = ''
}

// --- Stretching the selection by one face (resize gizmo) ---------------------------------------------

interface ResizeDrag {
  /** The selected parts as they were when the grip was grabbed. */
  stretch: GroupStretch
  handle: FaceHandle
  /** The axis line through the grabbed face (metres). */
  origin: THREE.Vector3
  direction: THREE.Vector3
  /** Where on that line the pointer grabbed. */
  grabbedAt: number
}
const resizing = shallowRef<ResizeDrag | null>(null)
let pressedGrip = false

/** Parameter of the point of the axis line closest to the pointer's ray (null when looking straight down the axis). */
function alongAxis(event: PointerEvent, origin: THREE.Vector3, direction: THREE.Vector3): number | null {
  const ray = viewport.raycaster(event).ray
  const w = origin.clone().sub(ray.origin)
  const b = direction.dot(ray.direction)
  const denominator = 1 - b * b
  if (denominator < 1e-4)
    return null

  return (b * ray.direction.dot(w) - direction.dot(w)) / denominator
}

function startResize(event: PointerEvent) {
  const handle = handles.pick(viewport.raycaster(event))
  const face = handle && handles.faceOf(handle)
  if (!selectedParts.value.length || !handle || !face)
    return

  // Along the part's own axis, always towards its far face...
  const direction = handles.directionOf(handle)!.multiplyScalar(handle.side)
  const grabbedAt = alongAxis(event, face, direction)
  if (grabbedAt === null)
    return

  pressedGrip = true
  emit('gesture', true)
  resizing.value = { stretch: new GroupStretch(selectedParts.value, props.materials, handle.axis, handle.side), handle, origin: face, direction, grabbedAt }
  viewport.setOrbitEnabled(false)
  canvas.setPointerCapture(event.pointerId)
  canvas.style.cursor = 'grabbing'
}

function moveResize(event: PointerEvent) {
  const current = resizing.value
  if (!current) {
    if (gizmo.value === 'resize' && event.buttons === 0) {
      const handle = handles.pick(viewport.raycaster(event))
      handles.hover(handle)
      canvas.style.cursor = handle ? 'grab' : ''
    }
    return
  }

  const at = alongAxis(event, current.origin, current.direction)
  if (at === null)
    return

  const { axis } = current.handle
  let coordinate = Math.round(current.stretch.start + toMm(at - current.grabbedAt))
  // Pull the face onto nearby faces of other parts (and the floor and the wall)...
  // (a tilted part is stretched along itself, where the others' faces don't line up)
  if (magnet.value && !(selectedParts.value.length === 1 && isTilted(selectedParts.value[0]!))) {
    const targets = [0, ...props.parts.filter(p => !selected.value.has(p.uid)).map(partBox).flatMap(b => [b.min[axis], b.max[axis]])]
    const nearest = targets.reduce((best, t) => (Math.abs(t - coordinate) < Math.abs(best - coordinate) ? t : best), Number.POSITIVE_INFINITY)
    if (Math.abs(nearest - coordinate) <= SNAP_MM)
      coordinate = nearest
  }

  emit('resize', current.stretch.to(coordinate))
}

function endResize(event: PointerEvent) {
  resizing.value = null
  emit('gesture', false)
  viewport.setOrbitEnabled(true)
  if (canvas.hasPointerCapture(event.pointerId))
    canvas.releasePointerCapture(event.pointerId)
  canvas.style.cursor = ''
}

const AXIS_LABELS = ['Largura (X)', 'Altura (Y)', 'Profundidade (Z)'] as const
/** What the stretch is doing right now, for the overlay. */
const resizeReadout = computed(() => {
  const current = resizing.value
  if (!current || !selectedParts.value.length)
    return null

  const { axis } = current.handle
  const [part, ...others] = selectedParts.value
  const box = GroupStretch.boxOf(selectedParts.value)
  const isBar = !others.length && MaterialSpec.of(props.materials.get(part!.material_id)).isBar
  return { label: isBar ? 'Comprimento' : AXIS_LABELS[axis], value: box.max[axis] - box.min[axis] }
})

watch(testing, (on) => {
  if (!on) {
    drag = null
    canvas.style.cursor = ''
    viewport.setOrbitEnabled(true)
  }
})

function setView(next: CameraView = view.value) {
  view.value = next
  const box = props.parts.length ? partsBox() : new THREE.Box3().setFromObject(objectsGroup)
  const from = views.find(v => v.value === next)!.from

  viewport.frame(box.isEmpty() ? new THREE.Box3(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5)) : box, 1.35, from)
}

onMounted(() => {
  setView('3d')
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerUp)
})

onBeforeUnmount(() => {
  canvas.removeEventListener('pointerdown', onPointerDown)
  canvas.removeEventListener('pointermove', onPointerMove)
  canvas.removeEventListener('pointerup', onPointerUp)
  canvas.removeEventListener('pointercancel', onPointerUp)
  transform.detach()
  transform.dispose()
  handles.dispose()
})

defineExpose({ setView, surfaceFor })

const gizmos: Array<{ value: DesignerGizmo, icon: typeof Move, label: string, shortcut: string, hint: string, help: string }> = [
  { value: 'move', icon: Move, label: 'Mover', shortcut: 'G', hint: 'Arraste as peças ou o modelo 3D selecionado pelas setas.', help: 'Arraste pelas setas para mover' },
  { value: 'rotate', icon: RotateCw, label: 'Girar', shortcut: 'E', hint: 'Gire pelos anéis: de 15° em 15° com o ímã, de 1° em 1° sem ele. R gira 90° na vertical.', help: 'Gire pelos anéis, de 15° em 15° (de 1° em 1° sem o ímã)' },
  { value: 'resize', icon: Scaling, label: 'Esticar', shortcut: 'S', hint: 'Puxe as setas das faces para esticar ou encurtar a peça; a face oposta fica no lugar.', help: 'Puxe as setas das faces para esticar ou encurtar' },
  { value: 'fasten', icon: Crosshair, label: 'Fixar', shortcut: 'P', hint: 'Ponha parafusos, rebites, solda ou cavilhas no ponto exato, clicando na peça.', help: 'Clique numa peça para prender' },
]

const toggles = computed(() => [
  { model: showFasteners, icon: Bolt, label: 'Fixações', shortcut: 'F', editOnly: true },
  { model: showDimensions, icon: Ruler, label: 'Cotas', shortcut: 'C', editOnly: true },
  { model: xray, icon: ScanEye, label: 'Raio-X', shortcut: 'X', editOnly: false },
  { model: magnet, icon: Magnet, label: 'Ímã (encaixa nas faces)', shortcut: 'M', editOnly: true },
].filter(t => !testing.value || !t.editOnly))
</script>

<template>
  <div class="relative size-full">
    <div ref="container" class="absolute inset-0 overflow-hidden rounded-xl" />

    <div class="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2 *:pointer-events-auto">
      <div class="bg-card/90 flex items-center gap-0.5 rounded-xl border p-1 shadow-sm backdrop-blur">
        <Button
          v-for="(v, i) in views"
          :key="v.value"
          size="xs"
          :variant="view === v.value ? 'selected' : 'ghost'"
          :title="`${v.label} (${i + 1})`"
          @click="setView(v.value)"
        >
          {{ v.label }}
        </Button>
      </div>

      <div class="bg-card/90 flex items-center gap-0.5 rounded-xl border p-1 shadow-sm backdrop-blur" role="radiogroup" aria-label="Modo">
        <Button size="xs" :variant="testing ? 'ghost' : 'selected'" role="radio" :aria-checked="!testing" title="Editar peças (T)" @click="testing = false">
          <Pencil /> Editar
        </Button>
        <Button size="xs" :variant="testing ? 'default' : 'ghost'" role="radio" :aria-checked="testing" title="Abrir portas e gavetas, testar a física (T)" @click="testing = true">
          <Play /> Testar
        </Button>
      </div>

      <div class="bg-card/90 flex items-center gap-0.5 rounded-xl border p-1 shadow-sm backdrop-blur">
        <template v-if="!testing">
          <Tooltip v-for="g in gizmos" :key="g.value">
            <TooltipTrigger as-child>
              <Button
                size="icon-sm"
                :variant="gizmo === g.value ? 'selected' : 'ghost'"
                :aria-label="g.label"
                :aria-pressed="gizmo === g.value"
                :class="gizmo === g.value ? '' : 'text-muted-foreground'"
                :data-testid="`gizmo-${g.value}`"
                @click="gizmo = g.value"
              >
                <component :is="g.icon" />
              </Button>
            </TooltipTrigger>
            <TooltipContent class="max-w-60">
              {{ g.label }} <kbd class="ml-1 opacity-70">{{ g.shortcut }}</kbd>
              <span class="block opacity-80">{{ g.hint }}</span>
            </TooltipContent>
          </Tooltip>
          <div class="bg-border mx-0.5 h-5 w-px" />
        </template>
        <Tooltip v-for="toggle in toggles" :key="toggle.label">
          <TooltipTrigger as-child>
            <Button
              size="icon-sm"
              :variant="toggle.model.value ? 'selected' : 'ghost'"
              :aria-label="toggle.label"
              :aria-pressed="toggle.model.value"
              :class="toggle.model.value ? '' : 'text-muted-foreground'"
              @click="toggle.model.value = !toggle.model.value"
            >
              <component :is="toggle.icon" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{{ toggle.label }} <kbd class="ml-1 opacity-70">{{ toggle.shortcut }}</kbd></TooltipContent>
        </Tooltip>
        <div class="bg-border mx-0.5 h-5 w-px" />
        <Tooltip>
          <TooltipTrigger as-child>
            <Button size="icon-sm" variant="ghost" aria-label="Enquadrar" @click="setView()">
              <Focus />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Enquadrar <kbd class="ml-1 opacity-70">Home</kbd></TooltipContent>
        </Tooltip>
      </div>
    </div>

    <slot name="overlay" />

    <div v-if="fastening" class="pointer-events-none absolute inset-x-16 bottom-3 z-10 flex justify-center *:pointer-events-auto">
      <FasteningToolbar v-model="fastenerChoice" @close="gizmo = 'move'" />
    </div>
    <div
      v-if="fastening && fastenPreview"
      class="bg-card/95 pointer-events-none absolute z-10 max-w-64 translate-x-4 translate-y-4 rounded-lg border px-2.5 py-1.5 text-xs shadow-md"
      :style="{ left: `${fastenPreview.x}px`, top: `${fastenPreview.y}px` }"
      data-testid="fasten-tip"
    >
      <p v-if="fastenPreview.message">
        {{ fastenPreview.message }}
      </p>
      <template v-else-if="fastenPreview.fixing">
        <p class="font-medium">
          {{ fastenPreview.fixing.spec }}
        </p>
        <p :class="{ 'text-amber-600 dark:text-amber-400': fastenPreview.fixing.level === 'warning', 'text-destructive': fastenPreview.fixing.level === 'error' }">
          {{ fastenPreview.fixing.notes[0] }}
        </p>
        <p class="text-muted-foreground tabular-nums">
          {{ fastenPreview.at }}
        </p>
      </template>
    </div>

    <div
      v-if="resizeReadout"
      class="bg-card/90 pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 rounded-lg border px-3 py-1.5 text-sm shadow-sm backdrop-blur"
      data-testid="resize-readout"
    >
      <span class="text-muted-foreground">{{ resizeReadout.label }}</span>
      <span class="ml-2 font-semibold tabular-nums">{{ formatMm(resizeReadout.value) }} mm</span>
    </div>

    <div
      v-if="turning !== null"
      class="bg-card/90 pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 rounded-lg border px-3 py-1.5 text-sm shadow-sm backdrop-blur"
      data-testid="turn-readout"
    >
      <span class="text-muted-foreground">Giro</span>
      <span class="ml-2 font-semibold tabular-nums">{{ turning }}°</span>
    </div>

    <div
      v-if="showFasteners && legend.length && !testing && !fastening"
      class="bg-card/90 pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-x-3 gap-y-1 rounded-lg border px-2.5 py-1.5 text-[11px] shadow-sm backdrop-blur"
    >
      <span v-for="kind in legend" :key="kind" class="flex items-center gap-1.5">
        <span class="size-2 rounded-full" :style="{ background: FASTENER_COLORS[kind] }" />
        {{ fastenerLabels[kind] }}
      </span>
    </div>

    <p v-if="testing" class="text-muted-foreground bg-card/80 pointer-events-none absolute bottom-3 left-3 rounded-md px-2 py-1 text-[11px] backdrop-blur">
      Arraste portas e gavetas para abrir · esquerdo gira · direito move · roda aproxima
    </p>
    <p v-else-if="!fastening" class="text-muted-foreground bg-card/80 pointer-events-none absolute right-18 bottom-4 hidden rounded-md px-2 py-1 text-[11px] backdrop-blur 2xl:block">
      {{ gizmos.find(g => g.value === gizmo)!.help }} · Ctrl+clique soma peças · botão direito abre o menu
    </p>
  </div>
</template>
