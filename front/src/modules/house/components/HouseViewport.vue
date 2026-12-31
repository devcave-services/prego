<script setup lang="ts">
import type { HouseTarget } from '@/modules/house/editor/HouseSelection'
import type { ViewportHandle } from '@/modules/house/editor/HouseView'
import type { ProblemLevel } from '@/lib/problems'
import type { HouseLight } from '@/types'
import { Box, BrickWall, Focus, Lightbulb, Magnet, Map as MapIcon, Move, RotateCw, Scaling, TriangleAlert } from '@lucide/vue'
import * as THREE from 'three'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ToolBar from '@/components/editor/ToolBar.vue'
import ToolButton from '@/components/editor/ToolButton.vue'
import { Button } from '@/components/ui/button'
import { DEFAULT_CEILING_MM } from '@/domain/house'
import { HALF_WALL_MM } from '@/modules/house/buildTools'
import { useHouseSession } from '@/modules/house/editor/HouseSession'
import { useBuildTools } from '@/modules/house/useBuildTools'
import { useFurnitureStore, useMaterialsStore } from '@/stores'
import { clearGroup, disposeObject } from '@/three/dispose'
import { appearanceKey, applyEdgePalette, buildFurnitureGroup, decorationsKey, setHighlighted } from '@/three/furniture'
import { buildRooms } from '@/three/house'
import { buildFixture, clearLights, lightSources, MAX_DRAWN_LIGHTS, refreshShadows } from '@/three/lights'
import { models as modelLibrary, objectUidOf } from '@/three/models'
import { ObjectLayer, yawOf } from '@/three/ObjectLayer'
import { degToRad, mm, toMm } from '@/three/units'
import { useThreeViewport } from '@/three/useThreeViewport'
import BuildToolbar from './BuildToolbar.vue'

/** The plan in 3D or from above: picks, drags and builds on it, and shows what the session says. */
const house = useHouseSession()
const { draft, doc, plan, view, selection, placements, building: construction, lights, report: { analysis } } = house
const { mode, gizmo, magnet, fullWalls, lit, problems, tool, wallHeight } = view
const { target } = selection
const catalog = useFurnitureStore()
const materials = useMaterialsStore()

/** The selected thing's uid, when it's of this kind. */
const chosen = (kind: HouseTarget['kind']) => target.value?.kind === kind ? target.value.uid : null

/** What is painted red or amber: nothing with the warnings off, for furniture to show its own colours. */
const marked = computed(() => problems.value ? analysis.value : { levels: new Map<string, ProblemLevel>(), blockedOpenings: new Set<string>() })

const container = ref<HTMLElement | null>(null)
const viewport = useThreeViewport(container)
viewport.addGround(40)
applyEdgePalette(viewport.palette.value)

const roomsGroup = new THREE.Group()
const placementsGroup = new THREE.Group()
const fixturesGroup = new THREE.Group()
const sourcesGroup = new THREE.Group()
viewport.scene.add(roomsGroup, placementsGroup, fixturesGroup, sourcesGroup)

const transform = new TransformControls(viewport.perspective, viewport.renderer.domElement)
transform.setTranslationSnap(0.01)
transform.setRotationSnap(degToRad(15))
viewport.scene.add(transform.getHelper())

const objects = new ObjectLayer(transform, {
  objects: () => draft.value.objects,
  scenery: [placementsGroup],
  stepMm: 10,
  change: (_, patch) => house.models.update(patch),
})
viewport.scene.add(objects.group)

transform.addEventListener('dragging-changed', event => viewport.setOrbitEnabled(!event.value))
transform.addEventListener('objectChange', () => {
  const { placementUid, lightUid } = transform.object?.userData ?? {}
  if (placementUid || lightUid)
    dragTo(transform.object!, placementUid, lightUid)
})
transform.addEventListener('mouseDown', () => house.gesture(true))
transform.addEventListener('mouseUp', () => {
  if (transform.object?.userData.placementUid)
    placements.settle(transform.object.userData.placementUid)
  house.gesture(false)
})

