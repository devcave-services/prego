<script setup lang="ts">
import type { GizmoMode, HouseSelection } from '@/modules/house/components/HouseViewport.vue'
import type { ViewMode } from '@/three/useThreeViewport'
import type { BuildTool, WallHeight } from '@/modules/house/buildTools'
import type { BuildAction } from '@/modules/house/useBuildTools'
import type { AutoLightKind, Point } from '@/domain/house'
import type { Furniture, HouseInput, LightKind, OpeningKind, Placement, Room, SceneModel, WallSide } from '@/types'
import { Activity, Armchair, Box, Camera, CircleAlert, ClipboardList, EllipsisVertical, LayoutGrid, MousePointer2, Receipt, TriangleAlert } from '@lucide/vue'
import { useEventListener } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import EstimatePanel from '@/components/EstimatePanel.vue'
import RenderDialog from '@/components/RenderDialog.vue'
import ModelDialog from '@/components/models/ModelDialog.vue'
import SceneObjectInspector from '@/components/models/SceneObjectInspector.vue'
import SceneObjectMenu from '@/components/models/SceneObjectMenu.vue'
import EditorHeader from '@/components/editor/EditorHeader.vue'
import EditorLayout from '@/components/editor/EditorLayout.vue'
import FurnitureCatalog from '@/modules/house/components/FurnitureCatalog.vue'
import HouseAnalysisPanel from '@/modules/house/components/HouseAnalysisPanel.vue'
import HouseContextMenu from '@/modules/house/components/HouseContextMenu.vue'
import HouseProduction from '@/modules/house/components/HouseProduction.vue'
import LightInspector from '@/modules/house/components/LightInspector.vue'
import HouseViewport from '@/modules/house/components/HouseViewport.vue'
import ModelCatalog from '@/modules/house/components/ModelCatalog.vue'
import OpeningInspector from '@/modules/house/components/OpeningInspector.vue'
import PlacementInspector from '@/modules/house/components/PlacementInspector.vue'
import RoomInspector from '@/modules/house/components/RoomInspector.vue'
import RoomList from '@/modules/house/components/RoomList.vue'
import WallInspector from '@/modules/house/components/WallInspector.vue'
import { BUILD_TOOLS, HALF_WALL_MM } from '@/modules/house/buildTools'
import { placementClipboard } from '@/modules/house/placementClipboard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { TooltipProvider } from '@/components/ui/tooltip'
import { DocumentEditor } from '@/composables/DocumentEditor'
import { FloorPlan, HouseAnalyzer, HouseDocument, LightPlanner, PlacementConstraints, PlanBuilder, toHouseInput } from '@/domain/house'
import { SceneObjects } from '@/domain/scene'
import { estimateHouse } from '@/lib/estimate'
import { formatCurrency, formatNumber, lightKindLabels, openingKindLabels } from '@/lib/format'
import { houseContent } from '@/three/render/content'
import { useFurnitureStore, useHousesStore, useMaterialsStore, useSceneModelsStore, useSettingsStore } from '@/stores'

/**
 * The full-screen house editor: furniture catalogue and rooms on the left, the
 * plan in 3D or 2D in the middle, and on the right the inspector of whatever
 * is selected (a furniture, a room, a door or window), the constraint check
 * and the cost of everything placed.
 */
const props = defineProps<{
  source: HouseInput
  houseId: number
}>()

type InspectorTab = 'selection' | 'analysis' | 'summary'
type CatalogTab = 'furniture' | 'models' | 'rooms'

const houses = useHousesStore()
const furnitureStore = useFurnitureStore()
const materials = useMaterialsStore()
const settingsStore = useSettingsStore()
const sceneModels = useSceneModelsStore()

const editor = new DocumentEditor<HouseInput>(props.source, {
  isNew: false,
  persist: draft => houses.update(props.houseId, toHouseInput(draft)),
})
const { draft, history } = editor
const doc = computed(() => new HouseDocument(draft.value))
const plan = computed(() => new FloorPlan(draft.value, furnitureStore.byId))
const constraints = computed(() => new PlacementConstraints(plan.value))
const analyzer = new HouseAnalyzer()
const analysis = computed(() => analyzer.analyze(plan.value))
const currency = computed(() => settingsStore.settings.currency)

const selection = ref<HouseSelection | null>(null)
const tab = ref<InspectorTab>('selection')
const catalogTab = ref<CatalogTab>('furniture')
const mode = ref<ViewMode>('3d')
const gizmo = ref<GizmoMode>('move')
const fullWalls = ref(false)
const snap = ref(true)
const layout = ref<InstanceType<typeof EditorLayout> | null>(null)
const renderOpen = ref(false)
const viewport = ref<{ frame: () => void, cancelDrawing: () => boolean, surfaceFor: (uid: string, on: 'below' | 'top') => number } | null>(null)
const tool = ref<BuildTool>('select')
const wallHeight = ref<WallHeight>('full')
const lightKind = ref<LightKind>('ceiling')
const lit = ref(false)
const modelsOpen = ref(false)
const objectMenu = ref<InstanceType<typeof SceneObjectMenu> | null>(null)
const menu = ref<InstanceType<typeof HouseContextMenu> | null>(null)
const productionOpen = ref(false)
/** Placements the BOM opens with; null for all. */
const productionOf = ref<string[] | null>(null)

