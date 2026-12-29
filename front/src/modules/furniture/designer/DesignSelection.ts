import type { ComputedRef, Ref, WritableComputedRef } from 'vue'
import type { DesignAnalysis } from './DesignAnalysis'
import type { DesignerView } from './DesignerView'
import type { FurnitureDocument } from '@/domain/furniture'
import type { SceneObjects } from '@/domain/scene'
import type { FastenerMarker, Joint } from '@/engine'
import type { FurniturePart, SceneObject } from '@/types'
import { computed, ref, watch } from 'vue'
import { sizeOf } from '@/domain/furniture'
import { PartSelection } from './PartSelection'

/**
 * What is picked in the designer: some parts, or one imported model; and, with
 * a part, one of its joints or of the fasteners put by hand. Picking in the
 * list, in 3D or in the inspector all goes through here.
 */
export class DesignSelection {
  readonly parts: PartSelection
  /** The part in the inspector; none when several are selected. */
  readonly part: WritableComputedRef<FurniturePart | undefined>
  readonly objectUid = ref<string | null>(null)
  readonly object: ComputedRef<SceneObject | undefined>
  readonly jointId = ref<string | null>(null)
  readonly joint: ComputedRef<Joint | undefined>
  /** A fastener put by hand. */
  readonly fixingUid = ref<string | null>(null)
  /** The joint or the fastener, to stand out in 3D. */
  readonly highlighted: ComputedRef<FastenerMarker[]>

  private readonly doc: Ref<FurnitureDocument>
  private readonly analysis: DesignAnalysis
  private readonly view: DesignerView

  constructor(doc: Ref<FurnitureDocument>, objects: Ref<SceneObjects>, analysis: DesignAnalysis, view: DesignerView) {
    this.doc = doc
    this.analysis = analysis
    this.view = view
    this.parts = new PartSelection(() => doc.value.parts)
    this.part = computed({
      get: () => doc.value.part(this.parts.single.value),
      set: part => part && doc.value.replacePart(part),
    })
    this.object = computed(() => objects.value.find(this.objectUid.value))
    this.joint = computed(() => analysis.report.value.joints.find(j => j.id === this.jointId.value))
    this.highlighted = computed(() => {
      const fixing = analysis.report.value.fixings.find(f => f.uid === this.fixingUid.value)
      return fixing ? [fixing.marker] : this.joint.value?.markers ?? []
    })

    this.keepConsistent()
  }

  get uids(): string[] {
    return this.parts.uids.value
  }

  select(uid: string | null): void {
    this.objectUid.value = null
    this.parts.set(uid ? [uid] : [])
    if (uid)
      this.view.showSelection()
    else
      this.jointId.value = null
  }

  /** A click on a part, in the list or in 3D: it alone, or added to the selection. */
  pick(uid: string | null, add: boolean): void {
    if (uid && add)
      this.parts.toggle(uid)
    else
      this.select(uid)
  }

  /** Several parts, such as the ones just added. */
  selectAll(uids: string[] = this.doc.value.parts.map(p => p.uid)): void {
    if (!uids.length)
      return
    this.parts.set(uids)
    this.view.showSelection()
  }

  /** Every part cut the same as the selected one: same material and sizes, whichever way it's turned. */
  selectAlike(): void {
    const like = this.part.value
    if (!like)
      return

    const key = (part: FurniturePart) => [part.material_id, ...sizeOf(part).sort((a, b) => a - b)].join()
    this.parts.set(this.doc.value.parts.filter(p => key(p) === key(like)).map(p => p.uid))
  }

  selectObject(uid: string | null): void {
    this.select(null)
    this.objectUid.value = uid
    if (uid)
      this.view.inspectorTab.value = 'part'
  }

  toggleJoint(id: string): void {
    this.jointId.value = this.jointId.value === id ? null : id
    const joint = this.joint.value
    const single = this.parts.single.value
    if (joint && joint.a !== single && joint.b !== single)
      this.parts.set([joint.a])
  }

  selectFixing(uid: string | null): void {
    const host = uid ? this.doc.value.parts.find(p => p.fasteners.some(f => f.uid === uid)) : undefined
    this.fixingUid.value = host ? uid : null
    if (!host)
      return

    this.jointId.value = null
    this.parts.set([host.uid])
    this.view.inspectorTab.value = 'part'
  }

  /** The part in the inspector, wherever it was mentioned. */
  inspect(uid: string): void {
    this.select(uid)
    this.view.inspect('part')
  }

  /** Drops what an undo or an edit took away. */
  private keepConsistent(): void {
    watch(this.parts.uids, (uids) => {
      if (uids.length)
        this.objectUid.value = null
    })
    watch(this.object, (object) => {
      if (!object)
        this.objectUid.value = null
    })
    watch(() => this.doc.value.parts.length, () => {
      const present = this.uids.filter(uid => this.doc.value.part(uid))
      if (present.length < this.uids.length)
        this.parts.set(present)
    })
    watch([this.parts.single, () => this.analysis.report.value.fixings], ([uid, fixings]) => {
      if (this.fixingUid.value && fixings.find(f => f.uid === this.fixingUid.value)?.part_uid !== uid)
        this.fixingUid.value = null
    })
    // A joint stays highlighted only while it involves the selected part...
    watch(this.parts.single, (uid) => {
      const joint = this.joint.value
      if (joint && uid && joint.a !== uid && joint.b !== uid)
        this.jointId.value = null
    })
  }
}
