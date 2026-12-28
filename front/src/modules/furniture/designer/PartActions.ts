import type { Ref } from 'vue'
import type { DesignSelection } from './DesignSelection'
import type { FurnitureDocument, PartAxis } from '@/domain/furniture'
import type { FaceShift } from '@/engine'
import type { HardwareUpdate } from '@/engine/hardware'
import type { FurniturePart, PartFastener } from '@/types'
import { toast } from 'vue-sonner'
import { applyHardware } from '@/engine/hardware'
import { formatNumber } from '@/lib/format'
import { useMaterialsStore } from '@/stores'
import { partClipboard } from './partClipboard'

/** What the user does to the selected parts, telling them what isn't plain to see. */
export class PartActions {
  private readonly doc: Ref<FurnitureDocument>
  private readonly selection: DesignSelection
  private readonly materials = useMaterialsStore()

  constructor(doc: Ref<FurnitureDocument>, selection: DesignSelection) {
    this.doc = doc
    this.selection = selection
  }

  duplicate(): void {
    this.selectNew(this.doc.value.duplicateParts(this.selection.uids))
  }

  copy(): void {
    const count = partClipboard.copy(this.doc.value, this.selection.uids)
    if (count)
      toast.info(count === 1 ? 'Peça copiada.' : `${count} peças copiadas.`, { description: 'Ctrl+V cola aqui ou em outro móvel.' })
  }

  cut(): void {
    if (partClipboard.copy(this.doc.value, this.selection.uids))
      this.remove()
  }

  paste(): void {
    this.selectNew(partClipboard.paste(this.doc.value))
  }

  remove(): void {
    this.doc.value.removeParts(this.selection.uids)
    this.selection.select(null)
  }

  turn(axis: PartAxis): void {
    this.doc.value.turnParts(this.selection.uids, axis)
  }

  move(offset: readonly [number, number, number]): void {
    this.doc.value.moveParts(this.selection.uids, offset)
  }

  resize(axis: PartAxis, size: number, from: FurniturePart[]): void {
    this.doc.value.resizeParts(this.selection.uids, axis, size, this.materials.byId, from)
  }

  setRole(role: FurniturePart['role']): void {
    this.doc.value.setOnAll(this.selection.uids, { role })
  }

  setMaterial(id: number): void {
    this.doc.value.setOnAll(this.selection.uids, { material_id: id })
    this.selection.uids.forEach(uid => this.fitToMaterial(uid))
  }

  fitToMaterial(uid: string): void {
    const part = this.doc.value.part(uid)
    const material = part && this.materials.find(part.material_id)
    if (material)
      this.doc.value.fitToMaterial(uid, material)
  }

  /** Into pieces that fit the stock. */
  split(uid: string): void {
    const part = this.doc.value.part(uid)
    const material = part && this.materials.find(part.material_id)
    if (!part || !material)
      return

    const pieces = this.doc.value.splitPart(uid, material)
    if (pieces.length > 1) {
      this.selection.select(pieces[0]!.uid)
      toast.info(`"${part.name}" foi dividida em ${pieces.length} peças.`)
    }
  }

  /** Cuts the corners the selected parts form, so they close at an angle. */
  joinMitred(): void {
    const corners = this.doc.value.joinMitred(this.selection.uids, this.materials.byId)
    if (corners)
      toast.success(corners === 1 ? 'Canto unido em ângulo.' : `${corners} cantos unidos em ângulo.`, { description: 'As pontas foram até o canto de fora. Ctrl+Z desfaz.' })
    else
      toast.error('Estas peças não formam um canto.', { description: 'Ponha as pontas de duas peças perto uma da outra, em esquadro, e tente de novo.' })
  }

  /** A fastener put or dragged in the 3D view; dragged to another part, it takes the selection along. */
  putFixing(partUid: string, fastener: PartFastener): void {
    this.doc.value.putFastener(partUid, fastener)
    if (fastener.uid === this.selection.fixingUid.value && this.selection.parts.single.value !== partUid)
      this.selection.parts.set([partUid])
  }

  removeFixing(): void {
    if (this.selection.fixingUid.value)
      this.doc.value.removeFastener(this.selection.fixingUid.value)
  }

  /** What the analysis proposes to give doors and drawers their gaps. */
  applyFixes(shifts: FaceShift[]): void {
    this.doc.value.applyShifts(shifts)
    toast.success('Folgas ajustadas.', { description: 'Ctrl+Z desfaz.' })
  }

  applyHardware(updates: HardwareUpdate[]): void {
    const { data } = this.doc.value
    data.accessories = applyHardware(data.accessories, updates)
    toast.success('Ferragens levadas para o orçamento.', {
      description: updates.map(u => `${formatNumber(u.quantity)} × ${u.material.name}`).join(' · '),
    })
  }

  private selectNew(parts: FurniturePart[]): void {
    this.selection.selectAll(parts.map(p => p.uid))
  }
}
