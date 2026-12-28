import type { House } from '@/types'

const timestamp = '2026-12-12T10:00:00.000Z'

export const housesSeed: House[] = [
  {
    id: 1,
    tenant_id: 1,
    name: 'Apartamento modelo',
    description: 'Planta de exemplo com sala, quarto, cozinha e banheiro.',
    rooms: [
      {
        uid: 'room-sala',
        name: 'Sala',
        purpose: 'living',
        x_mm: 0,
        z_mm: 0,
        width_mm: 4500,
        depth_mm: 4000,
        height_mm: 2700,
        floor_color: '#d9c3a0', floor_texture: null,
        openings: [
          { uid: 'porta-entrada', kind: 'door', wall: 'left', offset_mm: 2700, width_mm: 900, height_mm: 2100, sill_mm: 0, hinge: 'start', swing: 'inward' },
          { uid: 'janela-sala', kind: 'window', wall: 'left', offset_mm: 500, width_mm: 1500, height_mm: 1200, sill_mm: 1000, hinge: 'start', swing: 'inward' },
        ],
      },
      {
        uid: 'room-quarto',
        name: 'Quarto',
        purpose: 'bedroom',
        x_mm: 4500,
        z_mm: 0,
        width_mm: 3300,
        depth_mm: 3600,
        height_mm: 2700,
        floor_color: '#cdb28c', floor_texture: null,
        openings: [
          { uid: 'porta-quarto', kind: 'door', wall: 'left', offset_mm: 2500, width_mm: 800, height_mm: 2100, sill_mm: 0, hinge: 'start', swing: 'inward' },
          { uid: 'janela-quarto', kind: 'window', wall: 'top', offset_mm: 1500, width_mm: 1200, height_mm: 1200, sill_mm: 1000, hinge: 'start', swing: 'inward' },
        ],
      },
      {
        uid: 'room-cozinha',
        name: 'Cozinha',
        purpose: 'kitchen',
        x_mm: 0,
        z_mm: 4000,
        width_mm: 3000,
        depth_mm: 2600,
        height_mm: 2700,
        floor_color: '#e4e4e7', floor_texture: null,
        openings: [
          { uid: 'passagem-cozinha', kind: 'passage', wall: 'top', offset_mm: 1000, width_mm: 1200, height_mm: 2100, sill_mm: 0, hinge: 'start', swing: 'inward' },
        ],
      },
      { uid: 'room-banheiro', name: 'Banheiro', purpose: 'bathroom', x_mm: 3000, z_mm: 4000, width_mm: 1800, depth_mm: 2600, height_mm: 2700, floor_color: '#dbeafe', floor_texture: null, openings: [
        { uid: 'porta-banheiro', kind: 'door', wall: 'top', offset_mm: 300, width_mm: 700, height_mm: 2100, sill_mm: 0, hinge: 'start', swing: 'inward' },
      ] },
    ],
    walls: [],
    lights: [],
    placements: [
      { uid: 'placement-tv', furniture_id: 1, room_uid: 'room-sala', x_mm: 1900, z_mm: 255, rotation_deg: 0, elevation_mm: 400 },
      { uid: 'placement-estante', furniture_id: 2, room_uid: 'room-sala', x_mm: 4000, z_mm: 220, rotation_deg: 0, elevation_mm: 0 },
      { uid: 'placement-armario', furniture_id: 3, room_uid: 'room-quarto', x_mm: 7450, z_mm: 1500, rotation_deg: -90, elevation_mm: 0 },
      { uid: 'placement-nicho', furniture_id: 4, room_uid: 'room-quarto', x_mm: 5200, z_mm: 195, rotation_deg: 0, elevation_mm: 1500 },
      { uid: 'placement-mesa', furniture_id: 6, room_uid: 'room-cozinha', x_mm: 1500, z_mm: 5450, rotation_deg: 0, elevation_mm: 0 },
    ],
    objects: [],
    created_at: timestamp,
    updated_at: timestamp,
  },
]