const selectedItem = computed(() => selection.value?.kind === 'placement' ? plan.value.find(selection.value.uid) : undefined)
const selectedRoom = computed(() => {
  const s = selection.value
  if (s?.kind === 'room')
    return doc.value.room(s.uid)
  if (s?.kind === 'opening')
    return doc.value.room(s.roomUid)

  return undefined
})
const selectedOpening = computed(() => {
  const s = selection.value
  return s?.kind === 'opening' ? doc.value.opening(s.roomUid, s.uid) : undefined
})

const selectedWall = computed(() => selection.value?.kind === 'wall' ? doc.value.looseWall(selection.value.uid) : undefined)

const selectedLight = computed(() => selection.value?.kind === 'light' ? doc.value.light(selection.value.uid) : undefined)
/** Imported models, only for looks. */
const objects = computed(() => new SceneObjects(draft.value.objects))
const selectedObject = computed(() => selection.value?.kind === 'object' ? objects.value.find(selection.value.uid) : undefined)
const lighting = computed(() => new LightPlanner(plan.value))
const roomOfLight = computed(() => selectedLight.value && plan.value.roomAt({ x: selectedLight.value.x_mm, z: selectedLight.value.z_mm }))

/** Room new furniture goes into: the selected one, the one of the selected furniture, or the first. */
const targetRoom = computed<Room | undefined>(() =>
  selectedRoom.value
  ?? plan.value.room(selectedItem.value?.placement.room_uid)
  ?? draft.value.rooms[0],
)

const placedFurniture = computed(() =>
  draft.value.placements
    .map(p => furnitureStore.find(p.furniture_id))
    .filter((f): f is Furniture => f !== undefined),
)
const estimate = computed(() => estimateHouse(placedFurniture.value, materials.items, settingsStore.settings))
const stats = computed(() => {
  const openings = draft.value.rooms.flatMap(r => r.openings)
  return {
    area: draft.value.rooms.reduce((sum, r) => sum + (r.width_mm * r.depth_mm) / 1_000_000, 0),
    doors: openings.filter(o => o.kind !== 'window').length,
    windows: openings.filter(o => o.kind === 'window').length,
  }
})

const issuesOfSelected = computed(() => {
  const s = selection.value
  if (!s)
    return []
  if (s.kind === 'placement')
    return analysis.value.issues.filter(i => i.placement_uids.includes(s.uid))
  if (s.kind === 'wall' || s.kind === 'light' || s.kind === 'object')
    return []
  if (s.kind === 'opening')
    return analysis.value.issues.filter(i => i.opening_uid === s.uid && i.level !== 'info')

  return analysis.value.issues.filter(i => i.room_uid === s.uid)
})

// Undo or a removal can take away what was selected...
watch(plan, () => {
  const s = selection.value
  if ((s?.kind === 'placement' && !selectedItem.value) || (s?.kind === 'room' && !selectedRoom.value) || (s?.kind === 'opening' && !selectedOpening.value) || (s?.kind === 'wall' && !selectedWall.value) || (s?.kind === 'light' && !selectedLight.value) || (s?.kind === 'object' && !selectedObject.value))
    selection.value = null
})

function select(next: HouseSelection | null) {
  selection.value = next
  if (next)
    tab.value = 'selection'
}

function selectPlacement(uid: string) {
  select({ kind: 'placement', uid })
}

function selectOpening(uid: string, roomUid: string) {
  select({ kind: 'opening', uid, roomUid })
}

// --- Furniture ---

function insert(furniture: Furniture) {
  const room = targetRoom.value
  const placement = doc.value.addPlacement(furniture, room)
  // Off the middle of the room to the nearest spot where it fits (against a wall when it's fixed to one)...
  const spot = constraints.value.freeSpot(placement.uid, analyzer)
  if (spot)
    doc.value.updatePlacement(placement.uid, spot)
  else if (furniture.mounting !== 'floor')
    againstWall(placement.uid)

  selectPlacement(placement.uid)
  if (spot)
    toast.success(`${furniture.name} inserido${room ? ` em ${room.name}` : ''}.`)
  else
    toast.warning(`${furniture.name} não coube livre${room ? ` em ${room.name}` : ''}.`, { description: 'Ficou no cômodo mesmo assim: veja as restrições e arraste para onde quiser.' })
}

/** A dragged position, kept inside the room and snapped to walls when the magnet is on. */
function move(uid: string, point: { x: number, z: number }) {
  if (snap.value) {
    doc.value.updatePlacement(uid, constraints.value.constrain(uid, point))
    return
  }

  doc.value.updatePlacement(uid, { x_mm: Math.round(point.x), z_mm: Math.round(point.z) })
}

