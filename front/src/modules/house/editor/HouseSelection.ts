import type { ComputedRef, Ref } from 'vue'
import type { HouseReport } from './HouseReport'
import type { HouseView } from './HouseView'
import type { FloorPlan, HouseDocument, HouseIssue, PlacedFurniture } from '@/domain/house'
import type { SceneObjects } from '@/domain/scene'
import type { FreeWall, HouseLight, Opening, Room, SceneObject } from '@/types'
import { computed, ref, watch } from 'vue'
import { lightKindLabels, openingKindLabels } from '@/lib/format'

/** What can be picked on the plan. */
export type HouseTarget
  = | { kind: 'placement' | 'room' | 'wall' | 'light' | 'object', uid: string }
    | { kind: 'opening', uid: string, roomUid: string }

/** The thing itself, as it is in the draft. */
export type Selected
  = | { kind: 'placement', item: PlacedFurniture }
    | { kind: 'room', room: Room }
    | { kind: 'opening', opening: Opening, room: Room }
    | { kind: 'wall', wall: FreeWall }
    | { kind: 'light', light: HouseLight }
    | { kind: 'object', object: SceneObject }

/** The one thing picked in the house editor, on the plan or in the side panels. */
export class HouseSelection {
  readonly target = ref<HouseTarget | null>(null)
  readonly selected: ComputedRef<Selected | null>
  readonly item: ComputedRef<PlacedFurniture | undefined>
  /** The selected room, or the one the selected opening is in. */
  readonly room: ComputedRef<Room | undefined>
  readonly light: ComputedRef<HouseLight | undefined>
  readonly object: ComputedRef<SceneObject | undefined>
  /** Room new things go into: the selected one, the one of the selected furniture, or the first. */
  readonly targetRoom: ComputedRef<Room | undefined>
  readonly label: ComputedRef<string | null>
  readonly issues: ComputedRef<HouseIssue[]>

  private readonly doc: Ref<HouseDocument>
  private readonly plan: Ref<FloorPlan>
  private readonly objects: Ref<SceneObjects>
  private readonly view: HouseView

  constructor(doc: Ref<HouseDocument>, plan: Ref<FloorPlan>, objects: Ref<SceneObjects>, report: HouseReport, view: HouseView) {
    this.doc = doc
    this.plan = plan
    this.objects = objects
    this.view = view
    this.selected = computed(() => this.target.value && this.find(this.target.value))
    this.item = computed(() => this.selected.value?.kind === 'placement' ? this.selected.value.item : undefined)
    this.room = computed(() => this.selected.value && 'room' in this.selected.value ? this.selected.value.room : undefined)
    this.light = computed(() => this.selected.value?.kind === 'light' ? this.selected.value.light : undefined)
    this.object = computed(() => this.selected.value?.kind === 'object' ? this.selected.value.object : undefined)
    this.targetRoom = computed(() => this.room.value ?? plan.value.room(this.item.value?.placement.room_uid) ?? plan.value.rooms[0])
    this.label = computed(() => labelOf(this.selected.value))
    this.issues = computed(() => report.analysis.value.issues.filter(issue => this.concerns(issue)))

    // Undo or a removal can take away what was selected...
    watch([this.target, this.selected], ([, selected]) => {
      if (!selected)
        this.target.value = null
    })
  }

  select(target: HouseTarget | null): void {
    this.target.value = target
    if (target)
      this.view.inspectorTab.value = 'selection'
  }

  /** From an opening back to its room, from anything else to nothing. */
  leave(): void {
    const target = this.target.value
    this.target.value = target?.kind === 'opening' ? { kind: 'room', uid: target.roomUid } : null
  }

  private find(target: HouseTarget): Selected | null {
    const { kind, uid } = target
    if (kind === 'placement') {
      const item = this.plan.value.find(uid)
      return item ? { kind, item } : null
    }
    if (kind === 'room') {
      const room = this.doc.value.room(uid)
      return room ? { kind, room } : null
    }
    if (kind === 'opening') {
      const room = this.doc.value.room(target.roomUid)
      const opening = room?.openings.find(o => o.uid === uid)
      return room && opening ? { kind, opening, room } : null
    }
    if (kind === 'wall') {
      const wall = this.doc.value.looseWall(uid)
      return wall ? { kind, wall } : null
    }
    if (kind === 'light') {
      const light = this.doc.value.light(uid)
      return light ? { kind, light } : null
    }

    const object = this.objects.value.find(uid)
    return object ? { kind, object } : null
  }

  private concerns(issue: HouseIssue): boolean {
    const target = this.target.value
    switch (target?.kind) {
      case 'placement': return issue.placement_uids.includes(target.uid)
      case 'opening': return issue.opening_uid === target.uid && issue.level !== 'info'
      case 'room': return issue.room_uid === target.uid
      default: return false
    }
  }
}

function labelOf(selected: Selected | null): string | null {
  switch (selected?.kind) {
    case 'placement': return selected.item.name
    case 'room': return selected.room.name
    case 'opening': return `${openingKindLabels[selected.opening.kind]} · ${selected.room.name}`
    case 'wall': return 'Parede solta'
    case 'light': return lightKindLabels[selected.light.kind]
    case 'object': return selected.object.name
    default: return null
  }
}
