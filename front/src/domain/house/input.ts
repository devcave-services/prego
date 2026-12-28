import type { HouseInput, Opening, Room } from '@/types'

/** Only the fields the API accepts, with the ones older records may lack filled in. */
export function toHouseInput(house: HouseInput): HouseInput {
  return {
    name: house.name,
    description: house.description ?? null,
    rooms: house.rooms.map(room => ({
      uid: room.uid,
      name: room.name,
      purpose: room.purpose ?? 'other',
      x_mm: room.x_mm,
      z_mm: room.z_mm,
      width_mm: room.width_mm,
      depth_mm: room.depth_mm,
      height_mm: room.height_mm,
      floor_color: room.floor_color,
      floor_texture: room.floor_texture ?? null,
      openings: (room.openings ?? []).map(normalizeOpening),
    }) satisfies Room),
    walls: (house.walls ?? []).map(({ uid, x1_mm, z1_mm, x2_mm, z2_mm, height_mm }) => ({ uid, x1_mm, z1_mm, x2_mm, z2_mm, height_mm })),
    lights: (house.lights ?? []).map(l => ({
      uid: l.uid,
      kind: l.kind,
      x_mm: l.x_mm,
      z_mm: l.z_mm,
      height_mm: l.height_mm,
      rotation_deg: l.rotation_deg ?? 0,
      length_mm: l.length_mm ?? 1000,
      lumens: l.lumens,
      kelvin: l.kelvin,
      on: l.on ?? true,
    })),
    placements: house.placements.map(p => ({
      uid: p.uid,
      furniture_id: p.furniture_id,
      room_uid: p.room_uid ?? null,
      x_mm: p.x_mm,
      z_mm: p.z_mm,
      rotation_deg: p.rotation_deg,
      elevation_mm: p.elevation_mm ?? 0,
    })),
    objects: house.objects ?? [],
  }
}

function normalizeOpening(opening: Opening): Opening {
  return {
    uid: opening.uid,
    kind: opening.kind,
    wall: opening.wall,
    offset_mm: opening.offset_mm,
    width_mm: opening.width_mm,
    height_mm: opening.height_mm,
    sill_mm: opening.sill_mm ?? 0,
    hinge: opening.hinge ?? 'start',
    swing: opening.swing ?? 'inward',
  }
}
