import type { PartAxis } from './geometry'
import type { Matrix } from '@/engine/rotation'
import type { FaceShift } from '@/engine'
import type { FasteningSettings, FurnitureInput, FurniturePart, JointOverride, Material, Mechanism, PartFastener, PartModule } from '@/types'
import { boundingBox, duplicatePart, splitToFitStock } from '@/lib/parts'
import { aboutAxis } from '@/engine/rotation'
import { EndTrim } from './EndTrim'
import { faceCoordinate, groupBox, rotatedTogether, stretchableAxes, withFaceAt } from './geometry'
import { jointKey, toFurnitureInput } from './input'
import { MaterialRefit } from './MaterialRefit'
import { MiterJoin } from './MiterJoin'
import { MaterialSpec } from '@/domain/material'
import { uid as newUid } from '@/lib/format'

/** What can be set on one joint; `null` means "let the designer decide". */
export type OverridePatch = Partial<Omit<JointOverride, 'key'>>

/** Parts (and the mechanisms that move them) as they were when copied. */
export interface PartsClip {
  parts: FurniturePart[]
  mechanisms: Mechanism[]
}

/** What a module brings into a furniture; one just built only has parts, mechanisms and sometimes joints. */
export type ModuleParts = PartsClip & Partial<Pick<FurnitureInput, 'joint_overrides' | 'accessories' | 'decorations'>>

const SIZES = ['width_mm', 'height_mm', 'depth_mm'] as const
const EMPTY_OVERRIDE: Omit<JointOverride, 'key'> = { method: null, count: null, diameter_mm: null, length_mm: null }

/**
 * The editing operations on one furniture draft. It changes the draft in place
 * and keeps it consistent: removing or splitting a part also updates the hinges
 * and slides that move it and drops the joint settings that named it (the API
 * rejects overrides for parts that don't exist).
 *
 * Wraps the (reactive) draft object; build a new one when the draft is
 * replaced, e.g. by undo.
 */
export class FurnitureDocument {
  readonly data: FurnitureInput

  constructor(data: FurnitureInput) {
    this.data = data
  }

  get parts(): FurniturePart[] {
    return this.data.parts
  }

  part(uid: string | null | undefined): FurniturePart | undefined {
    return uid ? this.data.parts.find(p => p.uid === uid) : undefined
  }

  /** The hinge or slide that moves this part, if one is saved. */
  mechanismOf(uid: string): Mechanism | undefined {
    return this.data.mechanisms.find(m => m.part_uids.includes(uid))
  }

  replacePart(part: FurniturePart): void {
    const index = this.indexOf(part.uid)
    if (index >= 0)
      this.data.parts.splice(index, 1, part)
  }

  /** Puts back several parts at once (e.g. what a stretch turned them into). */
  replaceParts(parts: FurniturePart[]): void {
    parts.forEach(part => this.replacePart(part))
  }

  /** Moves several parts by the same offset. The floor stops them all together, so they keep their arrangement. */
  moveParts(uids: Iterable<string>, offset: readonly [number, number, number]): void {
    const parts = this.partsOf(uids)
    if (!parts.length)
      return

    const drop = Math.max(offset[1], -groupBox(parts).min[1])
    for (const part of parts) {
      part.x_mm = round(part.x_mm + offset[0])
      part.y_mm = round(part.y_mm + drop)
      part.z_mm = round(part.z_mm + offset[2])
    }
  }

  /** Gives several parts the same size along one axis, skipping those whose material fixes it (a sheet's thickness). */
  resizeParts(uids: Iterable<string>, axis: PartAxis, size: number, materials: Map<number, Material>, from: FurniturePart[] = []): void {
    for (const current of this.partsOf(uids)) {
      // While a size is typed ("8", "80", "800"), fasteners are placed from where they started...
      const start = from.find(p => p.uid === current.uid)
      const part = start ? { ...current, fasteners: start.fasteners, [SIZES[axis]]: start[SIZES[axis]] } : current
      if (stretchableAxes(part, MaterialSpec.of(materials.get(part.material_id))).includes(axis))
        this.replacePart(withFaceAt(part, axis, 1, faceCoordinate(part, axis, -1) + size))
    }
  }

