import type { ComputedRef, InjectionKey, Ref } from 'vue'
import type { MenuHandle } from '@/composables/EditorView'
import type { ObjectSpot } from '@/composables/ObjectActions'
import type { HouseInput, SceneModel } from '@/types'
import type { HouseTarget } from './HouseSelection'
import { computed, inject, nextTick, provide, shallowRef } from 'vue'
import { toast } from 'vue-sonner'
import { DocumentEditor } from '@/composables/DocumentEditor'
import { ObjectActions } from '@/composables/ObjectActions'
import { FloorPlan, HouseDocument, toHouseInput } from '@/domain/house'
import { SceneObjects } from '@/domain/scene'
import { useFurnitureStore, useHousesStore } from '@/stores'
import { BuildActions } from './BuildActions'
import { HouseReport } from './HouseReport'
import { HouseSelection } from './HouseSelection'
import { HouseView } from './HouseView'
import { LightActions } from './LightActions'
import { PlacementActions } from './PlacementActions'

/**
 * One session of the full-screen house editor: the draft being edited and
 * everything the panels around it work with. `HouseEditor` creates it in its
 * setup and the panels get it from `useHouseSession()`.
 */
export class HouseSession {
  readonly editor: DocumentEditor<HouseInput>
  readonly draft: Ref<HouseInput>
  readonly doc: ComputedRef<HouseDocument>
  readonly plan: ComputedRef<FloorPlan>
  readonly view = new HouseView()
  readonly report: HouseReport
  readonly selection: HouseSelection
  readonly placements: PlacementActions
  readonly building: BuildActions
  readonly lights: LightActions
  /** Imported 3D models, only for looks. */
  readonly models: ObjectActions
  readonly planMenu = shallowRef<MenuHandle | null>(null)
  readonly objectMenu = shallowRef<MenuHandle | null>(null)
  /** Placements the BOM opens with; null for all. */
  readonly productionOf = shallowRef<string[] | null>(null)

  constructor(source: HouseInput, houseId: number) {
    const houses = useHousesStore()
    const catalog = useFurnitureStore()

    this.editor = new DocumentEditor(source, {
      isNew: false,
      unnamed: 'Dê um nome à planta antes de salvar.',
      persist: draft => houses.update(houseId, toHouseInput(draft)),
    })
    this.draft = this.editor.draft
    this.doc = computed(() => new HouseDocument(this.draft.value))
    this.plan = computed(() => new FloorPlan(this.draft.value, catalog.byId))
    const objects = computed(() => new SceneObjects(this.draft.value.objects))
    this.report = new HouseReport(this.draft, this.plan)
    this.selection = new HouseSelection(this.doc, this.plan, objects, this.report, this.view)
    this.placements = new PlacementActions(this)
    this.building = new BuildActions(this)
    this.lights = new LightActions(this)
    this.models = new ObjectActions({
      objects,
      selected: this.selection.object,
      select: uid => this.selection.select(uid ? { kind: 'object', uid } : null),
      spot: () => this.modelSpot(),
      surfaceFor: (uid, on) => this.view.viewport.value?.surfaceFor(uid, on) ?? 0,
    })
  }

  async save(): Promise<void> {
    if (await this.editor.save())
      toast.success('Planta salva.')
  }

  discard(): void {
    this.editor.discard()
    this.selection.select(null)
  }

  /** A whole drag on the plan is one undo step. */
  gesture(active: boolean): void {
    if (!active)
      this.doc.value.syncRooms(this.plan.value)
    this.editor.gesture(active)
  }

  insertModel(model: SceneModel): void {
    this.view.tool.value = 'select'
    this.models.insert(model)
  }

  duplicateSelected(): void {
    this.actionsOfSelected()?.duplicate()
  }

  /** Rooms are only removed on purpose, from their own panel or menu. */
  removeSelected(): void {
    const selected = this.selection.selected.value
    switch (selected?.kind) {
      case 'wall': return this.doc.value.removeWall(selected.wall.uid)
      case 'light': return this.doc.value.removeLight(selected.light.uid)
      case 'placement': return this.placements.remove()
      case 'object': return this.models.remove()
      case 'opening':
        this.doc.value.removeOpening(selected.room.uid, selected.opening.uid)
        this.selection.leave()
    }
  }

  openMenu(target: HouseTarget | null, x: number, y: number): void {
    this.selection.select(target)
    const menu = target?.kind === 'object' ? this.objectMenu : this.planMenu
    void nextTick(() => menu.value?.show(x, y))
  }

  /** The BOM of what is selected (a furniture, or all of a room), or of the whole house. */
  openProduction(ofSelection = false): void {
    const { item, room } = this.selection
    this.productionOf.value = !ofSelection ? null : item.value ? [item.value.uid] : room.value ? this.furnitureIn(room.value.uid).map(placed => placed.uid) : null
    this.view.open('production')
  }

  furnitureIn(roomUid: string) {
    return this.plan.value.placed.filter(item => item.placement.room_uid === roomUid)
  }

  private actionsOfSelected(): { duplicate: () => void } | undefined {
    const kind = this.selection.selected.value?.kind
    return kind === 'placement' ? this.placements : kind === 'light' ? this.lights : kind === 'object' ? this.models : undefined
  }

  /** On the floor, in the middle of the target room. */
  private modelSpot(): ObjectSpot {
    const { x_mm, z_mm, width_mm, depth_mm } = this.selection.targetRoom.value ?? { x_mm: 0, z_mm: 0, width_mm: 0, depth_mm: 0 }

    return { at: { x_mm: Math.round(x_mm + width_mm / 2), y_mm: 0, z_mm: Math.round(z_mm + depth_mm / 2) }, near: 100, step: 400, flat: true }
  }
}

const KEY: InjectionKey<HouseSession> = Symbol('house session')

export function provideHouseSession(session: HouseSession): HouseSession {
  provide(KEY, session)

  return session
}

/** The session the panel is part of. */
export function useHouseSession(): HouseSession {
  const session = inject(KEY)
  if (!session)
    throw new Error('useHouseSession() only works inside the house editor.')

  return session
}
