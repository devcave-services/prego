import type { FloorPlan, PlacedFurniture } from './FloorPlan'
import type { Wall, WallOpening } from './Wall'
import { WALL_THICKNESS_MM } from './Wall'

export type HouseIssueLevel = 'error' | 'warning' | 'info'

export type HouseIssueCode =
  | 'outside'
  | 'in_wall'
  | 'collision'
  | 'ceiling'
  | 'no_wall'
  | 'floating'
  | 'door_swing'
  | 'blocks_passage'
  | 'covers_window'
  | 'front_clearance'

export interface HouseIssue {
  id: string
  level: HouseIssueLevel
  code: HouseIssueCode
  title: string
  message: string
  hint?: string
  placement_uids: string[]
  room_uid?: string
  opening_uid?: string
}

/** Leaves a hair of tolerance so furniture touching a wall or another piece isn't a clash. */
const TOUCH_MM = 2
/** Furniture this close to a wall counts as standing against it. */
const AGAINST_WALL_MM = 30
/** A door leaf passes over anything lower than this (a rug, a low step). */
const DOOR_CLEARS_MM = 20
const fmt = (value: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(value)

/**
 * One check of the floor plan. Each rule looks at the whole plan and reports
 * the problems it finds; `HouseAnalyzer` runs them all.
 */
export abstract class HouseRule {
  abstract check(plan: FloorPlan): HouseIssue[]
}

/** The furniture must be inside a room, not through its walls. */
export class InsideRoomRule extends HouseRule {
  check(plan: FloorPlan): HouseIssue[] {
    return plan.placed.flatMap((item): HouseIssue[] => {
      const room = plan.roomOf(item)
      if (!room) {
        return [{
          id: `outside:${item.uid}`,
          level: 'error',
          code: 'outside',
          title: 'Fora dos cômodos',
          message: `"${item.name}" está fora de todos os cômodos.`,
          hint: 'Arraste o móvel para dentro de um cômodo.',
          placement_uids: [item.uid],
        }]
      }

      const through = plan.looseWalls.some(w => item.bottom < w.wall.height_mm && item.footprint.overlaps(w.footprint(), TOUCH_MM))
      if (!through && item.footprint.within(plan.innerRect(room), TOUCH_MM))
        return []

      return [{
        id: `in-wall:${item.uid}`,
        level: 'error',
        code: 'in_wall',
        title: 'Entra na parede',
        message: `"${item.name}" atravessa uma parede de ${room.name}.`,
        hint: 'Afaste da parede ou gire o móvel. Arrastando, ele encosta sozinho.',
        placement_uids: [item.uid],
        room_uid: room.uid,
      }]
    })
  }
}

/** Two pieces can't take the same space (unless one hangs above the other). */
export class CollisionRule extends HouseRule {
  check(plan: FloorPlan): HouseIssue[] {
    const issues: HouseIssue[] = []
    const items = plan.placed

    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const [a, b] = [items[i]!, items[j]!]
        if (!a.overlapsVertically(b) || !a.footprint.overlaps(b.footprint, TOUCH_MM))
          continue

        issues.push({
          id: `collision:${a.uid}|${b.uid}`,
          level: 'error',
          code: 'collision',
          title: 'Móveis se sobrepõem',
          message: `"${a.name}" e "${b.name}" ocupam o mesmo espaço.`,
          hint: 'Afaste um deles, ou suba o móvel de parede acima do outro.',
          placement_uids: [a.uid, b.uid],
        })
      }
    }

    return issues
  }
}

/** It must fit under the ceiling. */
export class CeilingRule extends HouseRule {
  check(plan: FloorPlan): HouseIssue[] {
    return plan.placed.flatMap((item): HouseIssue[] => {
      const room = plan.roomOf(item)
      if (!room || item.top <= room.height_mm)
        return []

      return [{
        id: `ceiling:${item.uid}`,
        level: 'error',
        code: 'ceiling',
        title: 'Não cabe no pé-direito',
        message: `"${item.name}" chega a ${fmt(item.top)} mm; o pé-direito de ${room.name} é ${fmt(room.height_mm)} mm.`,
        hint: item.bottom > 0 ? 'Baixe a altura do chão.' : 'Diminua a altura do móvel.',
        placement_uids: [item.uid],
        room_uid: room.uid,
      }]
    })
  }
}

