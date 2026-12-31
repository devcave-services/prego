import type { Ref } from 'vue'
import type { DesignSelection } from './DesignSelection'
import type { FurnitureDocument, PartAxis } from '@/domain/furniture'
import type { FaceShift } from '@/engine'
import type { HardwareUpdate } from '@/engine/hardware'
import type { FurniturePart, PartFastener } from '@/types'
import { toast } from 'vue-sonner'
import { applyHardware } from '@/engine/hardware'
import { formatDims, formatNumber } from '@/lib/format'
import { boundingBox } from '@/lib/parts'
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
      toast.info(count === 1 ? 'Peça copiada.' : `${count} peças copiadas.`, { description: 'Ctrl+V cola aqui ou em outro móvel; Ctrl+Shift+V, no mesmo lugar.' })
  }

  cut(): void {
    if (partClipboard.copy(this.doc.value, this.selection.uids))
      this.remove()
  }

  paste(): void {
    this.selectNew(partClipboard.paste(this.doc.value))
  }

  /** On top of the original, which hides that anything was pasted. */
  pasteInPlace(): void {
    const { length } = this.selectNew(partClipboard.paste(this.doc.value, { inPlace: true }))
    if (length)
      toast.info(length === 1 ? 'Peça colada no mesmo lugar.' : `${length} peças coladas no mesmo lugar.`, { description: 'A cópia está selecionada, por cima da original.' })
  }

  remove(): void {
    this.doc.value.removeParts(this.selection.uids)
    this.selection.select(null)
  }

  turn(axis: PartAxis, degrees = 90): void {
    this.doc.value.turnParts(this.selection.uids, axis, degrees)
  }

  /** The ends of the part taken to its neighbours, cut to lie flat against them. */
  trimEnds(uid: string): void {
    const trim = this.doc.value.trimEnds(uid)
    if (!trim)
      return

    if (trim.against.length) {
      toast.success(`${trim.against.length === 1 ? 'Ponta ajustada' : 'Pontas ajustadas'} a ${trim.against.join(' e ')}.`, {
        description: trim.against.length === 1 ? 'A outra ponta ficou como estava. Ctrl+Z desfaz.' : 'Cortadas no ângulo certo para assentar. Ctrl+Z desfaz.',
      })
    }
    else if (trim.twisted) {
      toast.error('Um corte só não assenta estas pontas.', { description: 'A peça chega na vizinha inclinada em dois sentidos: deixe um dos ângulos reto.' })
    }
    else {
      toast.error('As pontas não apontam para nenhuma peça.', { description: 'Aponte a peça para o que ela deve encostar, a menos de 40 cm, e tente de novo.' })
    }
  }

  move(offset: readonly [number, number, number]): void {
    this.doc.value.moveParts(this.selection.uids, offset)
  }

  resize(axis: PartAxis, size: number): void {
    this.doc.value.resizeParts(this.selection.uids, axis, size, this.materials.byId)
  }

  setRole(role: FurniturePart['role']): void {
    this.doc.value.setOnAll(this.selection.uids, { role })
  }

  /** The part made of another material; the rest of the furniture made of the old one can go along. */
  setMaterial(uid: string, id: number): void {
    const part = this.doc.value.part(uid)
    if (!part || part.material_id === id)
      return

    const alike = this.doc.value.parts.filter(p => p.uid !== uid && p.material_id === part.material_id).map(p => p.uid)
    this.refit([uid], id, alike)
  }

  /** Every one of these parts made of one material goes to another: the sheet of a whole furniture, say. */
  swapMaterial(parts: FurniturePart[], from: number, to: number): void {
    if (from !== to)
      this.refit(parts.filter(p => p.material_id === from).map(p => p.uid), to)
  }

  /** The thickness or section its material has, for a part whose size is off. */
  fitToMaterial(uid: string): void {
    const part = this.doc.value.part(uid)
    if (part)
      this.refit([uid], part.material_id)
  }

  /** Gives the parts a material and says what followed; `alike` are others that may want the same. */
  private refit(uids: string[], id: number, alike: string[] = []): void {
    const material = this.materials.find(id)
    if (!material || !uids.length)
      return

    const { followed } = this.doc.value.setMaterial(uids, material, this.materials.byId)
    if (!followed.length && !alike.length && uids.length === 1)
      return

    const { width_mm, height_mm, depth_mm } = boundingBox(this.doc.value.parts)
    const neighbours = followed.length === 1 ? '1 peça vizinha acompanhou. ' : followed.length ? `${followed.length} peças vizinhas acompanharam. ` : ''
    toast.success(uids.length === 1 ? `A peça agora é de ${material.name}.` : `${uids.length} peças agora são de ${material.name}.`, {
      description: `${neighbours}Por fora: ${formatDims(width_mm, height_mm, depth_mm)}. Ctrl+Z desfaz.`,
      ...(alike.length ? { action: { label: alike.length === 1 ? 'Trocar na outra' : `Trocar nas outras ${alike.length}`, onClick: () => this.refit(alike, id) } } : {}),
    })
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

  private selectNew(parts: FurniturePart[]): FurniturePart[] {
    this.selection.selectAll(parts.map(p => p.uid))

    return parts
  }
}