function settle(uid: string) {
  const placement = doc.value.placement(uid)
  if (placement && snap.value)
    doc.value.updatePlacement(uid, constraints.value.constrain(uid, { x: placement.x_mm, z: placement.z_mm }))
  doc.value.syncRooms(plan.value)
}

function rotate(uid: string, deltaDeg: number) {
  doc.value.rotatePlacement(uid, deltaDeg)
  // Turning a long piece next to a wall would push it into the wall...
  settle(uid)
}

function againstWall(uid: string) {
  const position = constraints.value.againstNearestWall(uid)
  if (position)
    doc.value.updatePlacement(uid, position)
  else
    toast.error('Coloque o móvel dentro de um cômodo primeiro.')
}

function duplicatePlacement(uid: string) {
  const copy = doc.value.duplicatePlacement(uid)
  if (copy)
    settleCopy(copy)
}

function copyPlacement(uid: string) {
  const placement = doc.value.placement(uid)
  if (!placement)
    return
  placementClipboard.copy(placement)
  toast.info(`${selectedItem.value?.name ?? 'Móvel'} copiado.`, { description: 'Ctrl+V cola no cômodo selecionado.' })
}

/** Pastes in the selected room, or next to the original when it's in the same one. */
function paste() {
  const source = placementClipboard.get()
  if (!source)
    return
  if (!furnitureStore.byId.has(source.furniture_id)) {
    toast.error('O móvel copiado não existe mais.')
    return
  }

  const room = targetRoom.value
  const at = room && room.uid !== source.room_uid
    ? { x_mm: Math.round(room.x_mm + room.width_mm / 2), z_mm: Math.round(room.z_mm + room.depth_mm / 2), room_uid: room.uid }
    : { x_mm: source.x_mm + 200, z_mm: source.z_mm + 200, room_uid: room?.uid ?? null }
  settleCopy(doc.value.pastePlacement(source, at))
}

/** Moves a copy to the nearest free spot of its room. */
function settleCopy(copy: Placement) {
  const spot = constraints.value.freeSpot(copy.uid, analyzer)
  if (spot)
    doc.value.updatePlacement(copy.uid, spot)
  else
    toast.warning('Não há espaço livre para a cópia neste cômodo.', { description: 'Ela ficou ao lado do original; arraste para outro lugar.' })
  selectPlacement(copy.uid)
}

function removePlacement(uid: string) {
  doc.value.removePlacement(uid)
  selection.value = null
}

// --- Rooms and openings ---

function createRoom(room: Omit<Room, 'uid'>) {
  const created = doc.value.addRoom(room)
  select({ kind: 'room', uid: created.uid })
  viewport.value?.frame()
}

// --- Building tools ---

/** What was drawn on the plan, opened in a wall or knocked down. */
function build(action: BuildAction) {
  if (action.type === 'light') {
    const light = doc.value.addLight(lighting.value.create(lightKind.value, action.point, snap.value && !action.free))
    select({ kind: 'light', uid: light.uid })
    return
  }

  const builder = new PlanBuilder(doc.value)

  if (action.type === 'room' || action.type === 'wall') {
    const result = action.type === 'room'
      ? builder.drawRoom(action.a, action.b)
      : wallHeight.value === 'half' ? builder.drawWall(action.a, action.b, HALF_WALL_MM) : builder.drawWall(action.a, action.b)
    if (!result.ok) {
      toast.error(result.reason)
      return
    }
    const room = result.rooms.at(-1)
    if (room)
      select({ kind: 'room', uid: room.uid })
    else if (result.walls.length)
      select({ kind: 'wall', uid: result.walls.at(-1)!.uid })
    if (room && action.type === 'wall')
      toast.success(`${room.name} criado: as paredes fecharam um cômodo.`)
  }
  else if (action.type === 'opening') {
    const placed = builder.placeOpening(action.spot, action.kind)
    if (!placed) {
      toast.error(action.spot.kind === 'loose' ? 'Parede solta não recebe portas nem janelas.' : 'Não há espaço livre nesse ponto da parede.')
      return
    }
    selectOpening(placed.opening.uid, placed.roomUid)
  }
  else if (!builder.demolish(action.spot)) {
    toast.error('Esse trecho de parede é curto demais para abrir.')
    return
  }

  doc.value.syncRooms(plan.value)
}

function moveWall(roomUid: string, side: WallSide, line: number) {
  new PlanBuilder(doc.value).moveWall(roomUid, side, line)
}

// --- Lights ---

/** What the light tool shows before the click. */
function previewLight(point: Point, free: boolean) {
  const { x_mm, z_mm } = free ? { x_mm: point.x, z_mm: point.z } : lighting.value.settle(lightKind.value, point)
  return { at: { x: x_mm, z: z_mm }, text: `${lightKindLabels[lightKind.value]} · ${plan.value.roomAt(point)?.name ?? 'fora dos cômodos'}` }
}