/**
 * Wall-mounted furniture needs a wall right behind it, facing the room; floor
 * furniture shouldn't float.
 */
export class MountingRule extends HouseRule {
  check(plan: FloorPlan): HouseIssue[] {
    return plan.placed.flatMap((item): HouseIssue[] => {
      if (item.mounting === 'floor') {
        return item.bottom > TOUCH_MM
          ? [{
              id: `floating:${item.uid}`,
              level: 'warning',
              code: 'floating',
              title: 'Móvel de chão no ar',
              message: `"${item.name}" é de chão, mas está a ${fmt(item.bottom)} mm do piso.`,
              hint: 'Ponha a altura do chão em 0, ou mude a fixação do móvel para parede no designer.',
              placement_uids: [item.uid],
            }]
          : []
      }

      if (backWall(plan, item) || leansOnLooseWall(plan, item))
        return []

      const wallOnly = item.mounting === 'wall'
      return [{
        id: `no-wall:${item.uid}`,
        level: wallOnly ? 'error' : 'warning',
        code: 'no_wall',
        title: wallOnly ? 'Sem parede para prender' : 'Sem parede para o anti-tombamento',
        message: wallOnly
          ? `"${item.name}" é preso na parede, mas não há parede logo atrás dele.`
          : `"${item.name}" usa cantoneiras na parede contra tombamento, mas não está encostado numa.`,
        hint: 'Use "Encostar na parede" ou arraste até a parede (ele encaixa).',
        placement_uids: [item.uid],
      }]
    })
  }
}

/** Doors must swing freely and passages stay walkable; windows shouldn't be covered by tall furniture. */
export class OpeningsRule extends HouseRule {
  check(plan: FloorPlan): HouseIssue[] {
    const issues: HouseIssue[] = []

    for (const opening of plan.openings()) {
      const label = opening.kind === 'door' ? 'a porta' : opening.kind === 'window' ? 'a janela' : 'o vão'
      const where = `${label} de ${opening.wall.room.name}`

      if (opening.kind === 'window') {
        issues.push(...this.coveredWindow(plan, opening, where))
        continue
      }

      const swing = opening.swingZone()
      const blocking = new Set<string>()
      for (const item of plan.placed) {
        if (swing && item.bottom < DOOR_CLEARS_MM && item.footprint.overlaps(swing, TOUCH_MM)) {
          blocking.add(item.uid)
          issues.push({
            id: `door-swing:${opening.uid}:${item.uid}`,
            level: 'error',
            code: 'door_swing',
            title: 'A porta bate no móvel',
            message: `${capitalize(where)} abre por cima de "${item.name}".`,
            hint: 'Afaste o móvel, troque o lado da dobradiça ou o sentido de abertura da porta.',
            placement_uids: [item.uid],
            room_uid: opening.wall.room.uid,
            opening_uid: opening.uid,
          })
        }
      }

      for (const sign of [1, -1] as const) {
        const zone = opening.approachZone(sign)
        for (const item of plan.placed) {
          if (blocking.has(item.uid) || item.bottom >= opening.top || !item.footprint.overlaps(zone, TOUCH_MM))
            continue

          blocking.add(item.uid)
          issues.push({
            id: `passage:${opening.uid}:${item.uid}`,
            level: 'warning',
            code: 'blocks_passage',
            title: 'Atrapalha a passagem',
            message: `"${item.name}" fica a menos de 60 cm d${where}.`,
            hint: 'Deixe ~60 cm livres na frente de portas e vãos.',
            placement_uids: [item.uid],
            room_uid: opening.wall.room.uid,
            opening_uid: opening.uid,
          })
        }
      }
    }

    return issues
  }

