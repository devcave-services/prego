import type { Bytes } from '@/lib/zip'
import type { FurnitureInput, Material, MaterialInput, SceneModel } from '@/types'
import { ApiError } from '@/api'
import { toFurnitureInput } from '@/domain/furniture'
import { MAX_BYTES, unzip, zip } from '@/lib/zip'

export const FURNITURE_EXTENSION = '.martellus'
const FORMAT = 'martellus-moveis'
const VERSION = 1
const MANIFEST = 'moveis.json'
const NOT_OURS = 'Este não é um arquivo de móveis do Martellus.'

/** A material as it goes in the file. Its id only tells what is made of it. */
export type PackedMaterial = MaterialInput & { id: number }
export type PackedModel = Omit<SceneModel, 'tenant_id' | 'created_at' | 'updated_at'>

interface Manifest {
  format: typeof FORMAT
  version: number
  furniture: FurnitureInput[]
  materials: PackedMaterial[]
  models: PackedModel[]
}

/** The company's records, and the files kept with them. */
export interface FurnitureSources {
  material: (id: number) => Material | undefined
  model: (id: number) => SceneModel | undefined
  texture: (image: string) => Promise<Bytes>
  modelFile: (file: string) => Promise<Bytes>
}

/**
 * Furniture on its way to another company or another Martellus: a ZIP with the
 * furniture and all it depends on, which are its materials (with the pictures
 * they're drawn with) and its 3D models.
 */
export class FurnitureFile {
  readonly furniture: FurnitureInput[]
  readonly materials: PackedMaterial[]
  readonly models: PackedModel[]
  private readonly files: Map<string, Bytes>

  private constructor({ furniture, materials, models }: Pick<Manifest, 'furniture' | 'materials' | 'models'>, files: Map<string, Bytes>) {
    this.furniture = furniture
    this.materials = materials
    this.models = models
    this.files = files
  }

  static async pack(furniture: FurnitureInput[], sources: FurnitureSources): Promise<Bytes> {
    const inputs = furniture.map(f => ({ ...toFurnitureInput(f), name: f.name.trim() || 'Móvel' }))
    const used = inputs.flatMap(materialIds).map(id => known(sources.material(id), 'Um material do móvel'))
    // The tape of a sheet is another material...
    const tapes = used.flatMap(m => (m.edge_band_material_id && sources.material(m.edge_band_material_id)) || [])
    const materials = unique([...used, ...tapes]).map(packedMaterial)
    const models = unique(inputs.flatMap(f => f.decorations).map(d => known(sources.model(d.model_id), `O modelo 3D "${d.name}"`))).map(packedModel)

    const files = new Map<string, Bytes>()
    for (const { name, texture } of materials) {
      if (texture?.image)
        files.set(texturePath(texture.image), await fetched(`a foto de "${name}"`, sources.texture(texture.image)))
    }
    for (const { name, file } of models)
      files.set(modelPath(file), await fetched(`o modelo 3D "${name}"`, sources.modelFile(file)))
    if ([...files.values()].reduce((sum, file) => sum + file.length, 0) > MAX_BYTES)
      throw new Error('As fotos e os modelos 3D somam mais de 400 MB. Exporte menos móveis de cada vez.')

    const manifest: Manifest = { format: FORMAT, version: VERSION, furniture: inputs, materials, models }
    files.set(MANIFEST, new TextEncoder().encode(JSON.stringify(manifest)))

    return zip(files)
  }

  static async open(content: Blob): Promise<FurnitureFile> {
    const bytes = new Uint8Array(await content.arrayBuffer())
    // Every ZIP starts with these...
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4B)
      throw new Error(NOT_OURS)

    const files = new Map(await unzip(bytes))
    const file = new FurnitureFile(readManifest(files.get(MANIFEST)), files)
    if (!file.isComplete)
      throw new Error('O arquivo está incompleto. Exporte os móveis de novo.')

    return file
  }

  texture(image: string): Blob {
    const extension = image.split('.').pop()!

    return new Blob([this.files.get(texturePath(image))!], { type: `image/${extension === 'jpg' ? 'jpeg' : extension}` })
  }

  model(file: string): Blob {
    return new Blob([this.files.get(modelPath(file))!], { type: 'model/gltf-binary' })
  }

  /** Whether all that is named in it is there. */
  private get isComplete(): boolean {
    const materials = new Set(this.materials.map(m => m.id))
    const models = new Set(this.models.map(m => m.id))

    return this.furniture.every(f => materialIds(f).every(id => materials.has(id)) && f.decorations.every(d => models.has(d.model_id)))
      && this.materials.every(m => !m.texture?.image || this.files.has(texturePath(m.texture.image)))
      && this.models.every(m => this.files.has(modelPath(m.file)))
  }
}

/** Of what the furniture is made: its parts and the hardware listed with it. */
export function materialIds(furniture: FurnitureInput): number[] {
  return [...furniture.parts, ...furniture.accessories].map(item => item.material_id)
}

const texturePath = (image: string) => `texturas/${image}`
const modelPath = (file: string) => `modelos/${file}`

/** Whoever gets the file doesn't get the stock along. */
function packedMaterial({ tenant_id: _t, created_at: _c, updated_at: _u, ...material }: Material): PackedMaterial {
  return { ...material, stock_quantity: 0 }
}

function packedModel({ tenant_id: _t, created_at: _c, updated_at: _u, ...model }: SceneModel): PackedModel {
  return model
}

function unique<T extends { id: number }>(records: T[]): T[] {
  return [...new Map(records.map(record => [record.id, record])).values()]
}

function known<T>(record: T | undefined, what: string): T {
  if (!record)
    throw new Error(`${what} não existe mais.`)

  return record
}

async function fetched(what: string, file: Promise<Bytes>): Promise<Bytes> {
  try {
    return await file
  }
  catch (error) {
    const { isNotFound, message } = ApiError.from(error)
    throw new Error(`Não foi possível ler ${what}. ${isNotFound ? 'O arquivo não existe mais.' : message}`)
  }
}

function readManifest(bytes: Bytes | undefined): Manifest {
  let manifest: Manifest
  try {
    manifest = JSON.parse(new TextDecoder().decode(bytes)) as Manifest
    if (manifest.format !== FORMAT || !Array.isArray(manifest.materials) || !Array.isArray(manifest.models))
      throw new Error(NOT_OURS)
  }
  catch {
    throw new Error(NOT_OURS)
  }
  if (manifest.version > VERSION)
    throw new Error('Este arquivo foi feito por uma versão mais nova do Martellus.')

  try {
    return { ...manifest, furniture: manifest.furniture.map(toFurnitureInput) }
  }
  catch {
    throw new Error(NOT_OURS)
  }
}