  /** Sets one field on several parts at once (a common depth, material, role…). */
  setOnAll(uids: Iterable<string>, patch: Partial<Omit<FurniturePart, 'uid'>>): void {
    for (const part of this.partsOf(uids))
      this.replacePart({ ...part, ...patch })
  }

  /**
   * Applies the fixes the analysis proposes. When two of them move the same face
   * the larger move wins, since both only make room.
   */
  applyShifts(shifts: FaceShift[]): void {
    const byFace = new Map<string, FaceShift>()
    for (const shift of shifts) {
      const key = `${shift.uid}|${shift.axis}|${shift.side}`
      const current = byFace.get(key)
      if (!current || Math.abs(shift.by) > Math.abs(current.by))
        byFace.set(key, shift)
    }

    const targets = [...byFace.values()].flatMap((shift) => {
      const part = this.part(shift.uid)
      return part ? [{ ...shift, coordinate: faceCoordinate(part, shift.axis, shift.side) + shift.by }] : []
    })
    // Both faces of a part may move the same way: the leading one goes first, so the part never collapses...
    for (const { uid, axis, side, coordinate } of targets.sort((a, b) => Number(b.by * b.side > 0) - Number(a.by * a.side > 0)))
      this.moveFace(uid, axis, side, coordinate)
  }

  /** Cuts the corners these parts form so they meet at an angle; returns how many corners there were. */
  joinMitred(uids: Iterable<string>, materials: Map<number, Material>): number {
    const { parts, corners } = MiterJoin.joinAll(this.partsOf(uids), materials)
    this.replaceParts(parts)

    return corners
  }

  /** Takes a hand-placed fastener off whichever part has it. */
  removeFastener(uid: string): void {
    for (const part of this.data.parts) {
      if (part.fasteners.some(f => f.uid === uid))
        this.replacePart({ ...part, fasteners: part.fasteners.filter(f => f.uid !== uid) })
    }
  }

  /** Puts a fastener on a part, or moves it there from the part it was on. */
  putFastener(partUid: string, fastener: PartFastener): void {
    this.removeFastener(fastener.uid)
    this.update(partUid, part => ({ ...part, fasteners: [...part.fasteners, fastener] }))
  }

  /** Turns the parts as one block about their common centre (from the rotate gizmo). */
  rotateParts(uids: Iterable<string>, matrix: Matrix): void {
    this.replaceParts(rotatedTogether(this.partsOf(uids), matrix))
  }

  /** The parts turned `degrees` about one axis, as one block. */
  turnParts(uids: Iterable<string>, axis: PartAxis, degrees = 90): void {
    this.rotateParts(uids, aboutAxis(axis, degrees))
  }

  /** The ends of the part taken to what they point at and cut flush with it; null for a part that doesn't exist. */
  trimEnds(uid: string): EndTrim | null {
    const part = this.part(uid)
    if (!part)
      return null

    const trim = EndTrim.of(part, this.data.parts, this.data.mounting)
    this.replacePart(trim.part)

    return trim
  }

  /** Stretches or shrinks the part by moving one face to `coordinate`; the opposite face stays. */
  moveFace(uid: string, axis: PartAxis, side: 1 | -1, coordinate: number): void {
    this.update(uid, part => withFaceAt(part, axis, side, coordinate))
  }

  /**
   * Adds new parts (and the mechanisms that move them), after moving the
   * existing ones to make room: up by `shift.y`, forward by `shift.z`.
   */
  addParts(parts: FurniturePart[], mechanisms: Mechanism[] = [], shift: { y?: number, z?: number } = {}, overrides: JointOverride[] = []): void {
    this.shiftAll(shift)
    this.data.parts.push(...parts)
    this.data.mechanisms.push(...mechanisms)
    this.data.joint_overrides.push(...overrides)
  }