function dragTo(node: THREE.Object3D, placementUid?: string, lightUid?: string) {
  const turned = { rotation_deg: yawOf(node) }
  const at = { x: toMm(node.position.x, 10), z: toMm(node.position.z, 10) }
  if (placementUid) {
    if (gizmo.value === 'rotate')
      doc.value.updatePlacement(placementUid, turned)
    else
      placements.move(placementUid, at)
  }
  else if (lightUid) {
    if (gizmo.value === 'rotate')
      doc.value.updateLight(lightUid, turned)
    else
      lights.move(lightUid, { ...at, height: mode.value === '3d' ? toMm(node.position.y, 10) : doc.value.light(lightUid)?.height_mm ?? 0 })
  }
}

function ceilingOver(light: HouseLight): number {
  return plan.value.roomAt({ x: light.x_mm, z: light.z_mm })?.height_mm ?? DEFAULT_CEILING_MM
}

/** Keeps the group of a lamp while it changes, since the gizmo may be holding it. */
function syncLights() {
  const flat = mode.value === '2d'
  const existing = new Map<string, THREE.Object3D>(fixturesGroup.children.map(child => [child.userData.lightUid, child]))
  const selectedUid = chosen('light')

  for (const light of draft.value.lights) {
    const fresh = buildFixture(light, { flat, ceiling: ceilingOver(light), lit: lit.value, selected: light.uid === selectedUid })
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
    sourcesGroup.add(...lightSources(draft.value.lights).slice(0, MAX_DRAWN_LIGHTS))
}

/** Gives the gizmo to what is selected, if it can be dragged. */
function attachGizmo() {
  const rotating = gizmo.value === 'rotate'
  transform.size = rotating ? 1.1 : 1
  if (tool.value !== 'select') {
    transform.detach()
    return
  }
  if (objects.hold(chosen('object'), rotating ? 'rotate' : gizmo.value === 'scale' ? 'scale' : 'translate', mode.value === '2d'))
    return

  const node = fixturesGroup.children.find(child => child.userData.lightUid === chosen('light'))
    ?? placementsGroup.children.find(child => child.userData.placementUid === chosen('placement'))
  if (!node) {
    transform.detach()
    return
  }
  if (transform.object !== node)
    transform.attach(node)
  transform.setMode(rotating ? 'rotate' : 'translate')
  transform.showX = transform.showZ = !rotating
  // Lamps also go up and down...
  transform.showY = rotating || (target.value?.kind === 'light' && mode.value === '3d')
}

function syncObjects() {
  objects.sync(chosen('object'))
  attachGizmo()
  refreshShadows(sourcesGroup.children)
}

function rebuildRooms() {
  clearGroup(roomsGroup)
  roomsGroup.add(buildRooms(plan.value, {
    mode: mode.value,
    palette: viewport.palette.value,
    fullWalls: fullWalls.value,
    selectedRoomUid: chosen('room'),
    selectedOpeningUid: chosen('opening'),
    selectedWallUid: chosen('wall'),
    blockedOpenings: marked.value.blockedOpenings,
  }))
}

/** Reuses each placement's meshes unless its furniture (or the colours of its materials) changed. */
function syncPlacements() {
  const existing = new Map<string, THREE.Object3D>(placementsGroup.children.map(child => [child.userData.placementUid, child]))
  const selectedUid = chosen('placement')

  for (const item of plan.value.placed) {
    const furniture = catalog.byId.get(item.placement.furniture_id)
    if (!furniture)
      continue

    const key = `${furniture.id}:${furniture.updated_at}:${appearanceKey(furniture.parts, materials.byId)}:${decorationsKey(furniture)}`
    let group = existing.get(item.uid)
    existing.delete(item.uid)

    if (group && group.userData.key !== key) {
      placementsGroup.remove(group)
      disposeObject(group)
      group = undefined
    }

    if (!group) {
      group = buildFurnitureGroup(furniture, materials.byId, { centered: true })
      group.userData = { placementUid: item.uid, key }
      placementsGroup.add(group)
    }

    group.position.set(mm(item.placement.x_mm), mm(item.bottom), mm(item.placement.z_mm))
    group.rotation.set(0, degToRad(item.placement.rotation_deg), 0)
    setHighlighted(group, item.uid === selectedUid, marked.value.levels.get(item.uid) ?? null)
  }

  for (const stale of existing.values()) {
    placementsGroup.remove(stale)
    disposeObject(stale)
  }

  attachGizmo()
  refreshShadows(sourcesGroup.children)
}

// Walls are rebuilt only when rooms change, not on every frame of a furniture drag...
const roomsKey = computed(() => JSON.stringify([
  draft.value.rooms,
  draft.value.walls,
  target.value && ['room', 'opening', 'wall'].includes(target.value.kind) ? target.value : null,
  [...marked.value.blockedOpenings].sort(),
  mode.value,
  fullWalls.value,
]))
watch(roomsKey, () => {
  rebuildRooms()
  refreshShadows(sourcesGroup.children)
}, { immediate: true })
watch(() => [plan.value, catalog.byId, materials.byId, target.value, marked.value.levels, tool.value, modelLibrary.revision.value], syncPlacements, { immediate: true })
watch(() => [draft.value.objects, target.value, tool.value, mode.value, modelLibrary.revision.value], syncObjects, { deep: true, immediate: true })
watch(gizmo, attachGizmo)
watch(() => JSON.stringify([draft.value.lights.map(light => [light, ceilingOver(light)]), chosen('light'), lit.value, mode.value, tool.value]), syncLights, { immediate: true })
watch(() => lit.value && mode.value === '3d', (night) => { viewport.night.value = night }, { immediate: true })
watch(() => JSON.stringify([draft.value.lights, viewport.night.value]), syncSources, { immediate: true })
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
  house: () => draft.value,
  wallHeight: () => wallHeight.value === 'half' && tool.value === 'wall' ? HALF_WALL_MM : draft.value.rooms[0]?.height_mm ?? DEFAULT_CEILING_MM,
  selectedRoom: () => chosen('room'),
  walls: () => roomsGroup.children,
  light: (point, free) => lights.preview(point, free || !magnet.value),
  act: action => construction.act(action),
  moveWall: (roomUid, side, line) => construction.moveWall(roomUid, side, line),
  gesture: active => house.gesture(active),
})
const buildTip = building.tip

