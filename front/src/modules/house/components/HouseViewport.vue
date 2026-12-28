<script setup lang="ts">
import type { FloorPlan } from '@/domain/house'
import type { BuildTool, WallHeight } from '@/modules/house/buildTools'
import type { BuildAction } from '@/modules/house/useBuildTools'
import type { ViewMode } from '@/three/useThreeViewport'
import type { Point } from '@/domain/house'
import type { Furniture, HouseInput, LightKind, Material, SceneObject, WallSide } from '@/types'
import { Box, BrickWall, Focus, Lightbulb, Magnet, Map as MapIcon, Move, RotateCw, Scaling } from '@lucide/vue'
import * as THREE from 'three'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { DEFAULT_CEILING_MM, normalizeAngle } from '@/domain/house'
import { HALF_WALL_MM } from '@/modules/house/buildTools'
import BuildToolbar from '@/modules/house/components/BuildToolbar.vue'
import { useBuildTools } from '@/modules/house/useBuildTools'
import { clearGroup, disposeObject } from '@/three/dispose'
import { appearanceKey, applyEdgePalette, buildFurnitureGroup, decorationsKey, setHighlighted } from '@/three/furniture'
import { buildRooms } from '@/three/house'
import { buildFixture, clearLights, lightSources, MAX_DRAWN_LIGHTS, refreshShadows } from '@/three/lights'
import { models, objectUidOf, syncSceneObjects } from '@/three/models'
import { ObjectDrag, showObjectHandles, surfaceUnder } from '@/three/ObjectDrag'
import type { ObjectGizmo } from '@/three/ObjectDrag'
import { degToRad, mm, toMm } from '@/three/units'
import { useThreeViewport } from '@/three/useThreeViewport'

export type HouseSelection
  = | { kind: 'placement', uid: string }
    | { kind: 'room', uid: string }
    | { kind: 'opening', uid: string, roomUid: string }
    | { kind: 'wall', uid: string }
    | { kind: 'light', uid: string }
    | { kind: 'object', uid: string }

/** `scale` is only for imported models: furniture has the size it was designed with. */
export type GizmoMode = 'move' | 'rotate' | 'scale'

const props = defineProps<{
  plan: FloorPlan
  /** The draft being edited, which the building tools read. */
  house: HouseInput
  furniture: Map<number, Furniture>
  materials: Map<number, Material>
  selection: HouseSelection | null
  /** Worst problem of each placement, tinting it. */
  levels: Map<string, 'warning' | 'error'>
  blockedOpenings: Set<string>
  /** Where a light put at a point of the plan ends up. */
  placeLight: (point: Point, free: boolean) => { at: Point, text: string }
}>()

const emit = defineEmits<{
  select: [selection: HouseSelection | null]
  /** A placement dragged to this point (before constraints). */
  move: [uid: string, point: { x: number, z: number }]
  rotate: [uid: string, rotationDeg: number]
  moveEnd: [uid: string]
  /** A lamp dragged to this point, `height` mm above the floor. */
  moveLight: [uid: string, to: Point & { height: number }]
  rotateLight: [uid: string, rotationDeg: number]
  /** An imported model moved, turned or scaled by the gizmo. */
  changeObject: [uid: string, patch: Partial<SceneObject>]
  /** Right click on something of the plan, or on nothing, at this point of the window. */
  menu: [target: HouseSelection | null, x: number, y: number]
  /** Something drawn, opened or knocked down with a building tool. */
  build: [action: BuildAction]
  /** A wall of the selected room dragged to a new line. */
  moveWall: [roomUid: string, side: WallSide, line: number]
  /** Dragging a wall began or ended: everything between is one change. */
  gesture: [active: boolean]
}>()

const mode = defineModel<ViewMode>('mode', { default: '3d' })
const gizmo = defineModel<GizmoMode>('gizmo', { default: 'move' })
const fullWalls = defineModel<boolean>('fullWalls', { default: false })
const tool = defineModel<BuildTool>('tool', { default: 'select' })
const wallHeight = defineModel<WallHeight>('wallHeight', { default: 'full' })
const lightKind = defineModel<LightKind>('lightKind', { default: 'ceiling' })
/** Night: daylight goes away and the lamps light the house. */
const lit = defineModel<boolean>('lit', { default: false })
/** Whether dragging keeps furniture inside the rooms and snaps it to walls (applied by the parent). */
const snap = defineModel<boolean>('snap', { default: true })

