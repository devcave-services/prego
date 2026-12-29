import type { HouseSession } from './HouseSession'
import type { AutoLightKind, Point } from '@/domain/house'
import type { HouseLight, LightKind, Room } from '@/types'
import { toast } from 'vue-sonner'
import { LightPlanner } from '@/domain/house'
import { lightKindLabels } from '@/lib/format'

/** What is done with the lamps of the plan: a new one, one being dragged, the selected one, or all of a room. */
export class LightActions {
  private readonly house: HouseSession

  constructor(house: HouseSession) {
    this.house = house
  }

  private get doc() {
    return this.house.doc.value
  }

  private get planner() {
    return new LightPlanner(this.house.plan.value)
  }

  /** What the light tool shows before the click. */
  preview(point: Point, free: boolean) {
    const kind = this.house.view.lightKind.value
    const at = free ? point : this.settled(kind, point)

    return { at, text: `${lightKindLabels[kind]} · ${this.house.plan.value.roomAt(point)?.name ?? 'fora dos cômodos'}` }
  }

  add(point: Point, free: boolean): void {
    const { lightKind, magnet } = this.house.view
    const light = this.doc.addLight(this.planner.create(lightKind.value, point, magnet.value && !free))
    this.house.selection.select({ kind: 'light', uid: light.uid })
  }

  move(uid: string, to: Point & { height: number }): void {
    const light = this.doc.light(uid)
    if (!light)
      return
    const at = this.house.view.magnet.value ? this.planner.settle(light.kind, to, light.rotation_deg) : { x_mm: to.x, z_mm: to.z }
    this.doc.updateLight(uid, { ...at, height_mm: to.height })
  }

  /** Another kind of lamp in the same place, at the height and on the wall that kind goes. */
  changeKind(kind: LightKind): void {
    const light = this.house.selection.light.value
    if (!light)
      return
    const { height_mm, x_mm, z_mm, rotation_deg } = this.planner.create(kind, { x: light.x_mm, z: light.z_mm })
    this.doc.updateLight(light.uid, { kind, height_mm, x_mm, z_mm, rotation_deg })
  }

  duplicate(): void {
    const copy = this.doc.duplicateLight(this.house.selection.light.value?.uid ?? '')
    if (copy)
      this.house.selection.select({ kind: 'light', uid: copy.uid })
  }

  /** Spreads ceiling lights over the selected room. */
  fillRoom(kind: AutoLightKind): void {
    const room = this.house.selection.room.value
    if (!room)
      return
    const lights = this.planner.layout(room, kind)
    this.doc.replaceCeilingLights(this.inRoom(room), lights)
    const noun = kind === 'spot' ? 'spot' : 'plafon'
    toast.success(`${lights.length} ${noun}${lights.length === 1 ? '' : 's'} em ${room.name}.`, { description: 'Substitui plafons e spots que já estavam no cômodo. Ctrl+Z desfaz.' })
  }

  inRoom(room: Room): HouseLight[] {
    return this.planner.lightsIn(room, this.house.draft.value.lights)
  }

  private settled(kind: LightKind, point: Point): Point {
    const { x_mm, z_mm } = this.planner.settle(kind, point)
    return { x: x_mm, z: z_mm }
  }
}