  /**
   * Adds a module's content as new parts, `offset` away from where it was drawn.
   * Its doors and drawers, joint settings, hardware and 3D models come along,
   * and `module` tells its parts from the ones of its neighbours.
   */
  addModule(content: ModuleParts, offset: readonly [number, number, number], module: PartModule | null = null): FurniturePart[] {
    const [x, y, z] = offset
    const copies = new Map(content.parts.map(part => [part.uid, {
      ...part,
      uid: newUid(),
      module,
      x_mm: round(part.x_mm + x),
      y_mm: round(part.y_mm + y),
      z_mm: round(part.z_mm + z),
      fasteners: part.fasteners.map(f => ({ ...f, uid: newUid() })),
    }]))

    this.data.parts.push(...copies.values())
    this.data.mechanisms.push(...recast(content.mechanisms, copies))
    for (const override of content.joint_overrides ?? []) {
      const [a, b] = override.key.split('|').map(uid => copies.get(uid)?.uid)
      if (a && b)
        this.data.joint_overrides.push({ ...override, key: jointKey(a, b) })
    }
    for (const { material_id, quantity } of content.accessories ?? []) {
      const own = this.data.accessories.find(a => a.material_id === material_id)
      if (own)
        own.quantity += quantity
      else
        this.data.accessories.push({ material_id, quantity })
    }
    this.data.decorations.push(...(content.decorations ?? []).map(d => ({ ...d, uid: newUid(), x_mm: d.x_mm + x, y_mm: d.y_mm + y, z_mm: d.z_mm + z })))

    return [...copies.values()]
  }

  /** Moves everything up and forward, to make room below or behind. */
  shiftAll({ y = 0, z = 0 }: { y?: number, z?: number }): void {
    for (const item of [...this.data.parts, ...this.data.decorations]) {
      item.y_mm = round(item.y_mm + y)
      item.z_mm = round(item.z_mm + z)
    }
  }

  /**
   * A module made of these parts (all of them by default), moved to the origin.
   * Joints and mechanisms that need a part left out stay behind; the hardware
   * and the 3D models belong to the whole furniture.
   */
  toModule(uids?: Iterable<string>): FurnitureInput {
    const whole = new FurnitureDocument(this.toInput())
    const wanted = uids ? new Set(uids) : null
    const input = whole.data
    if (wanted) {
      whole.removeParts(input.parts.filter(p => !wanted.has(p.uid)).map(p => p.uid))
      input.accessories = []
      input.decorations = []
    }

    const [x, y, z] = groupBox(input.parts).min
    const placed = <T extends { x_mm: number, y_mm: number, z_mm: number }>(item: T): T => ({ ...item, x_mm: round(item.x_mm - x), y_mm: round(item.y_mm - y), z_mm: round(item.z_mm - z) })
    input.parts = input.parts.map(part => ({ ...placed(part), module: null }))
    input.decorations = input.decorations.map(placed)

    return whole.toInput()
  }

  /** Clones the parts, a little to the right of the originals. */
  duplicateParts(uids: Iterable<string>): FurniturePart[] {
    return this.pasteParts(this.copyParts(uids))
  }

  /**
   * A snapshot of the parts to paste later, here or in another furniture. A hinge or
   * slide whose parts are all copied goes along, so a copied drawer still opens.
   */
  copyParts(uids: Iterable<string>): PartsClip {
    const parts = this.partsOf(uids)
    const copied = new Set(parts.map(p => p.uid))
    const mechanisms = this.data.mechanisms.filter(m => m.part_uids.every(member => copied.has(member)))

    return JSON.parse(JSON.stringify({ parts, mechanisms })) as PartsClip
  }

  /** Adds copies of a snapshot, `offset` mm to the right of where its parts were. */
  pasteParts(clip: PartsClip, offset?: number): FurniturePart[] {
    const copies = new Map(clip.parts.map(part => [part.uid, duplicatePart(part, offset)]))

    this.data.parts.push(...copies.values())
    this.data.mechanisms.push(...recast(clip.mechanisms, copies))

    return [...copies.values()]
  }

  removeParts(uids: Iterable<string>): void {
    for (const uid of [...uids])
      this.removePart(uid)
  }

  removePart(uid: string): void {
    this.data.parts = this.data.parts.filter(p => p.uid !== uid)
    this.data.mechanisms = this.data.mechanisms
      .map(m => ({ ...m, part_uids: m.part_uids.filter(u => u !== uid), anchor_uid: m.anchor_uid === uid ? null : m.anchor_uid }))
      .filter(m => m.part_uids.length)
    this.forgetJoints(uid)
  }