const container = ref<HTMLElement | null>(null)
const viewport = useThreeViewport(container)
viewport.addGround(40)
applyEdgePalette(viewport.palette.value)

const roomsGroup = new THREE.Group()
const placementsGroup = new THREE.Group()
const fixturesGroup = new THREE.Group()
const sourcesGroup = new THREE.Group()
const objectsGroup = new THREE.Group()
viewport.scene.add(objectsGroup, roomsGroup, placementsGroup, fixturesGroup, sourcesGroup)

const transform = new TransformControls(viewport.perspective, viewport.renderer.domElement)
transform.setTranslationSnap(0.01)
transform.setRotationSnap(degToRad(15))
viewport.scene.add(transform.getHelper())

transform.addEventListener('dragging-changed', event => viewport.setOrbitEnabled(!event.value))
let objectDrag: ObjectDrag | null = null
transform.addEventListener('objectChange', () => {
  const group = transform.object
  if (group?.userData.objectUid) {
    if (objectDrag)
      emit('changeObject', group.userData.objectUid, objectDrag.read(group, transform.mode as ObjectGizmo, 10))
    return
  }
  const uid = group?.userData.placementUid as string | undefined
  const lightUid = group?.userData.lightUid as string | undefined
  if (group && lightUid) {
    if (gizmo.value === 'rotate')
      emit('rotateLight', lightUid, yawOf(group))
    else
      emit('moveLight', lightUid, { x: toMm(group.position.x, 10), z: toMm(group.position.z, 10), height: mode.value === '3d' ? toMm(group.position.y, 10) : props.house.lights.find(l => l.uid === lightUid)?.height_mm ?? 0 })
    return
  }
  if (!group || !uid)
    return

  if (gizmo.value === 'rotate') {
    emit('rotate', uid, yawOf(group))
  }
  else {
    emit('move', uid, { x: toMm(group.position.x, 10), z: toMm(group.position.z, 10) })
  }
})
transform.addEventListener('mouseDown', () => {
  const object = props.house.objects.find(o => o.uid === transform.object?.userData.objectUid)
  objectDrag = object ? new ObjectDrag(object) : null
  if (object || transform.object?.userData.lightUid)
    emit('gesture', true)
})
transform.addEventListener('mouseUp', () => {
  if (transform.object?.userData.lightUid || transform.object?.userData.objectUid)
    emit('gesture', false)
  if (transform.object?.userData.placementUid)
    emit('moveEnd', transform.object.userData.placementUid)
})

/** Yaw from where the front points (Euler angles flip past ±90°). */
function yawOf(object: THREE.Object3D): number {
  const front = new THREE.Vector3(0, 0, 1).applyQuaternion(object.quaternion)
  return normalizeAngle(Math.round(THREE.MathUtils.radToDeg(Math.atan2(front.x, front.z))))
}

/** Keeps the group of a lamp while it changes, since the gizmo may be holding it. */
function syncLights() {
  const flat = mode.value === '2d'
  const existing = new Map<string, THREE.Object3D>(fixturesGroup.children.map(child => [child.userData.lightUid, child]))
  const selectedUid = props.selection?.kind === 'light' ? props.selection.uid : null

  for (const light of props.house.lights) {
    const ceiling = props.plan.roomAt({ x: light.x_mm, z: light.z_mm })?.height_mm ?? DEFAULT_CEILING_MM
    const fresh = buildFixture(light, { flat, ceiling, lit: lit.value, selected: light.uid === selectedUid })
    const group = existing.get(light.uid)
    if (!group) {
      fixturesGroup.add(fresh)
      continue
    }
    existing.delete(light.uid)
    clearGroup(group)
    group.add(...fresh.children)
    group.position.copy(fresh.position)
    group.rotation.copy(fresh.rotation)
  }
  for (const stale of existing.values()) {
    fixturesGroup.remove(stale)
    disposeObject(stale)
  }

  attachGizmo()
}

/** Only the brightest lamps light the editor: each one costs on every pixel. */
function syncSources() {
  clearLights(sourcesGroup)
  if (viewport.night.value)
    sourcesGroup.add(...lightSources(props.house.lights).slice(0, MAX_DRAWN_LIGHTS))
}