function moveLight(uid: string, to: Point & { height: number }) {
  const light = doc.value.light(uid)
  if (light)
    doc.value.updateLight(uid, { ...(snap.value ? lighting.value.settle(light.kind, to, light.rotation_deg) : { x_mm: to.x, z_mm: to.z }), height_mm: to.height })
}

/** Another kind of lamp in the same place, at the height and on the wall that kind goes. */
function changeLightKind(uid: string, kind: LightKind) {
  const light = doc.value.light(uid)
  if (!light)
    return
  const { height_mm, x_mm, z_mm, rotation_deg } = lighting.value.create(kind, { x: light.x_mm, z: light.z_mm })
  doc.value.updateLight(uid, { kind, height_mm, x_mm, z_mm, rotation_deg })
}

function duplicateLight(uid: string) {
  const copy = doc.value.duplicateLight(uid)
  if (copy)
    select({ kind: 'light', uid: copy.uid })
}

function lightRoom(room: Room, kind: AutoLightKind) {
  const lights = lighting.value.layout(room, kind)
  doc.value.replaceCeilingLights(lighting.value.lightsIn(room, draft.value.lights), lights)
  toast.success(`${lights.length} ${kind === 'spot' ? (lights.length === 1 ? 'spot' : 'spots') : (lights.length === 1 ? 'plafon' : 'plafons')} em ${room.name}.`, { description: 'Substitui plafons e spots que já estavam no cômodo. Ctrl+Z desfaz.' })
}

// --- Imported models ---

/** On the floor in the middle of the target room, beside whatever model already stands there. */
function insertModel(model: SceneModel) {
  const room = targetRoom.value
  const at = { x_mm: Math.round(room ? room.x_mm + room.width_mm / 2 : 0), y_mm: 0, z_mm: Math.round(room ? room.z_mm + room.depth_mm / 2 : 0) }
  while (draft.value.objects.some(o => Math.hypot(o.x_mm - at.x_mm, o.z_mm - at.z_mm) < 100))
    at.x_mm += 400
  tool.value = 'select'
  select({ kind: 'object', uid: objects.value.add(model, at).uid })
}

function duplicateObject(uid: string) {
  const copy = objects.value.duplicate(uid)
  if (copy)
    select({ kind: 'object', uid: copy.uid })
}

function removeObject(uid: string) {
  objects.value.remove(uid)
  selection.value = null
}

function turnObject() {
  if (selectedObject.value)
    objects.value.update(selectedObject.value.uid, { rotation_deg: selectedObject.value.rotation_deg + 90 })
}

function restObject(on: 'below' | 'top') {
  if (selectedObject.value)
    objects.value.update(selectedObject.value.uid, { y_mm: viewport.value?.surfaceFor(selectedObject.value.uid, on) ?? 0 })
}

/** The plan as it was when a drag of a wall, lamp or model began. */
let beforeGesture = ''

/** Dragging a wall, a lamp or a model is one undo step, even with pauses in the middle. */
function onGesture(active: boolean) {
  if (active) {
    beforeGesture = JSON.stringify([draft.value.rooms, draft.value.lights, draft.value.objects])
    history.pause()
    return
  }

  doc.value.syncRooms(plan.value)
  history.resume(JSON.stringify([draft.value.rooms, draft.value.lights, draft.value.objects]) !== beforeGesture)
}

// --- Context menu and BOM ---

function openMenu(target: HouseSelection | null, x: number, y: number) {
  select(target)
  if (target?.kind === 'object') {
    void objectMenu.value?.show(x, y)
    return
  }
  void menu.value?.show(x, y)
}

const furnitureOfRoom = (uid: string) => plan.value.placed.filter(item => item.placement.room_uid === uid).map(item => item.uid)

/** The BOM of what is selected (a furniture, or all of a room), or of the whole house. */
function openProduction(ofSelection: boolean) {
  const s = ofSelection ? selection.value : null
  productionOf.value = s?.kind === 'placement' ? [s.uid] : s?.kind === 'room' ? furnitureOfRoom(s.uid) : null
  productionOpen.value = true
}

function removeRoom(uid: string) {
  const room = doc.value.room(uid)
  doc.value.removeRoom(uid)
  selection.value = null
  if (room)
    toast.info(`Cômodo "${room.name}" excluído.`, { description: 'Os móveis dele ficaram na planta. Ctrl+Z desfaz.' })
}

function addOpening(roomUid: string, kind: OpeningKind) {
  const opening = doc.value.addOpening(roomUid, kind)
  if (!opening) {
    toast.error(`Não sobrou trecho livre de parede para ${openingKindLabels[kind].toLowerCase()}.`, {
      description: 'Diminua ou remova outra abertura, ou aumente o cômodo.',
    })
    return
  }

  selectOpening(opening.uid, roomUid)
}

function removeOpening(roomUid: string, uid: string) {
  doc.value.removeOpening(roomUid, uid)
  select({ kind: 'room', uid: roomUid })
}

// --- Saving ---

