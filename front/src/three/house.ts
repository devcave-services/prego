import type { ViewportPalette } from './theme'
import type { ViewMode } from './useThreeViewport'
import type { FloorPlan, LooseWall, Wall, WallOpening } from '@/domain/house'
import type { Room } from '@/types'
import * as THREE from 'three'
import { FREE_WALL_THICKNESS_MM } from '@/domain/house'
import { presetOf } from '@/domain/material'
import { formatNumber } from '@/lib/format'
import { createLabel, labelColors } from './scene'
import { surfaces } from './surfaces'
import { SELECTED } from './theme'
import { mm } from './units'

/** Walls are cut at this height in the 3D "dollhouse" view so the furniture stays visible. */
const CUTAWAY_HEIGHT_MM = 1100
const DOOR_LEAF_MM = 40
const BLOCKED = '#ef4444'
const GLASS = '#93c5fd'

export interface RoomsStyle {
  mode: ViewMode
  palette: ViewportPalette
  /** Full-height walls instead of the cut-away view. */
  fullWalls: boolean
  selectedRoomUid?: string | null
  selectedOpeningUid?: string | null
  selectedWallUid?: string | null
  /** Openings something is in the way of, drawn in red. */
  blockedOpenings?: Set<string>
}

/**
 * Floors, walls (with holes for doors, windows and passages), door leaves with
 * their swing arcs, window glass and room labels. Picking: floors carry
 * `roomUid`, loose walls `wallUid`, openings `openingUid` (and the `roomUid` that declares them).
 */
export function buildRooms(plan: FloorPlan, style: RoomsStyle): THREE.Group {
  const group = new THREE.Group()
  group.name = 'rooms'
  const flat = style.mode === '2d'
  const wallMaterial = flat
    ? new THREE.MeshBasicMaterial({ color: style.palette.wallPlan })
    : new THREE.MeshStandardMaterial({ color: style.palette.wall, roughness: 0.95 })
  const edgeMaterial = new THREE.LineBasicMaterial({ color: style.palette.wallEdge })

  for (const room of plan.rooms) {
    const height = flat ? 100 : style.fullWalls ? room.height_mm : Math.min(room.height_mm, CUTAWAY_HEIGHT_MM)

    group.add(createFloor(plan, room, style))
    for (const wall of plan.walls(room)) {
      for (const slab of wallSlabs(plan, wall, height)) {
        const mesh = box(slab, wallMaterial)
        mesh.userData.wall = true
        mesh.castShadow = !flat
        mesh.receiveShadow = !flat
        if (!flat)
          mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), edgeMaterial))
        group.add(mesh)
      }
    }

    for (const opening of plan.openings().filter(o => o.wall.room === room))
      group.add(buildOpening(opening, height, style))

    const area = (room.width_mm * room.depth_mm) / 1_000_000
    const label = createLabel([room.name, `${formatNumber(area, 1)} m²`], 1.6, labelColors(style.palette))
    // On the plan the label floats above everything (the camera looks straight down), so furniture can't hide it...
    label.position.set(mm(room.x_mm + room.width_mm / 2), flat ? 4 : mm(height) + 0.9, mm(room.z_mm + room.depth_mm / 2))
    group.add(label)
  }

  for (const wall of plan.looseWalls) {
    const height = flat ? 100 : style.fullWalls ? wall.wall.height_mm : Math.min(wall.wall.height_mm, CUTAWAY_HEIGHT_MM)
    group.add(buildLooseWall(wall, height, style.selectedWallUid === wall.uid ? wallMaterial.clone() : wallMaterial, edgeMaterial, style))
  }

  return group
}

function buildLooseWall(wall: LooseWall, height: number, material: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial, edges: THREE.LineBasicMaterial, style: RoomsStyle): THREE.Mesh {
  const flat = style.mode === '2d'
  const { center, rotationDeg } = wall.footprint()
  if (style.selectedWallUid === wall.uid)
    material.color.set(SELECTED)
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(mm(wall.length), mm(height), mm(FREE_WALL_THICKNESS_MM)), material)
  mesh.position.set(mm(center.x), mm(height / 2), mm(center.z))
  mesh.rotation.y = THREE.MathUtils.degToRad(rotationDeg)
  mesh.castShadow = !flat
  mesh.receiveShadow = !flat
  mesh.userData = { wall: true, wallUid: wall.uid }
  if (!flat)
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), edges))

  return mesh
}

interface Slab {
  /** Along the wall. */
  from: number
  to: number
  bottom: number
  top: number
  wall: Wall
}