function attachGizmo() {
  const s = props.selection
  const selected = tool.value !== 'select'
    ? undefined
    : s?.kind === 'light'
      ? fixturesGroup.children.find(child => child.userData.lightUid === s.uid)
      : s?.kind === 'object'
      ? objectsGroup.children.find(child => child.userData.objectUid === s.uid)
      : s?.kind === 'placement' ? placementsGroup.children.find(child => child.userData.placementUid === s.uid) : undefined

  if (selected && transform.object !== selected)
    transform.attach(selected)
  else if (!selected)
    transform.detach()
  applyGizmo()
}

function syncObjects() {
  syncSceneObjects(objectsGroup, props.house.objects, props.selection?.kind === 'object' ? props.selection.uid : null)
  attachGizmo()
  refreshShadows(sourcesGroup.children)
}

/** Height (mm) of what an imported model can stand on where it is. */
function surfaceFor(uid: string, on: 'below' | 'top'): number {
  const node = objectsGroup.children.find(child => child.userData.objectUid === uid)
  const object = props.house.objects.find(o => o.uid === uid)
  return node && object ? surfaceUnder(node, [placementsGroup, objectsGroup], on === 'top' ? 50 : mm(object.y_mm + object.height_mm)) : 0
}

function rebuildRooms() {
  clearGroup(roomsGroup)
  roomsGroup.add(buildRooms(props.plan, {
    mode: mode.value,
    palette: viewport.palette.value,
    fullWalls: fullWalls.value,
    selectedRoomUid: props.selection?.kind === 'room' ? props.selection.uid : null,
    selectedOpeningUid: props.selection?.kind === 'opening' ? props.selection.uid : null,
    selectedWallUid: props.selection?.kind === 'wall' ? props.selection.uid : null,
    blockedOpenings: props.blockedOpenings,
  }))
}

/** Reuses each placement's meshes unless its furniture (or the colours of its materials) changed. */
function syncPlacements() {
  const existing = new Map<string, THREE.Object3D>(placementsGroup.children.map(child => [child.userData.placementUid, child]))
  const selectedUid = props.selection?.kind === 'placement' ? props.selection.uid : null

  for (const item of props.plan.placed) {
    const furniture = props.furniture.get(item.placement.furniture_id)
    if (!furniture)
      continue

    const key = `${furniture.id}:${furniture.updated_at}:${appearanceKey(furniture.parts, props.materials)}:${decorationsKey(furniture)}`
    let group = existing.get(item.uid)
    existing.delete(item.uid)

    if (group && group.userData.key !== key) {
      placementsGroup.remove(group)
      disposeObject(group)
      group = undefined
    }

    if (!group) {
      group = buildFurnitureGroup(furniture, props.materials, { centered: true })
      group.userData = { placementUid: item.uid, key }
      placementsGroup.add(group)
    }

    group.position.set(mm(item.placement.x_mm), mm(item.bottom), mm(item.placement.z_mm))
    group.rotation.set(0, degToRad(item.placement.rotation_deg), 0)
    setHighlighted(group, item.uid === selectedUid, props.levels.get(item.uid) ?? null)
  }

  for (const stale of existing.values()) {
    placementsGroup.remove(stale)
    disposeObject(stale)
  }

  attachGizmo()
  refreshShadows(sourcesGroup.children)
}

function applyGizmo() {
  const rotating = gizmo.value === 'rotate'
  transform.size = rotating ? 1.1 : 1
  if (props.selection?.kind === 'object') {
    const objectMode = rotating ? 'rotate' : gizmo.value === 'scale' ? 'scale' : 'translate'
    transform.setMode(objectMode)
    showObjectHandles(transform, objectMode, mode.value === '2d')
    return
  }
  transform.setMode(rotating ? 'rotate' : 'translate')
  transform.showX = !rotating
  transform.showZ = !rotating
  // Lamps also go up and down...
  transform.showY = rotating || (props.selection?.kind === 'light' && mode.value === '3d')
}