async function save() {
  if (!draft.value.name.trim()) {
    toast.error('Dê um nome à planta antes de salvar.')
    return
  }

  if (await editor.save())
    toast.success('Planta salva.')
}

function discard() {
  editor.discard()
  selection.value = null
}

// --- Keyboard ---

function removeSelected() {
  const s = selection.value
  if (s?.kind === 'placement')
    removePlacement(s.uid)
  else if (s?.kind === 'opening')
    removeOpening(s.roomUid, s.uid)
  else if (s?.kind === 'wall')
    doc.value.removeWall(s.uid)
  else if (s?.kind === 'light')
    doc.value.removeLight(s.uid)
  else if (s?.kind === 'object')
    removeObject(s.uid)
}

/** Shows a tab of the inspector, bringing the panel back if it's hidden. */
function showTab(next: InspectorTab) {
  tab.value = next
  layout.value?.reveal('right')
}

useEventListener('keydown', (event: KeyboardEvent) => {
  const target = event.target as HTMLElement
  if (target.closest('input, textarea, select, [contenteditable], [role="dialog"], [role="menu"], [role="listbox"]'))
    return

  const key = event.key.toLowerCase()
  const mod = event.ctrlKey || event.metaKey
  const placementUid = selection.value?.kind === 'placement' ? selection.value.uid : null

  if (mod && key === 'z') {
    event.preventDefault()
    if (event.shiftKey)
      history.redo()
    else
      history.undo()
  }
  else if (mod && key === 'y') {
    event.preventDefault()
    history.redo()
  }
  else if (mod && key === 's') {
    event.preventDefault()
    void save()
  }
  else if (mod && key === 'd') {
    event.preventDefault()
    if (placementUid)
      duplicatePlacement(placementUid)
    else if (selection.value?.kind === 'light')
      duplicateLight(selection.value.uid)
    else if (selection.value?.kind === 'object')
      duplicateObject(selection.value.uid)
  }
  else if (mod && key === 'c') {
    // Text selected on the page is what the browser should copy...
    if (!placementUid || window.getSelection()?.toString())
      return
    event.preventDefault()
    copyPlacement(placementUid)
  }
  else if (mod && key === 'v') {
    if (!placementClipboard.filled.value)
      return
    event.preventDefault()
    paste()
  }
  else if (mod || event.altKey) {
    // Leave other browser shortcuts alone...
  }
  else if (key === 'delete' || key === 'backspace') {
    removeSelected()
  }
  else if (key === 'escape' && tool.value !== 'select') {
    if (!viewport.value?.cancelDrawing())
      tool.value = 'select'
  }
  else if (key === 'escape') {
    const s = selection.value
    selection.value = s?.kind === 'opening' ? { kind: 'room', uid: s.roomUid } : null
  }
  else if (key === 'r' && placementUid) {
    rotate(placementUid, event.shiftKey ? -90 : 90)
  }
  else if (key === 'r' && selectedObject.value) {
    turnObject()
  }
  else if (key === 's' && selectedObject.value) {
    gizmo.value = 'scale'
  }
  else if (key === 'e' && mode.value === '3d') {
    gizmo.value = 'rotate'
  }
  else if (key === 'g') {
    gizmo.value = 'move'
  }
  else if (key === 'w') {
    fullWalls.value = !fullWalls.value
  }
  else if (key === 'n') {
    lit.value = !lit.value
  }
  else if (key === 'm') {
    snap.value = !snap.value
  }
  else if (key === '1') {
    mode.value = '3d'
  }
  else if (key === '2') {
    mode.value = '2d'
  }
  else if (key === 'home') {
    viewport.value?.frame()
  }
  else {
    tool.value = BUILD_TOOLS.find(t => t.key.toLowerCase() === key)?.value ?? tool.value
  }
})

const tabs: Array<{ value: InspectorTab, label: string, icon: typeof Activity }> = [
  { value: 'selection', label: 'Seleção', icon: MousePointer2 },
  { value: 'analysis', label: 'Restrições', icon: Activity },
  { value: 'summary', label: 'Resumo', icon: Receipt },
]

const selectionLabel = computed(() => {
  if (selectedItem.value)
    return selectedItem.value.name
  if (selectedOpening.value && selectedRoom.value)
    return `${openingKindLabels[selectedOpening.value.kind]} · ${selectedRoom.value.name}`

  if (selectedWall.value)
    return 'Parede solta'
  if (selectedLight.value)
    return lightKindLabels[selectedLight.value.kind]
  if (selectedObject.value)
    return selectedObject.value.name

  return selectedRoom.value?.name ?? null
})
</script>