/** The closest thing around this mesh that has one of these in its data. */
function ownerOf(mesh: THREE.Object3D | undefined, ...keys: string[]): THREE.Object3D['userData'] | null {
  for (let at: THREE.Object3D | null = mesh ?? null; at; at = at.parent) {
    if (keys.some(key => at!.userData[key]))
      return at.userData
  }

  return null
}

/** What is drawn under the pointer: lamps and furniture first, then openings, loose walls and floors. */
function targetAt(event: PointerEvent): HouseTarget | null {
  const lamp = ownerOf(viewport.pick(event, fixturesGroup.children)?.object, 'lightUid')
  if (lamp)
    return { kind: 'light', uid: lamp.lightUid }

  const mesh = viewport.pick(event, [...placementsGroup.children, ...objects.group.children])?.object
  const objectUid = objectUidOf(mesh)
  // The ones on a furniture belong to it...
  if (objectUid && draft.value.objects.some(o => o.uid === objectUid))
    return { kind: 'object', uid: objectUid }
  const placed = ownerOf(mesh, 'placementUid')
  if (placed)
    return { kind: 'placement', uid: placed.placementUid }

  const { openingUid, wallUid, roomUid } = ownerOf(viewport.pick(event, roomsGroup.children)?.object, 'openingUid', 'wallUid', 'roomUid') ?? {}
  if (openingUid)
    return { kind: 'opening', uid: openingUid, roomUid }
  if (wallUid)
    return { kind: 'wall', uid: wallUid }

  return roomUid ? { kind: 'room', uid: roomUid } : null
}

viewport.onClick((event) => {
  // The building tools take every click while one is chosen...
  if (tool.value !== 'select')
    return

  if (event.button === 2)
    house.openMenu(targetAt(event), event.clientX, event.clientY)
  else if (event.button === 0 && !transform.dragging && !transform.axis && !building.pushing())
    selection.select(targetAt(event))
})