// Walls are rebuilt only when rooms change, not on every frame of a furniture drag...
const roomsKey = computed(() => JSON.stringify([
  props.plan.rooms,
  props.house.walls,
  props.selection && ['placement', 'light', 'object'].includes(props.selection.kind) ? null : props.selection,
  [...props.blockedOpenings].sort(),
  mode.value,
  fullWalls.value,
]))
watch(roomsKey, rebuildRooms, { immediate: true })
watch(() => [props.plan, props.furniture, props.materials, props.selection, props.levels, tool.value, models.revision.value], syncPlacements, { immediate: true })
watch(() => [props.house.objects, props.selection, tool.value, mode.value, models.revision.value], syncObjects, { deep: true, immediate: true })
watch(gizmo, applyGizmo, { immediate: true })
watch(() => [props.house.lights, props.selection, props.plan, lit.value, mode.value, tool.value], syncLights, { deep: true, immediate: true })
watch(() => lit.value && mode.value === '3d', (night) => { viewport.night.value = night }, { immediate: true })
watch(() => JSON.stringify([props.house.lights, viewport.night.value]), syncSources, { immediate: true })
watch(roomsKey, () => refreshShadows(sourcesGroup.children))
viewport.onPalette((palette) => {
  applyEdgePalette(palette)
  rebuildRooms()
})

watch(mode, (next) => {
  viewport.setMode(next)
  transform.camera = viewport.activeCamera()
  // The plan view looks straight down: only moving makes sense there...
  if (next === '2d')
    gizmo.value = 'move'
}, { immediate: true })

const building = useBuildTools(viewport, {
  tool: () => tool.value,
  house: () => props.house,
  wallHeight: () => wallHeight.value === 'half' && tool.value === 'wall' ? HALF_WALL_MM : props.house.rooms[0]?.height_mm ?? DEFAULT_CEILING_MM,
  selectedRoom: () => props.selection?.kind === 'room' ? props.selection.uid : null,
  walls: () => roomsGroup.children,
  light: (point, free) => props.placeLight(point, free || !snap.value),
  act: action => emit('build', action),
  moveWall: (roomUid, side, line) => emit('moveWall', roomUid, side, line),
  gesture: active => emit('gesture', active),
})
const buildTip = building.tip

/** What is drawn under the pointer: furniture first, then openings, loose walls and floors. */
function targetAt(event: PointerEvent): HouseSelection | null {
  let lamp: THREE.Object3D | null = viewport.pick(event, fixturesGroup.children)?.object ?? null
  while (lamp && !lamp.userData.lightUid)
    lamp = lamp.parent
  if (lamp)
    return { kind: 'light', uid: lamp.userData.lightUid }

  let object: THREE.Object3D | null = viewport.pick(event, [...placementsGroup.children, ...objectsGroup.children])?.object ?? null
  const objectUid = objectUidOf(object)
  // The ones on a furniture belong to it...
  if (objectUid && props.house.objects.some(o => o.uid === objectUid))
    return { kind: 'object', uid: objectUid }
  while (object && !object.userData.placementUid)
    object = object.parent
  if (object)
    return { kind: 'placement', uid: object.userData.placementUid }

  const hit = viewport.pick(event, roomsGroup.children)?.object
  let target: THREE.Object3D | null = hit ?? null
  while (target && !target.userData.openingUid && !target.userData.wallUid && !target.userData.roomUid)
    target = target.parent

  if (target?.userData.openingUid)
    return { kind: 'opening', uid: target.userData.openingUid, roomUid: target.userData.roomUid }
  if (target?.userData.wallUid)
    return { kind: 'wall', uid: target.userData.wallUid }

  return target?.userData.roomUid ? { kind: 'room', uid: target.userData.roomUid } : null
}

viewport.onClick((event) => {
  // The building tools take every click while one is chosen...
  if (tool.value !== 'select')
    return

  if (event.button === 2)
    emit('menu', targetAt(event), event.clientX, event.clientY)
  else if (event.button === 0 && !transform.dragging && !transform.axis && !building.pushing())
    emit('select', targetAt(event))
})

function frame() {
  const box = new THREE.Box3().setFromObject(roomsGroup).union(new THREE.Box3().setFromObject(placementsGroup))
  viewport.frame(box, 1.1)
}

onMounted(frame)

onBeforeUnmount(() => {
  transform.detach()
  transform.dispose()
  clearLights(sourcesGroup)
})

defineExpose({ frame, surfaceFor, cancelDrawing: building.cancel })
</script>