<template>
  <TooltipProvider :delay-duration="300">
    <div class="bg-background flex h-svh flex-col gap-2 p-2 pb-0">
      <EditorHeader
        v-model:name="draft.name"
        back-to="/montagem"
        back-label="Plantas"
        name-placeholder="Nome da planta"
        :state="editor.state.value"
        :can-undo="history.canUndo.value"
        :can-redo="history.canRedo.value"
        @undo="history.undo()"
        @redo="history.redo()"
        @save="save"
        @discard="discard"
      >
        <template #actions>
          <button
            v-if="analysis.errors || analysis.warnings"
            type="button"
            class="hover:bg-muted flex items-center gap-1.5 rounded-lg px-1.5 py-1"
            title="Ver restrições"
            data-testid="problems"
            @click="showTab('analysis')"
          >
            <Badge v-if="analysis.errors" variant="destructive" class="gap-1">
              <CircleAlert class="size-3" /> {{ analysis.errors }}
            </Badge>
            <Badge v-if="analysis.warnings" variant="outline" class="gap-1 border-amber-500/50 text-amber-700 dark:text-amber-400">
              <TriangleAlert class="size-3" /> {{ analysis.warnings }}
            </Badge>
          </button>
          <button type="button" class="hover:bg-muted rounded-lg px-3 py-0.5 text-right" title="Ver resumo" @click="showTab('summary')">
            <span class="text-muted-foreground block text-[10px] leading-tight">Custo dos móveis</span>
            <span class="block text-sm leading-tight font-semibold tabular-nums" data-testid="total-cost">{{ formatCurrency(estimate.total, currency) }}</span>
          </button>
          <Separator orientation="vertical" class="h-5! self-center!" />
        </template>
        <template #menu>
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <Button variant="ghost" size="icon-sm" aria-label="Mais opções" title="Mais opções" data-testid="more-menu">
                <EllipsisVertical />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" class="w-64">
              <DropdownMenuItem :disabled="!placedFurniture.length" data-testid="open-production" @select="openProduction(false)">
                <ClipboardList /> BOM e plano de corte…
              </DropdownMenuItem>
              <DropdownMenuItem :disabled="!draft.rooms.length" data-testid="open-render" @select="renderOpen = true">
                <Camera /> Renderizar imagem…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </template>
      </EditorHeader>

      <EditorLayout id="house" ref="layout" :right-size="352">
        <template #left>
          <Tabs v-model="catalogTab" class="flex min-h-0 flex-1 flex-col gap-0">
            <div class="border-b p-2">
              <TabsList class="grid w-full grid-cols-[1fr_auto_1fr] *:gap-1 *:px-1.5 *:text-xs">
                <TabsTrigger value="furniture" data-testid="tab-furniture">
                  <Armchair /> Móveis
                </TabsTrigger>
                <TabsTrigger value="models" data-testid="tab-models">
                  <Box /> 3D
                </TabsTrigger>
                <TabsTrigger value="rooms" data-testid="tab-rooms">
                  <LayoutGrid /> Cômodos
                </TabsTrigger>
              </TabsList>
            </div>
            <ScrollArea class="min-h-0 flex-1">
              <TabsContent value="furniture" class="mt-0">
                <FurnitureCatalog :furniture="furnitureStore.items" :materials="materials.byId" :target-room="targetRoom?.name ?? null" @insert="insert" />
              </TabsContent>
              <TabsContent value="models" class="mt-0">
                <ModelCatalog
                  :models="sceneModels.items"
                  :objects="draft.objects"
                  :selected-uid="selectedObject?.uid ?? null"
                  :target-room="targetRoom?.name ?? null"
                  @browse="modelsOpen = true"
                  @insert="insertModel"
                  @select="uid => select({ kind: 'object', uid })"
                />
              </TabsContent>
              <TabsContent value="rooms" class="mt-0">
                <RoomList
                  :rooms="draft.rooms"
                  :selected-uid="selectedRoom?.uid ?? null"
                  @create="createRoom"
                  @draw="tool = 'room'"
                  @select="uid => select({ kind: 'room', uid })"
                />
              </TabsContent>
            </ScrollArea>
          </Tabs>
        </template>

        <HouseViewport
          ref="viewport"
          v-model:mode="mode"
          v-model:gizmo="gizmo"
          v-model:full-walls="fullWalls"
          v-model:snap="snap"
          v-model:tool="tool"
          v-model:wall-height="wallHeight"
          v-model:light-kind="lightKind"
          v-model:lit="lit"
          :place-light="previewLight"
          :plan="plan"
          :house="draft"
          :furniture="furnitureStore.byId"
          :materials="materials.byId"
          :selection="selection"
          :levels="analysis.levels"
          :blocked-openings="analysis.blockedOpenings"
          @select="select"
          @move="move"
          @rotate="(uid, deg) => doc.updatePlacement(uid, { rotation_deg: deg })"
          @move-end="settle"
          @menu="openMenu"
          @move-light="moveLight"
          @rotate-light="(uid, deg) => doc.updateLight(uid, { rotation_deg: deg })"
          @change-object="(uid, patch) => objects.update(uid, patch)"
          @build="build"
          @move-wall="moveWall"
          @gesture="onGesture"
        />

        <template #right>
          <Tabs v-model="tab" class="flex min-h-0 flex-1 flex-col gap-0">
            <div class="border-b p-2">
              <TabsList class="grid h-auto! w-full grid-cols-3">
                <TabsTrigger
                  v-for="t in tabs"
                  :key="t.value"
                  :value="t.value"
                  class="relative h-auto flex-col gap-0.5 py-1.5 text-[11px]"
                  :data-testid="`tab-${t.value}`"
                >
                  <component :is="t.icon" class="size-4" />
                  {{ t.label }}
                  <span
                    v-if="t.value === 'analysis' && (analysis.errors || analysis.warnings)"
                    class="absolute top-1 right-2 size-1.5 rounded-full"
                    :class="analysis.errors ? 'bg-destructive' : 'bg-amber-500'"
                  />
                </TabsTrigger>
              </TabsList>
            </div>
            <ScrollArea class="min-h-0 flex-1">
              <TabsContent value="selection" class="mt-0">
                <PlacementInspector
                  v-if="selectedItem"
                  :item="selectedItem"
                  :room="plan.roomOf(selectedItem)"
                  :issues="issuesOfSelected"
                  @update="patch => doc.updatePlacement(selectedItem!.uid, patch)"
                  @rotate="delta => rotate(selectedItem!.uid, delta)"
                  @against-wall="againstWall(selectedItem!.uid)"
                  @duplicate="duplicatePlacement(selectedItem!.uid)"
                  @remove="removePlacement(selectedItem!.uid)"
                />
                <OpeningInspector
                  v-else-if="selectedOpening && selectedRoom"
                  :opening="selectedOpening"
                  :room="selectedRoom"
                  :issues="issuesOfSelected"
                  @update="patch => doc.updateOpening(selectedRoom!.uid, selectedOpening!.uid, patch)"
                  @back="select({ kind: 'room', uid: selectedRoom!.uid })"
                  @remove="removeOpening(selectedRoom!.uid, selectedOpening!.uid)"
                />
                <LightInspector
                  v-else-if="selectedLight"
                  :key="selectedLight.uid"
                  :light="selectedLight"
                  :room="roomOfLight"
                  @update="patch => doc.updateLight(selectedLight!.uid, patch)"
                  @kind="kind => changeLightKind(selectedLight!.uid, kind)"
                  @duplicate="duplicateLight(selectedLight!.uid)"
                  @remove="doc.removeLight(selectedLight!.uid)"
                />
                <SceneObjectInspector
                  v-else-if="selectedObject"
                  :key="selectedObject.uid"
                  :object="selectedObject"
                  @update="patch => objects.update(selectedObject!.uid, patch)"
                  @resize="(key, size) => objects.resize(selectedObject!.uid, key, size)"
                  @rest="restObject"
                  @duplicate="duplicateObject(selectedObject!.uid)"
                  @remove="removeObject(selectedObject!.uid)"
                />
                <WallInspector
                  v-else-if="selectedWall"
                  :wall="selectedWall"
                  @update="patch => doc.updateWall(selectedWall!.uid, patch)"
                  @remove="doc.removeWall(selectedWall!.uid)"
                />
                <RoomInspector
                  v-else-if="selectedRoom"
                  :room="selectedRoom"
                  :furniture="plan.placed.filter(item => item.placement.room_uid === selectedRoom!.uid)"
                  :lights="lighting.lightsIn(selectedRoom, draft.lights)"
                  :issues="issuesOfSelected"
                  @light="kind => lightRoom(selectedRoom!, kind)"
                  @place-light="tool = 'light'"
                  @select-light="uid => select({ kind: 'light', uid })"
                  @update="patch => doc.updateRoom(selectedRoom!.uid, patch)"
                  @add-opening="kind => addOpening(selectedRoom!.uid, kind)"
                  @select-opening="uid => selectOpening(uid, selectedRoom!.uid)"
                  @select-placement="selectPlacement"
                  @remove="removeRoom(selectedRoom!.uid)"
                />
                <div v-else class="text-muted-foreground space-y-2 p-4 text-sm">
                  <p>Clique num móvel, cômodo, porta, janela, luminária ou modelo 3D da planta.</p>
                  <p class="text-xs">
                    Móveis arrastados ficam dentro do cômodo e grudam na parede (ímã ligado). Gire pelo anel
                    (<kbd>E</kbd>) ou de 90° em 90° (<kbd>R</kbd>). Para construir, use a barra embaixo da planta: desenhe cômodos e paredes e clique na parede onde fica cada porta ou janela.
                  </p>
                </div>
              </TabsContent>
              <TabsContent value="analysis" class="mt-0 p-4">
                <HouseAnalysisPanel :analysis="analysis" :plan="plan" @select-placement="selectPlacement" @select-opening="selectOpening" />
              </TabsContent>
              <TabsContent value="summary" class="mt-0 grid gap-4 p-4">
                <dl class="grid grid-cols-3 gap-2 text-center">
                  <div v-for="stat in [
                    { label: 'cômodos', value: formatNumber(draft.rooms.length) },
                    { label: 'm²', value: formatNumber(stats.area, 1) },
                    { label: 'móveis', value: formatNumber(draft.placements.length) },
                    { label: 'portas e vãos', value: formatNumber(stats.doors) },
                    { label: 'janelas', value: formatNumber(stats.windows) },
                    { label: 'restrições', value: formatNumber(analysis.errors + analysis.warnings) },
                  ]" :key="stat.label" class="bg-muted/60 rounded-lg p-2"
                  >
                    <dd class="text-lg font-semibold tabular-nums">
                      {{ stat.value }}
                    </dd>
                    <dt class="text-muted-foreground text-xs">
                      {{ stat.label }}
                    </dt>
                  </div>
                </dl>
                <div class="grid gap-1.5">
                  <label for="house-description" class="text-muted-foreground text-xs">Descrição</label>
                  <Textarea
                    id="house-description"
                    :model-value="draft.description ?? ''"
                    rows="2"
                    placeholder="Apartamento, endereço, observações…"
                    @update:model-value="value => draft.description = String(value) || null"
                  />
                </div>
                <Button variant="outline" size="sm" class="w-full" :disabled="!placedFurniture.length" data-testid="summary-production" @click="openProduction(false)">
                  <ClipboardList /> BOM e plano de corte
                </Button>
                <EstimatePanel :estimate="estimate" :currency="currency" :actions="false" />
                <p class="text-muted-foreground text-xs">
                  {{ formatCurrency(estimate.total, currency) }} considerando todos os móveis cortados juntos, aproveitando as sobras das chapas e barras.
                </p>
              </TabsContent>
            </ScrollArea>
          </Tabs>
        </template>
      </EditorLayout>

      <RenderDialog v-model:open="renderOpen" :name="draft.name" :build="({ fullWalls }) => houseContent(plan, furnitureStore.byId, materials.byId, draft.lights, draft.objects, fullWalls)" />

      <ModelDialog v-model:open="modelsOpen" :hint="`Entra ${targetRoom ? `em ${targetRoom.name}` : 'na planta'}, no chão. É só decoração: não entra no custo nem nas restrições.`" @insert="insertModel" />
      <SceneObjectMenu ref="objectMenu" :title="selectedObject?.name ?? 'Modelo 3D'" @duplicate="selectedObject && duplicateObject(selectedObject.uid)" @turn="turnObject" @rest="restObject" @remove="selectedObject && removeObject(selectedObject.uid)" />

      <HouseProduction
        v-if="productionOpen"
        v-model:open="productionOpen"
        :name="draft.name"
        :plan="plan"
        :furniture="furnitureStore.byId"
        :materials="materials.items"
        :settings="settingsStore.settings"
        :initial="productionOf"
      />
      <HouseContextMenu
        ref="menu"
        :title="selectionLabel ?? (draft.name || 'Planta')"
        :kind="selection?.kind ?? null"
        :can-paste="placementClipboard.filled.value"
        :has-furniture="selection?.kind === 'room' ? furnitureOfRoom(selection.uid).length > 0 : placedFurniture.length > 0"
        @copy="selectedItem && copyPlacement(selectedItem.uid)"
        @paste="paste"
        @duplicate="selectedItem ? duplicatePlacement(selectedItem.uid) : selectedLight && duplicateLight(selectedLight.uid)"
        @toggle-light="selectedLight && doc.updateLight(selectedLight.uid, { on: !selectedLight.on })"
        @light="selectedRoom && lightRoom(selectedRoom, 'ceiling')"
        @rotate="selectedItem && rotate(selectedItem.uid, 90)"
        @against-wall="selectedItem && againstWall(selectedItem.uid)"
        @remove="selection?.kind === 'room' ? removeRoom(selection.uid) : removeSelected()"
        @add-opening="kind => selectedRoom && addOpening(selectedRoom.uid, kind)"
        @build="next => tool = next"
        @production="openProduction(true)"
        @render="renderOpen = true"
        @frame="viewport?.frame()"
      />

      <footer class="text-muted-foreground -mt-1 flex h-7 shrink-0 items-center gap-4 overflow-hidden whitespace-nowrap px-3 text-[11px] tabular-nums">
        <span>{{ draft.rooms.length }} cômodos · {{ formatNumber(stats.area, 1) }} m²</span>
        <span>{{ draft.placements.length }} móveis</span>
        <span>{{ stats.doors }} portas e vãos · {{ stats.windows }} janelas</span>
        <span>{{ draft.lights.length }} luminárias</span>
        <span v-if="selectionLabel" class="text-foreground truncate">Selecionado: {{ selectionLabel }}</span>
        <span class="ml-auto hidden 2xl:inline">
          1/2 3D ou planta · C cômodo · P parede · O porta · J janela · L vão · I luz · N noite · X demolir · E girar · R 90° · M ímã · W paredes · Del remover · Ctrl+C/V copiar e colar · [ ] painéis · Ctrl+Z desfazer · Ctrl+S salvar
        </span>
      </footer>
    </div>
  </TooltipProvider>
</template>
