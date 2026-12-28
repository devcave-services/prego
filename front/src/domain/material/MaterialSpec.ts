import type { CrossSection } from './sections'
import type { FamilyGroup, FamilyProps } from '@/domain/standards'
import type { Material, MaterialFamily, MaterialKind, SectionShape } from '@/types'
import { Standards } from '@/domain/standards'
import { sectionFor, SolidRectangle } from './sections'

export interface SheetStock {
  length: number
  width: number
}

const CUTTABLE: MaterialKind[] = ['sheet', 'lumber', 'tube', 'profile']

/** Thinner sheets are for backs and drawer bottoms. */
const THIN_SHEET_MM = 8

/**
 * What the app knows about a registered material beyond its raw fields: its
 * physical properties, how its stock is sold (sheets or bars) and the
 * cross-section of tubes and profiles.
 *
 * Instances are cached per material object, so `MaterialSpec.of(m)` is cheap in
 * computed properties and render loops.
 */
export class MaterialSpec {
  private static readonly cache = new WeakMap<Material, MaterialSpec>()
  /** Stands in for a part whose material was deleted: behaves like MDF. */
  static readonly unknown = new MaterialSpec(null)

  readonly material: Material | null
  readonly family: MaterialFamily

  private constructor(material: Material | null) {
    this.material = material
    this.family = material ? material.family ?? 'other' : 'mdf'
  }

  static of(material: Material | null | undefined): MaterialSpec {
    if (!material)
      return MaterialSpec.unknown

    let spec = MaterialSpec.cache.get(material)
    if (!spec) {
      spec = new MaterialSpec(material)
      MaterialSpec.cache.set(material, spec)
    }

    return spec
  }

  get props(): FamilyProps {
    return Standards.current.family(this.family)
  }

  get kind(): MaterialKind {
    return this.material?.kind ?? 'sheet'
  }

  get group(): FamilyGroup {
    return this.props.group
  }

  get isMetal(): boolean {
    return this.group === 'metal'
  }

  get isWood(): boolean {
    return this.group === 'wood'
  }

  get isGlass(): boolean {
    return this.group === 'glass'
  }

  /** Cut into furniture parts (as opposed to hardware and finishes, which are counted). */
  get isCuttable(): boolean {
    return CUTTABLE.includes(this.kind)
  }

  /** Panels the sides, doors and shelves of a cabinet can be made of. */
  get suitsCarcass(): boolean {
    return this.isCuttable && !this.isBar && !this.isGlass && !this.isMetal && (this.material?.thickness_mm ?? THIN_SHEET_MM * 2) > THIN_SHEET_MM
  }

  /** Sold as bars and cut to length: tubes and profiles. */
  get isBar(): boolean {
    return this.kind === 'tube' || this.kind === 'profile'
  }

  /** Steel can be welded with any process; aluminium and stainless need TIG, which most shops don't have. */
  get weldable(): boolean {
    return this.family === 'steel'
  }

  get sectionShape(): SectionShape | null {
    return this.isBar ? this.material?.section ?? (this.kind === 'tube' ? 'square' : 'angle') : null
  }

  /** Wall thickness of a tube or profile, mm. */
  get wall(): number {
    return this.material?.thickness_mm ?? 1.2
  }

  /** Length of one stock bar, mm (null when not registered). */
  get barLength(): number | null {
    return this.isBar ? this.material?.length_mm ?? null : null
  }

  /** Size of one stock sheet or board, longest side first. */
  get sheetStock(): SheetStock | null {
    const m = this.material
    if (this.isBar || !m?.length_mm || !m.width_mm)
      return null

    return { length: Math.max(m.length_mm, m.width_mm), width: Math.min(m.length_mm, m.width_mm) }
  }

  /** The bar's own section as sold (width across, height up). */
  get stockSection(): CrossSection | null {
    const shape = this.sectionShape
    const m = this.material
    if (!shape || !m?.width_mm)
      return null

    return sectionFor(shape, m.width_mm, m.section_height_mm ?? m.width_mm, this.wall)
  }

  /** "30 × 30 × 1,2 mm" for bars, "2750 × 1830 × 15 mm" for sheets. */
  get sizeLabel(): string {
    const m = this.material
    if (!m)
      return ''

    const n = (v: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(v)

    if (this.isBar && m.width_mm) {
      const across = this.sectionShape === 'round' ? `Ø ${n(m.width_mm)}` : `${n(m.width_mm)} × ${n(m.section_height_mm ?? m.width_mm)}`
      return this.sectionShape === 'flat' ? `${n(m.width_mm)} × ${n(this.wall)} mm` : `${across} × ${n(this.wall)} mm`
    }

    return [m.length_mm, m.width_mm, m.thickness_mm].filter((v): v is number => v != null).map(n).join(' × ') + (m.length_mm || m.width_mm || m.thickness_mm ? ' mm' : '')
  }

  /**
   * The section of a member of this material whose cross extents are `across`
   * (horizontal) × `vertical`: tubes and profiles keep their shape and wall,
   * everything else is a solid rectangle.
   */
  memberSection(across: number, vertical: number): CrossSection {
    const shape = this.sectionShape
    if (!shape)
      return new SolidRectangle(across, vertical)

    if (shape === 'square' && Math.abs(across - vertical) > 0.5)
      return sectionFor('rectangular', across, vertical, this.wall)
    if (shape === 'round')
      return sectionFor('round', Math.max(across, vertical), 0, this.wall)
    if (shape === 'flat')
      return new SolidRectangle(across, vertical)

    return sectionFor(shape, across, vertical, this.wall)
  }

  /** Weight of a part with these box extents (mm): bars count only their section, not the hollow. */
  massKg(extents: [number, number, number]): number {
    if (!this.isBar)
      return (extents[0] * extents[1] * extents[2] / 1e9) * this.props.density

    const sorted = [...extents].sort((a, b) => a - b) as [number, number, number]

    return this.memberSection(sorted[0], sorted[1]).massKg(sorted[2], this.props.density)
  }
}