function frame() {
  const box = new THREE.Box3().setFromObject(roomsGroup).union(new THREE.Box3().setFromObject(placementsGroup))
  viewport.frame(box, 1.1)
}

const handle: ViewportHandle = { frame, cancelDrawing: building.cancel, surfaceFor: (uid, on) => objects.surfaceFor(uid, on) }

onMounted(() => {
  view.viewport.value = handle
  frame()
})

onBeforeUnmount(() => {
  view.viewport.value = null
  transform.detach()
  transform.dispose()
  clearLights(sourcesGroup)
})
</script>

<template>
  <div class="relative size-full">
    <div ref="container" class="absolute inset-0 overflow-hidden rounded-xl" />

    <ToolBar class="absolute top-3 left-3" role="radiogroup" aria-label="Vista">
      <Button size="xs" :variant="mode === '3d' ? 'selected' : 'ghost'" role="radio" :aria-checked="mode === '3d'" data-testid="view-3d" @click="mode = '3d'">
        <Box /> 3D
      </Button>
      <Button size="xs" :variant="mode === '2d' ? 'selected' : 'ghost'" role="radio" :aria-checked="mode === '2d'" data-testid="view-2d" @click="mode = '2d'">
        <MapIcon /> Planta
      </Button>
    </ToolBar>

    <ToolBar class="absolute top-3 right-3">
      <ToolButton :icon="Move" label="Mover" shortcut="G" :pressed="gizmo === 'move'" @click="gizmo = 'move'" />
      <ToolButton :icon="RotateCw" label="Girar" :pressed="gizmo === 'rotate'" :disabled="mode === '2d'" data-testid="gizmo-rotate" @click="gizmo = 'rotate'">
        Girar (de 15° em 15°) <kbd class="ml-1 opacity-70">E</kbd> · 90° <kbd class="ml-1 opacity-70">R</kbd>
      </ToolButton>
      <ToolButton v-if="target?.kind === 'object'" :icon="Scaling" label="Tamanho" shortcut="S" :pressed="gizmo === 'scale'" data-testid="gizmo-scale" @click="gizmo = 'scale'">
        Aumentar ou diminuir o modelo
      </ToolButton>
      <ToolButton :icon="Magnet" label="Restringir aos cômodos" shortcut="M" :pressed="magnet" data-testid="snap" @click="magnet = !magnet">
        Restringir: não atravessa paredes e gruda nelas a menos de 12 cm
      </ToolButton>
      <div class="bg-border mx-0.5 h-5 w-px" />
      <ToolButton :icon="BrickWall" label="Paredes inteiras" shortcut="W" :pressed="fullWalls" :disabled="mode === '2d'" @click="fullWalls = !fullWalls">
        Paredes inteiras (mostra portas e janelas na altura real)
      </ToolButton>
      <ToolButton :icon="Lightbulb" label="Ver com as luzes acesas" shortcut="N" :pressed="lit" :disabled="mode === '2d'" :class="{ 'text-amber-500': lit }" data-testid="lit" @click="lit = !lit">
        Noite: só as luminárias iluminam
      </ToolButton>
      <ToolButton :icon="TriangleAlert" label="Avisos" shortcut="A" :pressed="problems" data-testid="problems-toggle" @click="problems = !problems">
        Avisos: colore os móveis e as aberturas com restrições
      </ToolButton>
      <ToolButton :icon="Focus" label="Enquadrar" shortcut="Home" @click="frame" />
    </ToolBar>

    <p
      v-if="buildTip"
      class="pointer-events-none absolute z-10 rounded-md border px-2 py-1 text-xs font-medium whitespace-nowrap tabular-nums shadow-sm"
      :class="buildTip.bad ? 'bg-destructive text-white' : 'bg-card'"
      :style="{ left: `${buildTip.x + 14}px`, top: `${buildTip.y + 14}px` }"
      data-testid="build-tip"
    >
      {{ buildTip.text }}
    </p>

    <BuildToolbar />
  </div>
</template>