/** The solid pieces of a wall: between openings full height, under windows and over doors. */
function wallSlabs(plan: FloorPlan, wall: Wall, height: number): Slab[] {
  const holes = plan.openingsOn(wall)
    .map(o => ({ from: Math.max(o.from, wall.start), to: Math.min(o.to, wall.end), bottom: o.bottom, top: o.top }))
    .sort((a, b) => a.from - b.from)
  const slabs: Slab[] = []
  let cursor = wall.start

  for (const hole of holes) {
    if (hole.from > cursor)
      slabs.push({ from: cursor, to: hole.from, bottom: 0, top: height, wall })
    if (hole.bottom > 0)
      slabs.push({ from: hole.from, to: hole.to, bottom: 0, top: Math.min(hole.bottom, height), wall })
    if (hole.top < height)
      slabs.push({ from: hole.from, to: hole.to, bottom: hole.top, top: height, wall })
    cursor = Math.max(cursor, hole.to)
  }
  if (cursor < wall.end)
    slabs.push({ from: cursor, to: wall.end, bottom: 0, top: height, wall })

  return slabs.filter(s => s.to - s.from > 0.5 && s.top - s.bottom > 0.5)
}

function box(slab: Slab, material: THREE.Material): THREE.Mesh {
  const { wall } = slab
  const across = [wall.line, wall.innerLine].sort((a, b) => a - b) as [number, number]
  const length = slab.to - slab.from
  const thickness = across[1] - across[0]
  const [sx, sz] = wall.horizontal ? [length, thickness] : [thickness, length]
  const center = wall.point((slab.from + slab.to) / 2, (across[0] + across[1]) / 2)
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(mm(sx), mm(slab.top - slab.bottom), mm(sz)), material)
  mesh.position.set(mm(center.x), mm((slab.top + slab.bottom) / 2), mm(center.z))

  return mesh
}

/** Puts the room's floor photo on it at its real size, as soon as it loads. */
function layFloor(floor: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>, room: Room) {
  const preset = presetOf(room.floor_texture)
  if (!preset)
    return

  const uv = floor.geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, uv.getX(i) * room.width_mm / preset.width_mm, uv.getY(i) * room.depth_mm / preset.width_mm)

  const lay = () => {
    const maps = surfaces.peek({ preset: preset.value, image: null })
    if (maps)
      Object.assign(floor.material, maps, { roughness: 1, needsUpdate: true }).color.set('#ffffff')
  }
  lay()
  if (!floor.material.map)
    void surfaces.preset(preset.value).then(lay)
}

function createFloor(plan: FloorPlan, room: Room, style: RoomsStyle): THREE.Group {
  const group = new THREE.Group()
  const inner = plan.innerRect(room)
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(mm(room.width_mm), mm(room.depth_mm)),
    new THREE.MeshStandardMaterial({ color: room.floor_color, roughness: 0.9 }),
  )
  layFloor(floor, room)
  floor.rotation.x = -Math.PI / 2
  floor.position.set(mm(room.x_mm + room.width_mm / 2), 0.003, mm(room.z_mm + room.depth_mm / 2))
  floor.receiveShadow = true
  floor.userData.roomUid = room.uid
  group.add(floor)

  if (style.selectedRoomUid === room.uid) {
    const outline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(mm(inner.minX), 0.01, mm(inner.minZ)),
        new THREE.Vector3(mm(inner.maxX), 0.01, mm(inner.minZ)),
        new THREE.Vector3(mm(inner.maxX), 0.01, mm(inner.maxZ)),
        new THREE.Vector3(mm(inner.minX), 0.01, mm(inner.maxZ)),
      ]),
      new THREE.LineBasicMaterial({ color: SELECTED }),
    )
    group.add(outline)
  }

  return group
}

