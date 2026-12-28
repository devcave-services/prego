import type { FurniturePart, Material, MaterialSlot, PartTemplateInput, TemplatePlacement } from '@/types'
import { MaterialSpec } from '@/domain/material'
import { DRAWER_ROLES } from '@/engine/context'
import { partBox, thicknessAxis } from '@/engine/geometry'

/** Where a part like this one would go if saved as a piece of the palette. */
export function placementFor(part: FurniturePart): TemplatePlacement {
  const box = partBox(part)
  const thin = thicknessAxis(box)

  if (part.role === 'back')
    return 'back'
  if (part.role === 'drawer_front')
    return 'gap'
  if (part.role === 'door' || DRAWER_ROLES.includes(part.role) || thin === 2)
    return box.min[2] > 0 ? 'front' : 'back'
  if (part.role === 'shelf' || part.role === 'adjustable_shelf')
    return 'shelf'

  return thin === 0 ? 'side' : 'horizontal'
}

/** A new piece of the tenant's, before anything is chosen. */
export function blankPiece(): PartTemplateInput {
  return {
    name: '',
    part_name: null,
    description: null,
    category: 'structure',
    role: 'structure',
    placement: 'free',
    material_slot: 'main',
    material_id: null,
    rooms: [],
    width_mm: null,
    height_mm: null,
    depth_mm: null,
    behavior: 'none',
    hinge_edge: null,
    limit: null,
    clearance_mm: null,
    recipe: null,
  }
}

/** What a piece of this material counts as when it's made without one. */
export function slotFor(material: Material | undefined): MaterialSlot {
  const spec = MaterialSpec.of(material)
  if (spec.isBar)
    return 'tube'
  if (spec.isGlass)
    return 'glass'

  return material?.kind === 'lumber' ? 'wood' : 'main'
}