  /** Splits an oversize part into pieces that fit the stock; the pieces keep moving with its hinge or slide. */
  splitPart(uid: string, material: Material): FurniturePart[] {
    const index = this.indexOf(uid)
    const part = this.data.parts[index]
    if (!part)
      return []

    const pieces = splitToFitStock(part, material)
    if (pieces.length <= 1)
      return pieces

    this.data.parts.splice(index, 1, ...pieces)
    for (const mechanism of this.data.mechanisms) {
      if (mechanism.part_uids.includes(uid))
        mechanism.part_uids = mechanism.part_uids.flatMap(u => (u === uid ? pieces.map(p => p.uid) : [u]))
      if (mechanism.anchor_uid === uid)
        mechanism.anchor_uid = pieces[0]!.uid
    }
    this.forgetJoints(uid)

    return pieces
  }

  /**
   * Makes the parts of this material, with its thickness (sheets) or section
   * (tubes, profiles), and everything around them follow. The same material
   * again fits parts whose size is off.
   */
  setMaterial(uids: Iterable<string>, material: Material, materials: Map<number, Material>): MaterialRefit {
    const refit = new MaterialRefit(this.data, uids, material, materials)
    this.data.parts = refit.parts

    return refit
  }

  setFastening(patch: Partial<FasteningSettings>): void {
    this.data.fastening = { ...this.data.fastening, ...patch }
  }

  override(key: string | undefined): JointOverride | undefined {
    return key ? this.data.joint_overrides.find(o => o.key === key) : undefined
  }

  /** Changes what the user forces on one joint; an override with nothing left set is removed. */
  setOverride(key: string, patch: OverridePatch): void {
    const current = this.override(key) ?? { key, ...EMPTY_OVERRIDE }
    const next: JointOverride = { ...current, ...patch, key }
    const others = this.data.joint_overrides.filter(o => o.key !== key)
    const empty = next.method === null && next.count === null && next.diameter_mm === null && next.length_mm === null

    this.data.joint_overrides = empty ? others : [...others, next]
  }

  clearOverride(key: string): void {
    this.data.joint_overrides = this.data.joint_overrides.filter(o => o.key !== key)
  }

  clearOverrides(): void {
    this.data.joint_overrides = []
  }

  /**
   * What goes to the API: only its fields, with the overall size taken from the
   * parts. The API wants at least 1 mm per side, so a furniture with no parts
   * yet (a blank one, or one the assistant is about to build) still saves.
   */
  toInput(): FurnitureInput {
    const { width_mm, height_mm, depth_mm } = boundingBox(this.data.parts)

    return {
      ...toFurnitureInput(this.data),
      width_mm: Math.max(1, width_mm),
      height_mm: Math.max(1, height_mm),
      depth_mm: Math.max(1, depth_mm),
    }
  }

  private update(uid: string, change: (part: FurniturePart) => FurniturePart): void {
    const part = this.part(uid)
    if (part)
      this.replacePart(change(part))
  }

  private partsOf(uids: Iterable<string>): FurniturePart[] {
    const wanted = new Set(uids)
    return this.data.parts.filter(p => wanted.has(p.uid))
  }

  private indexOf(uid: string): number {
    return this.data.parts.findIndex(p => p.uid === uid)
  }

  private forgetJoints(uid: string): void {
    this.data.joint_overrides = this.data.joint_overrides.filter(o => !o.key.split('|').includes(uid))
  }
}

/** The mechanisms of some parts, moving their copies instead. */
function recast(mechanisms: Mechanism[], copies: Map<string, FurniturePart>): Mechanism[] {
  return mechanisms.map(m => ({
    ...m,
    uid: newUid(),
    part_uids: m.part_uids.map(member => copies.get(member)!.uid),
    // A copied door hung on a side that wasn't copied finds the side it now stands by...
    anchor_uid: m.anchor_uid ? copies.get(m.anchor_uid)?.uid ?? null : null,
  }))
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}