<template>
  <div class="relative size-full">
    <div ref="container" class="absolute inset-0 overflow-hidden rounded-xl" />

    <div class="bg-card/90 absolute top-3 left-3 flex items-center gap-0.5 rounded-xl border p-1 shadow-sm backdrop-blur" role="radiogroup" aria-label="Vista">
      <Button size="xs" :variant="mode === '3d' ? 'selected' : 'ghost'" role="radio" :aria-checked="mode === '3d'" data-testid="view-3d" @click="mode = '3d'">
        <Box /> 3D
      </Button>
      <Button size="xs" :variant="mode === '2d' ? 'selected' : 'ghost'" role="radio" :aria-checked="mode === '2d'" data-testid="view-2d" @click="mode = '2d'">
        <MapIcon /> Planta
      </Button>
    </div>

    <div class="bg-card/90 absolute top-3 right-3 flex items-center gap-0.5 rounded-xl border p-1 shadow-sm backdrop-blur">
      <Tooltip>
        <TooltipTrigger as-child>
          <Button size="icon-sm" :variant="gizmo === 'move' ? 'selected' : 'ghost'" aria-label="Mover" :aria-pressed="gizmo === 'move'" @click="gizmo = 'move'">
            <Move />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Mover <kbd class="ml-1 opacity-70">G</kbd></TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger as-child>
          <Button
            size="icon-sm"
            :variant="gizmo === 'rotate' ? 'selected' : 'ghost'"
            aria-label="Girar"
            :aria-pressed="gizmo === 'rotate'"
            :disabled="mode === '2d'"
            data-testid="gizmo-rotate"
            @click="gizmo = 'rotate'"
          >
            <RotateCw />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Girar (de 15° em 15°) <kbd class="ml-1 opacity-70">E</kbd> · 90° <kbd class="ml-1 opacity-70">R</kbd></TooltipContent>
      </Tooltip>
      <Tooltip v-if="selection?.kind === 'object'">
        <TooltipTrigger as-child>
          <Button size="icon-sm" :variant="gizmo === 'scale' ? 'selected' : 'ghost'" aria-label="Tamanho" :aria-pressed="gizmo === 'scale'" data-testid="gizmo-scale" @click="gizmo = 'scale'">
            <Scaling />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Aumentar ou diminuir o modelo <kbd class="ml-1 opacity-70">S</kbd></TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger as-child>
          <Button
            size="icon-sm"
            :variant="snap ? 'selected' : 'ghost'"
            aria-label="Restringir aos cômodos"
            :aria-pressed="snap"
            :class="snap ? '' : 'text-muted-foreground'"
            data-testid="snap"
            @click="snap = !snap"
          >
            <Magnet />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Restringir: não atravessa paredes e gruda nelas a menos de 12 cm <kbd class="ml-1 opacity-70">M</kbd></TooltipContent>
      </Tooltip>
      <div class="bg-border mx-0.5 h-5 w-px" />
      <Tooltip>
        <TooltipTrigger as-child>
          <Button
            size="icon-sm"
            :variant="fullWalls ? 'selected' : 'ghost'"
            aria-label="Paredes inteiras"
            :aria-pressed="fullWalls"
            :disabled="mode === '2d'"
            :class="fullWalls ? '' : 'text-muted-foreground'"
            @click="fullWalls = !fullWalls"
          >
            <BrickWall />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Paredes inteiras (mostra portas e janelas na altura real) <kbd class="ml-1 opacity-70">W</kbd></TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger as-child>
          <Button
            size="icon-sm"
            :variant="lit ? 'selected' : 'ghost'"
            aria-label="Ver com as luzes acesas"
            :aria-pressed="lit"
            :disabled="mode === '2d'"
            :class="lit ? 'text-amber-500' : 'text-muted-foreground'"
            data-testid="lit"
            @click="lit = !lit"
          >
            <Lightbulb />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Noite: só as luminárias iluminam <kbd class="ml-1 opacity-70">N</kbd></TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger as-child>
          <Button size="icon-sm" variant="ghost" aria-label="Enquadrar" @click="frame">
            <Focus />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Enquadrar <kbd class="ml-1 opacity-70">Home</kbd></TooltipContent>
      </Tooltip>
    </div>

    <p
      v-if="buildTip"
      class="pointer-events-none absolute z-10 rounded-md border px-2 py-1 text-xs font-medium whitespace-nowrap tabular-nums shadow-sm"
      :class="buildTip.bad ? 'bg-destructive text-white' : 'bg-card'"
      :style="{ left: `${buildTip.x + 14}px`, top: `${buildTip.y + 14}px` }"
      data-testid="build-tip"
    >
      {{ buildTip.text }}
    </p>

    <BuildToolbar v-model:tool="tool" v-model:light-kind="lightKind" v-model:wall-height="wallHeight" />

    <slot name="overlay" />
  </div>
</template>
