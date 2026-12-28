import type { RequiredField } from '@/domain/material'
import type { HardwareKind, Material, MaterialInput, MaterialKind, SectionShape } from '@/types'
import { reactive } from 'vue'
import { MaterialSpec, missingFields } from '@/domain/material'
import { formatNumber } from '@/lib/format'

export type MaterialErrors = Partial<Record<keyof MaterialInput, string>>

type KindFields = Pick<MaterialInput, 'unit' | 'family' | 'hardware_kind' | 'length_mm' | 'width_mm' | 'thickness_mm' | 'diameter_mm' | 'pack_quantity' | 'capacity_kg' | 'section' | 'section_height_mm' | 'edge_band_mm' | 'edge_band_material_id'>

const NOTHING: KindFields = {
  unit: 'unit',
  family: null,
  hardware_kind: null,
  length_mm: null,
  width_mm: null,
  thickness_mm: null,
  diameter_mm: null,
  pack_quantity: 1,
  capacity_kg: null,
  section: null,
  section_height_mm: null,
  edge_band_mm: null,
  edge_band_material_id: null,
}

/** How each kind is usually sold, so the form starts with something sensible. */
const USUAL: Record<MaterialKind, KindFields> = {
  sheet: { ...NOTHING, unit: 'sheet', family: 'mdf', length_mm: 2750, width_mm: 1830, thickness_mm: 15 },
  lumber: { ...NOTHING, unit: 'piece', family: 'solid_wood', length_mm: 3000, width_mm: 70, thickness_mm: 20 },
  tube: { ...NOTHING, unit: 'piece', family: 'steel', length_mm: 6000, width_mm: 30, thickness_mm: 1.2, section: 'square' },
  profile: { ...NOTHING, unit: 'piece', family: 'steel', length_mm: 6000, width_mm: 25.4, thickness_mm: 3.17, section: 'angle' },
  hardware: NOTHING,
  finish: { ...NOTHING, unit: 'meter' },
  other: NOTHING,
}

const TWO_SIDED: SectionShape[] = ['rectangular', 'angle', 'channel']
const THREADED: HardwareKind[] = ['screw', 'bolt', 'nut', 'nail', 'rivet', 'dowel', 'minifix', 'pin', 'wall_anchor']
const LOADED: HardwareKind[] = ['hinge', 'slide']

const REQUIRED_MESSAGES: Record<RequiredField, string> = {
  family: 'Escolha do que é feito.',
  hardware_kind: 'Escolha que ferragem é.',
  section: 'Escolha a seção.',
  length_mm: 'Obrigatório para materiais cortados em peças.',
  width_mm: 'Obrigatório para materiais cortados em peças.',
  thickness_mm: 'Obrigatório para materiais cortados em peças.',
}

/** A material being typed: which fields its kind has and what still keeps it from being saved. */
export class MaterialDraft {
  readonly input = reactive<MaterialInput>(blank())

  start(material: Material | null): void {
    Object.assign(this.input, material ? inputOf(material) : blank())
  }

  get isBar(): boolean {
    return this.input.kind === 'tube' || this.input.kind === 'profile'
  }

  get isHardware(): boolean {
    return this.input.kind === 'hardware'
  }

  get isCut(): boolean {
    return this.isBar || this.takesTape
  }

  get takesTape(): boolean {
    return this.input.kind === 'sheet' || this.input.kind === 'lumber'
  }

  get hasSecondSide(): boolean {
    return this.input.section !== null && TWO_SIDED.includes(this.input.section)
  }

  get hasDiameter(): boolean {
    return this.input.hardware_kind !== null && THREADED.includes(this.input.hardware_kind)
  }

  get hasCapacity(): boolean {
    return this.input.hardware_kind !== null && LOADED.includes(this.input.hardware_kind)
  }

  /** Weight per metre of a bar, or per square metre of a sheet, as a sanity check of the sizes typed. */
  get weight(): string | null {
    const { density, label } = this.spec.props
    if (this.isBar) {
      const section = this.spec.stockSection
      return section && `${formatNumber(section.massKg(1000, density), 2)} kg/m · ${label}`
    }

    return this.input.kind === 'sheet' && this.input.thickness_mm
      ? `${formatNumber(this.input.thickness_mm / 1000 * density, 1)} kg/m² · ${label}`
      : null
  }

  /** The material as typed so far, for its picture. */
  get sample(): Material {
    return { ...this.input, id: -1, tenant_id: 0, created_at: '', updated_at: '' }
  }

  setKind(kind: MaterialKind): void {
    if (kind !== this.input.kind)
      Object.assign(this.input, USUAL[kind], { kind })
  }

  setSection(section: SectionShape | null): void {
    this.input.section = section
    if (!this.hasSecondSide)
      this.input.section_height_mm = null
  }

  setHardwareKind(kind: HardwareKind | null): void {
    this.input.hardware_kind = kind
    if (!this.hasDiameter)
      this.input.diameter_mm = null
    if (!this.hasCapacity)
      this.input.capacity_kg = null
  }

  /** The tape its edges get; picking one also takes its thickness, when it has one. */
  setTape(tape: Material | null): void {
    this.input.edge_band_material_id = tape?.id ?? null
    if (tape?.thickness_mm)
      this.input.edge_band_mm = tape.thickness_mm
  }

  /** The API checks all of it again; this way people hear of it before sending. */
  errors(): MaterialErrors {
    const { name, unit_price, stock_quantity, color, edge_band_mm, pack_quantity } = this.input
    const price = parsePrice(unit_price)
    const errors: MaterialErrors = Object.fromEntries(missingFields(this.input).map(field => [field, REQUIRED_MESSAGES[field]]))

    if (!name.trim())
      errors.name = 'Informe o nome do material.'
    if (unit_price.trim() === '' || !Number.isFinite(price) || price < 0)
      errors.unit_price = 'Informe um preço válido (ex.: 289,90).'
    if (stock_quantity < 0)
      errors.stock_quantity = 'Use um número a partir de 0.'
    if (!/^#[0-9a-f]{6}$/i.test(color))
      errors.color = 'Use uma cor no formato #RRGGBB.'
    if (pack_quantity < 1)
      errors.pack_quantity = 'Use um número a partir de 1.'
    if (edge_band_mm != null && (edge_band_mm < 0.1 || edge_band_mm > 5))
      errors.edge_band_mm = 'Use de 0,1 a 5 mm.'
    for (const field of ['length_mm', 'width_mm', 'thickness_mm', 'diameter_mm', 'capacity_kg'] as const) {
      if ((this.input[field] ?? 1) <= 0)
        errors[field] = 'Deve ser maior que zero.'
    }

    return errors
  }

  toInput(): MaterialInput {
    return {
      ...this.input,
      name: this.input.name.trim(),
      unit_price: parsePrice(this.input.unit_price).toFixed(2),
      notes: this.input.notes?.trim() || null,
    }
  }

  private get spec(): MaterialSpec {
    return MaterialSpec.of(this.sample)
  }
}

/** Only what the API takes. */
export function inputOf({ id: _i, tenant_id: _t, created_at: _c, updated_at: _u, ...input }: Material): MaterialInput {
  return { ...input, texture: input.texture && { ...input.texture } }
}

function blank(): MaterialInput {
  return { ...USUAL.sheet, name: '', kind: 'sheet', unit_price: '', stock_quantity: 0, color: '#d6c4a8', texture: null, notes: null }
}

function parsePrice(typed: string): number {
  return Number(typed.replace(',', '.'))
}