  private coveredWindow(plan: FloorPlan, opening: WallOpening, where: string): HouseIssue[] {
    const walls = [opening.wall, ...plan.allWalls().filter(w => w.backToBack(opening.wall))]

    return plan.placed.flatMap((item): HouseIssue[] => {
      const covers = item.top > opening.bottom + 50 && item.bottom < opening.top
        && walls.some(wall => nearWall(item, wall, 150) && overlapsAlong(item, wall, opening.from, opening.to))
      if (!covers)
        return []

      return [{
        id: `window:${opening.uid}:${item.uid}`,
        level: 'warning',
        code: 'covers_window',
        title: 'Cobre a janela',
        message: `"${item.name}" fica na frente d${where} (peitoril a ${fmt(opening.bottom)} mm, móvel até ${fmt(item.top)} mm).`,
        hint: 'Mude o móvel de parede ou use um móvel mais baixo que o peitoril.',
        placement_uids: [item.uid],
        room_uid: opening.wall.room.uid,
        opening_uid: opening.uid,
      }]
    })
  }
}

/** Doors and drawers need floor in front of them to open. */
export class FrontClearanceRule extends HouseRule {
  check(plan: FloorPlan): HouseIssue[] {
    return plan.placed.flatMap((item): HouseIssue[] => {
      const clearance = item.frontClearance
      if (!clearance)
        return []

      const zone = item.footprint.frontZone(clearance)
      const room = plan.roomOf(item)
      const blockers = plan.placed.filter(other => other !== item && other.overlapsVertically(item) && other.footprint.overlaps(zone, TOUCH_MM))
      const wall = room && !zone.within(plan.innerRect(room), TOUCH_MM)
      if (!blockers.length && !wall)
        return []

      return [{
        id: `front:${item.uid}`,
        level: 'warning',
        code: 'front_clearance',
        title: 'Sem espaço para abrir',
        message: `Portas e gavetas de "${item.name}" precisam de ~${fmt(clearance)} mm livres na frente${blockers.length ? `; ${blockers.map(b => `"${b.name}"`).join(' e ')} atrapalha${blockers.length > 1 ? 'm' : ''}` : '; a parede atrapalha'}.`,
        hint: 'Afaste os móveis ou gire este para abrir para um lado livre.',
        placement_uids: [item.uid, ...blockers.map(b => b.uid)],
        room_uid: room?.uid,
      }]
    })
  }
}

/** The wall whose inner face the furniture's back leans on, facing the room. */
export function backWall(plan: FloorPlan, item: PlacedFurniture): Wall | undefined {
  const room = plan.roomOf(item)
  if (!room)
    return undefined

  const back = item.footprint.backCenter()
  const front = item.footprint.front

  // Pushed into the wall still counts as against it (InsideRoomRule reports that)...
  return plan.walls(room).find((wall) => {
    const gap = wall.distanceInside(back)
    return gap <= AGAINST_WALL_MM && gap >= -WALL_THICKNESS_MM && front.x * wall.inward.x + front.z * wall.inward.z > 0.98
  })
}

/** Whether a loose wall stands right behind the furniture, parallel to its back. */
function leansOnLooseWall(plan: FloorPlan, item: PlacedFurniture): boolean {
  const back = item.footprint.backCenter()
  const front = item.footprint.front
  const probe = { x: back.x - front.x * AGAINST_WALL_MM, z: back.z - front.z * AGAINST_WALL_MM }

  return plan.looseWalls.some((wall) => {
    const footprint = wall.footprint()
    return item.bottom < wall.wall.height_mm && footprint.contains(probe) && Math.abs(footprint.front.x * front.x + footprint.front.z * front.z) > 0.98
  })
}

function nearWall(item: PlacedFurniture, wall: Wall, distance: number): boolean {
  return item.footprint.corners().some(c => Math.abs(wall.distanceInside(c)) <= distance)
}

function overlapsAlong(item: PlacedFurniture, wall: Wall, from: number, to: number): boolean {
  const along = item.footprint.corners().map(c => (wall.horizontal ? c.x : c.z))
  return Math.min(...along) < to - TOUCH_MM && Math.max(...along) > from + TOUCH_MM
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