/** Door leaf and swing arc, window glass, or nothing (passages); clickable through an invisible hit box. */
function buildOpening(opening: WallOpening, wallHeight: number, style: RoomsStyle): THREE.Group {
  const group = new THREE.Group()
  group.userData = { openingUid: opening.uid, roomUid: opening.wall.room.uid }
  const flat = style.mode === '2d'
  const selected = style.selectedOpeningUid === opening.uid
  const color = style.blockedOpenings?.has(opening.uid) ? BLOCKED : selected ? SELECTED : style.palette.dimension
  const line = new THREE.LineBasicMaterial({ color, transparent: true, opacity: selected ? 1 : 0.85 })
  const { wall } = opening
  const outer = wall.line - wall.sign * 60
  const across = [Math.min(outer, wall.innerLine), Math.max(outer, wall.innerLine)] as const
  const top = Math.min(opening.top, flat ? opening.top : wallHeight > CUTAWAY_HEIGHT_MM ? opening.top : wallHeight)

  // Hit box covering the hole through both walls, so the opening can be clicked...
  const [sx, sz] = wall.horizontal ? [opening.to - opening.from, across[1] - across[0]] : [across[1] - across[0], opening.to - opening.from]
  const centre = wall.point((opening.from + opening.to) / 2, (across[0] + across[1]) / 2)
  const hit = new THREE.Mesh(
    new THREE.BoxGeometry(mm(sx), mm(Math.max(top - opening.bottom, 50)), mm(sz)),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: selected ? 0.18 : 0, depthWrite: false }),
  )
  hit.position.set(mm(centre.x), mm(flat ? 50 : (opening.bottom + Math.max(top, opening.bottom + 50)) / 2), mm(centre.z))
  hit.userData = { openingUid: opening.uid, roomUid: wall.room.uid }
  group.add(hit)

  if (opening.kind === 'window') {
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(mm(wall.horizontal ? sx : 8), mm(flat ? 10 : Math.max(top - opening.bottom, 1)), mm(wall.horizontal ? 8 : sz)),
      new THREE.MeshStandardMaterial({ color: GLASS, transparent: true, opacity: 0.4, roughness: 0.1 }),
    )
    glass.position.set(mm(centre.x), flat ? 0.11 : mm((opening.bottom + top) / 2), mm(centre.z))
    if (!flat && top > opening.bottom)
      group.add(glass)
    if (flat)
      group.add(windowSymbol(opening, style, line))
  }

  const leaf = opening.leaf()
  if (leaf) {
    const y = flat ? 0.12 : 0.012
    // Swing arc on the floor, from the closed tip to the open one...
    const points: THREE.Vector3[] = []
    const start = Math.atan2(leaf.closed.z - leaf.hinge.z, leaf.closed.x - leaf.hinge.x)
    let end = Math.atan2(leaf.open.z - leaf.hinge.z, leaf.open.x - leaf.hinge.x)
    if (end - start > Math.PI)
      end -= 2 * Math.PI
    else if (start - end > Math.PI)
      end += 2 * Math.PI
    for (let i = 0; i <= 24; i++) {
      const a = start + ((end - start) * i) / 24
      points.push(new THREE.Vector3(mm(leaf.hinge.x + Math.cos(a) * leaf.radius), y, mm(leaf.hinge.z + Math.sin(a) * leaf.radius)))
    }
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), line))

    // The leaf, drawn open 90°: a line on the plan, a panel in 3D...
    if (flat) {
      group.add(segment(leaf.hinge, leaf.open, y, line))
    }
    else {
      const height = Math.min(opening.top, style.fullWalls ? opening.top : CUTAWAY_HEIGHT_MM)
      const dx = leaf.open.x - leaf.hinge.x
      const dz = leaf.open.z - leaf.hinge.z
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(Math.abs(dx) > 1 ? mm(Math.abs(dx)) : mm(DOOR_LEAF_MM), mm(height), Math.abs(dz) > 1 ? mm(Math.abs(dz)) : mm(DOOR_LEAF_MM)),
        new THREE.MeshStandardMaterial({ color: selected ? SELECTED : '#c8a27a', roughness: 0.7, transparent: true, opacity: 0.85 }),
      )
      panel.position.set(mm(leaf.hinge.x + dx / 2), mm(height / 2), mm(leaf.hinge.z + dz / 2))
      panel.castShadow = true
      panel.userData = { openingUid: opening.uid, roomUid: wall.room.uid }
      group.add(panel)
    }
  }

  return group
}

/**
 * A window on the plan: the wall under it is cut away (drawn in the
 * background colour) and crossed by three lines, the two faces of the wall
 * and the glass in the middle.
 */
function windowSymbol(opening: WallOpening, style: RoomsStyle, line: THREE.LineBasicMaterial): THREE.Group {
  const group = new THREE.Group()
  const { wall } = opening
  const faces = [wall.line, wall.innerLine]
  const thickness = Math.abs(wall.innerLine - wall.line)
  const length = opening.to - opening.from
  const centre = wall.point((opening.from + opening.to) / 2, (wall.line + wall.innerLine) / 2)
  // Above the 100 mm plan walls, so it covers them...
  const y = 0.11

  const gap = new THREE.Mesh(
    new THREE.PlaneGeometry(mm(wall.horizontal ? length : thickness), mm(wall.horizontal ? thickness : length)),
    new THREE.MeshBasicMaterial({ color: style.palette.background }),
  )
  gap.rotation.x = -Math.PI / 2
  gap.position.set(mm(centre.x), y, mm(centre.z))
  group.add(gap)

  for (const across of [...faces, (faces[0]! + faces[1]!) / 2])
    group.add(segment(wall.point(opening.from, across), wall.point(opening.to, across), y + 0.005, line))
  // The jambs...
  for (const along of [opening.from, opening.to])
    group.add(segment(wall.point(along, faces[0]!), wall.point(along, faces[1]!), y + 0.005, line))

  return group
}

function segment(a: { x: number, z: number }, b: { x: number, z: number }, y: number, material: THREE.LineBasicMaterial): THREE.Line {
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(mm(a.x), y, mm(a.z)), new THREE.Vector3(mm(b.x), y, mm(b.z))]), material)
}
