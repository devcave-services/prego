import type { HouseSession } from './HouseSession'
import type { BuildAction } from '../useBuildTools'
import type { OpeningKind, Room, WallSide } from '@/types'
import { toast } from 'vue-sonner'
import { PlanBuilder } from '@/domain/house'
import { openingKindLabels } from '@/lib/format'
import { HALF_WALL_MM } from '../buildTools'

type Drawing = Extract<BuildAction, { type: 'room' | 'wall' }>
type OpeningAction = Extract<BuildAction, { type: 'opening' }>

/** Rooms, walls, doors and windows: drawn on the plan or added from the panels. */
export class BuildActions {
  private readonly house: HouseSession

  constructor(house: HouseSession) {
    this.house = house
  }

  private get doc() {
    return this.house.doc.value
  }

  /** What was drawn on the plan, opened in a wall or knocked down. */
  act(action: BuildAction): void {
    if (action.type === 'light') {
      this.house.lights.add(action.point, action.free)
      return
    }

    if (action.type === 'demolish') {
      if (!new PlanBuilder(this.doc).demolish(action.spot))
        toast.error('Esse trecho de parede é curto demais para abrir.')
    }
    else if (action.type === 'opening') {
      this.open(action)
    }
    else {
      this.draw(action)
    }
    this.doc.syncRooms(this.house.plan.value)
  }

  private draw({ type, a, b }: Drawing): void {
    const builder = new PlanBuilder(this.doc)
    const half = this.house.view.wallHeight.value === 'half'
    const result = type === 'room' ? builder.drawRoom(a, b) : builder.drawWall(a, b, half ? HALF_WALL_MM : undefined)
    if (!result.ok) {
      toast.error(result.reason)
      return
    }

    const room = result.rooms.at(-1)
    const wall = result.walls.at(-1)
    if (room)
      this.house.selection.select({ kind: 'room', uid: room.uid })
    else if (wall)
      this.house.selection.select({ kind: 'wall', uid: wall.uid })
    if (room && type === 'wall')
      toast.success(`${room.name} criado: as paredes fecharam um cômodo.`)
  }

  private open({ spot, kind }: OpeningAction): void {
    const placed = new PlanBuilder(this.doc).placeOpening(spot, kind)
    if (placed)
      this.house.selection.select({ kind: 'opening', uid: placed.opening.uid, roomUid: placed.roomUid })
    else
      toast.error(spot.kind === 'loose' ? 'Parede solta não recebe portas nem janelas.' : 'Não há espaço livre nesse ponto da parede.')
  }

  moveWall(roomUid: string, side: WallSide, line: number): void {
    new PlanBuilder(this.doc).moveWall(roomUid, side, line)
  }

  addRoom(room: Omit<Room, 'uid'>): void {
    this.house.selection.select({ kind: 'room', uid: this.doc.addRoom(room).uid })
    this.house.view.frame()
  }

  removeRoom(): void {
    const room = this.house.selection.room.value
    if (!room)
      return
    this.doc.removeRoom(room.uid)
    toast.info(`Cômodo "${room.name}" excluído.`, { description: 'Os móveis dele ficaram na planta. Ctrl+Z desfaz.' })
  }

  /** In the selected room, on its freest wall. */
  addOpening(kind: OpeningKind): void {
    const roomUid = this.house.selection.room.value?.uid ?? ''
    const opening = this.doc.addOpening(roomUid, kind)
    if (opening) {
      this.house.selection.select({ kind: 'opening', uid: opening.uid, roomUid })
      return
    }
    toast.error(`Não sobrou trecho livre de parede para ${openingKindLabels[kind].toLowerCase()}.`, {
      description: 'Diminua ou remova outra abertura, ou aumente o cômodo.',
    })
  }
}
