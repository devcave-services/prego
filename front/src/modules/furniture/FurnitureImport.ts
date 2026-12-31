import type { FurnitureFile, PackedMaterial, PackedModel } from './FurnitureFile'
import type { Furniture, FurnitureInput, Material, MaterialInput, SceneModel, SceneModelInput } from '@/types'
import { normalize } from '@/lib/text'
import { materialIds } from './FurnitureFile'

/** What the import needs from the app. */
export interface FurnitureImportHost {
  materials: () => Material[]
  models: () => SceneModel[]
  createMaterial: (input: MaterialInput) => Promise<unknown>
  uploadTexture: (image: Blob, name: string) => Promise<string>
  createModel: (input: SceneModelInput) => Promise<unknown>
  createFurniture: (input: FurnitureInput) => Promise<Furniture>
}

/** What makes two materials the same one, with the name. Price, stock, colour and tape are each company's own. */
const MEASURES = ['kind', 'family', 'hardware_kind', 'unit', 'pack_quantity', 'length_mm', 'width_mm', 'thickness_mm', 'diameter_mm', 'section', 'section_height_mm'] as const

/**
 * A furniture file entering a company. The materials and 3D models it already has
 * are used as they are; only what is missing is created, before the furniture.
 */
export class FurnitureImport {
  readonly furniture: FurnitureInput[]
  /** What the company doesn't have yet, tapes before the sheets that wear them. */
  readonly newMaterials: PackedMaterial[]
  readonly newModels: PackedModel[]

  private readonly file: FurnitureFile
  private readonly host: FurnitureImportHost
  private readonly saved: Furniture[] = []

  constructor(file: FurnitureFile, host: FurnitureImportHost) {
    this.file = file
    this.host = host
    this.furniture = file.furniture

    const used = new Set(file.furniture.flatMap(materialIds))
    const missing = file.materials.filter(m => !this.ownMaterial(m))
    const made = missing.filter(m => used.has(m.id))
    // A sheet the company has keeps the tape it has there; only a new one brings its own...
    const tapes = missing.filter(m => made.some(sheet => sheet.edge_band_material_id === m.id))
    this.newMaterials = [...new Map([...tapes, ...made].map(m => [identity(m), m])).values()]
    this.newModels = file.models.filter(m => !this.ownModel(m))
  }

  /** Creates it all, one by one. After a failure it can be called again, and goes on from where it stopped. */
  async save(): Promise<Furniture[]> {
    for (const material of this.newMaterials) {
      if (!this.ownMaterial(material))
        await this.createMaterial(material)
    }
    for (const model of this.newModels) {
      if (!this.ownModel(model))
        await this.createModel(model)
    }

    const materials = new Map(this.file.materials.map(m => [m.id, this.ownMaterial(m)?.id]))
    const models = new Map(this.file.models.map(m => [m.id, this.ownModel(m)?.id]))
    for (const furniture of this.furniture.slice(this.saved.length))
      this.saved.push(await this.host.createFurniture(recast(furniture, id => materials.get(id)!, id => models.get(id)!)))

    return this.saved
  }

  private async createMaterial({ id: _, ...input }: PackedMaterial): Promise<void> {
    const tape = this.file.materials.find(m => m.id === input.edge_band_material_id)
    const image = input.texture?.image

    await this.host.createMaterial({
      ...input,
      edge_band_material_id: (tape && this.ownMaterial(tape)?.id) ?? null,
      texture: input.texture && { ...input.texture, image: image ? await this.host.uploadTexture(this.file.texture(image), image) : null },
    })
  }

  private async createModel({ name, source, source_id, width_mm, height_mm, depth_mm, thumbnail, file }: PackedModel): Promise<void> {
    await this.host.createModel({ name, source, source_id, width_mm, height_mm, depth_mm, thumbnail, file: this.file.model(file) })
  }

  private ownMaterial(material: PackedMaterial): Material | undefined {
    const wanted = identity(material)

    return this.host.materials().find(m => identity(m) === wanted)
  }

  /** The very same file, or one with as many bytes and the same measures: it gets another name in each company. */
  private ownModel({ file, size_bytes, width_mm, height_mm, depth_mm }: PackedModel): SceneModel | undefined {
    return this.host.models().find(m => m.file === file
      || (m.size_bytes === size_bytes && m.width_mm === width_mm && m.height_mm === height_mm && m.depth_mm === depth_mm))
  }
}

function identity(material: PackedMaterial | Material): string {
  return JSON.stringify([normalize(material.name.trim()), ...MEASURES.map(field => material[field] ?? null)])
}

/** The furniture made of the company's own records. */
function recast(furniture: FurnitureInput, materialOf: (id: number) => number, modelOf: (id: number) => number): FurnitureInput {
  return {
    ...furniture,
    parts: furniture.parts.map(part => ({ ...part, material_id: materialOf(part.material_id) })),
    accessories: furniture.accessories.map(item => ({ ...item, material_id: materialOf(item.material_id) })),
    decorations: furniture.decorations.map(item => ({ ...item, model_id: modelOf(item.model_id) })),
  }
}
