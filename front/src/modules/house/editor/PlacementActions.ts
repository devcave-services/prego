import type { HouseSession } from './HouseSession'
import type { Point } from '@/domain/house'
import type { Furniture, Placement } from '@/types'
import { toast } from 'vue-sonner'
import { PlacementConstraints } from '@/domain/house'
import { useFurnitureStore } from '@/stores'
import { placementClipboard } from './placementClipboard'

/** What is done with the furniture on the plan: a new one, one being dragged, or the selected one. */
export class PlacementActions {
  private readonly house: HouseSession
  private readonly catalog = useFurnitureStore()

  constructor(house: HouseSession) {
    this.house = house
  }

  private get doc() {
    return this.house.doc.value
  }

  private get constraints() {
    return new PlacementConstraints(this.house.plan.value)
  }

  /** Off the middle of the target room, at the nearest spot where it fits (against a wall when it's fixed to one). */
  insert(furniture: Furniture): void {
    const room = this.house.selection.targetRoom.value
    const { uid } = this.doc.addPlacement(furniture, room)
    this.house.selection.select({ kind: 'placement', uid })

    const where = room ? ` em ${room.name}` : ''
    if (this.toFreeSpot(uid)) {
      toast.success(`${furniture.name} inserido${where}.`)
      return
    }
    if (furniture.mounting !== 'floor')
      this.againstWall()
    toast.warning(`${furniture.name} não coube livre${where}.`, { description: 'Ficou no cômodo mesmo assim: veja as restrições e arraste para onde quiser.' })
  }

  /** A dragged position, kept inside the room and snapped to walls when the magnet is on. */
  move(uid: string, point: Point): void {
    this.doc.updatePlacement(uid, this.house.view.magnet.value
      ? this.constraints.constrain(uid, point)
      : { x_mm: Math.round(point.x), z_mm: Math.round(point.z) })
  }

  /** The end of a move or of a turn, which next to a wall would push a long piece into it. */
  settle(uid: string): void {
    const placement = this.doc.placement(uid)
    if (placement && this.house.view.magnet.value)
      this.move(uid, { x: placement.x_mm, z: placement.z_mm })
    this.doc.syncRooms(this.house.plan.value)
  }

  turn(deltaDeg: number): void {
    const uid = this.house.selection.item.value?.uid
    if (!uid)
      return
    this.doc.rotatePlacement(uid, deltaDeg)
    this.settle(uid)
  }

  againstWall(): void {
    const uid = this.house.selection.item.value?.uid
    const position = uid && this.constraints.againstNearestWall(uid)
    if (position)
      this.doc.updatePlacement(uid, position)
    else
      toast.error('Coloque o móvel dentro de um cômodo primeiro.')
  }

  duplicate(): void {
    const copy = this.doc.duplicatePlacement(this.house.selection.item.value?.uid ?? '')
    if (copy)
      this.settleCopy(copy)
  }

  copy(): void {
    const item = this.house.selection.item.value
    if (!item)
      return
    placementClipboard.copy(item.placement)
    toast.info(`${item.name} copiado.`, { description: 'Ctrl+V cola no cômodo selecionado.' })
  }

  /** In the target room, or next to the original when it's in the same one. */
  paste(): void {
    const source = placementClipboard.get()
    if (!source)
      return
    if (!this.catalog.byId.has(source.furniture_id)) {
      toast.error('O móvel copiado não existe mais.')
      return
    }

    const room = this.house.selection.targetRoom.value
    const at = room && room.uid !== source.room_uid
      ? { x_mm: Math.round(room.x_mm + room.width_mm / 2), z_mm: Math.round(room.z_mm + room.depth_mm / 2), room_uid: room.uid }
      : { x_mm: source.x_mm + 200, z_mm: source.z_mm + 200, room_uid: room?.uid ?? null }
    this.settleCopy(this.doc.pastePlacement(source, at))
  }

  remove(): void {
    this.doc.removePlacement(this.house.selection.item.value?.uid ?? '')
  }

  private settleCopy({ uid }: Placement): void {
    if (!this.toFreeSpot(uid))
      toast.warning('Não há espaço livre para a cópia neste cômodo.', { description: 'Ela ficou ao lado do original; arraste para outro lugar.' })
    this.house.selection.select({ kind: 'placement', uid })
  }

  /** Moves it to the nearest place of its room where nothing is in the way; false when there is none. */
  private toFreeSpot(uid: string): boolean {
    const spot = this.constraints.freeSpot(uid)
    if (spot)
      this.doc.updatePlacement(uid, spot)

    return spot !== null
  }
}
