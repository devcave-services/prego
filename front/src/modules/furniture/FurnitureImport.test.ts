import type { FurnitureSources } from './FurnitureFile'
import type { FurnitureInput, Material, MaterialInput, SceneModel, SceneModelInput } from '@/types'
import { describe, expect, it } from 'vitest'
import { blankTexture } from '@/domain/material'
import { zip } from '@/lib/zip'
import { clone } from '@/stores'
import { furnitureExample } from '@/test/fixtures/catalog'
import { furnitureSeed } from '@/test/fixtures/furniture'
import { materialsSeed, MDF_FREIJO_18 } from '@/test/fixtures/materials'
import { FurnitureFile, materialIds } from './FurnitureFile'
import { FurnitureImport } from './FurnitureImport'

const TAPE = 13
const bytes = (text: string) => new TextEncoder().encode(text)
const plant: SceneModel = { id: 7, tenant_id: 1, name: 'Planta', source: 'upload', source_id: null, file: 'plantaDaPrimeiraEmpresa.glb', size_bytes: 14, width_mm: 400, height_mm: 900, depth_mm: 400, thumbnail: null, created_at: '', updated_at: '' }

/** The company the furniture leaves: its freijó has a photo and a tape. */
const sender = clone(materialsSeed).map(m => m.id === MDF_FREIJO_18
  ? { ...m, edge_band_mm: 1, edge_band_material_id: TAPE, texture: { ...blankTexture(), image: 'fotoDoFreijo.webp' } }
  : m)
const sources: FurnitureSources = {
  material: id => sender.find(m => m.id === id),
  model: id => (id === plant.id ? plant : undefined),
  texture: async image => bytes(`foto ${image}`),
  modelFile: async () => bytes('glb da planta!'),
}

const panel = (): FurnitureInput => ({
  ...clone(furnitureSeed[0]!),
  accessories: [],
  decorations: [{ uid: 'd1', model_id: plant.id, name: 'Planta', x_mm: 0, y_mm: 0, z_mm: 0, rotation_deg: 0, width_mm: 400, height_mm: 900, depth_mm: 400 }],
})

async function sent(furniture: FurnitureInput[], from = sources): Promise<FurnitureFile> {
  return FurnitureFile.open(new Blob([await FurnitureFile.pack(furniture, from)]))
}

/** The company it goes to, answering as the API would. */
class Company {
  readonly furniture: FurnitureInput[] = []
  readonly models: SceneModel[] = []
  readonly images: string[] = []
  /** How many more furniture are created before the API fails once. */
  failsAfter = Number.POSITIVE_INFINITY

  readonly materials: Material[]

  constructor(materials: Material[] = []) {
    this.materials = materials
  }

  receive(file: FurnitureFile): FurnitureImport {
    return new FurnitureImport(file, {
      materials: () => this.materials,
      models: () => this.models,
      createMaterial: async (input: MaterialInput) => this.materials.push({ ...input, id: 100 + this.materials.length, tenant_id: 2, created_at: '', updated_at: '' }),
      uploadTexture: async (image) => {
        this.images.push(`${image.type}: ${await image.text()}`)
        return `nova${this.images.length}.webp`
      },
      createModel: async ({ file: glb, ...input }: SceneModelInput) => this.models.push({ ...plant, ...input, id: 50, file: 'outroNome.glb', size_bytes: glb!.size }),
      createFurniture: async (input) => {
        if (this.failsAfter-- === 0)
          throw new Error('caiu')
        this.furniture.push(input)
        return { ...input, id: this.furniture.length, tenant_id: 2, created_at: '', updated_at: '' }
      },
    })
  }

  named(name: string): Material {
    return this.materials.find(m => m.name === name)!
  }
}

describe('furniture going to another company', () => {
  it('takes along its materials, their photos and tapes, and its 3D models', async () => {
    const company = new Company()
    const incoming = company.receive(await sent([panel()]))
    expect(incoming.newMaterials.map(m => m.name)).toEqual(['Fita de borda branca 22 mm', 'MDF Freijó 18 mm'])
    expect(incoming.newModels.map(m => m.name)).toEqual(['Planta'])

    await incoming.save()

    const freijo = company.named('MDF Freijó 18 mm')
    expect(freijo).toMatchObject({ unit_price: '419.90', stock_quantity: 0, edge_band_mm: 1, edge_band_material_id: company.named('Fita de borda branca 22 mm').id })
    expect(freijo.texture?.image).toBe('nova1.webp')
    expect(company.images).toEqual(['image/webp: foto fotoDoFreijo.webp'])

    const [arrived] = company.furniture
    const original = panel()
    expect(new Set(materialIds(arrived!))).toEqual(new Set([freijo.id]))
    expect(arrived!.decorations[0]!.model_id).toBe(50)
    expect(arrived!.parts.map(p => ({ ...p, material_id: 0 }))).toEqual(original.parts.map(p => ({ ...p, material_id: 0 })))
  })

  it('keeps hinges, joints and hardware', async () => {
    const wardrobe = furnitureExample('Armário 2 portas')
    const company = new Company()
    await company.receive(await sent([wardrobe])).save()

    const [arrived] = company.furniture
    expect(arrived!.mechanisms).toHaveLength(wardrobe.mechanisms.length)
    expect(arrived!.accessories.map(a => a.quantity)).toEqual(wardrobe.accessories.map(a => a.quantity))
    expect(materialIds(arrived!).every(id => company.materials.some(m => m.id === id))).toBe(true)
  })

  it('uses the materials the company already has, whatever it pays for them', async () => {
    const own = { ...clone(materialsSeed[MDF_FREIJO_18 - 1]!), id: 900, name: 'mdf freijo 18 mm', unit_price: '99.00', color: '#000000' }
    const company = new Company([own])
    const incoming = company.receive(await sent([panel()]))
    expect(incoming.newMaterials).toEqual([])

    await incoming.save()
    expect(company.materials).toEqual([own])
    expect(new Set(materialIds(company.furniture[0]!))).toEqual(new Set([900]))
  })

  it('does not take a sheet of another thickness for the same one', async () => {
    const thinner = { ...clone(materialsSeed[MDF_FREIJO_18 - 1]!), id: 900, thickness_mm: 15 }
    const incoming = new Company([thinner]).receive(await sent([panel()]))

    expect(incoming.newMaterials.map(m => m.thickness_mm)).toContain(18)
  })

  it('creates nothing twice when the same file comes again', async () => {
    const company = new Company()
    await company.receive(await sent([panel()])).save()
    const again = company.receive(await sent([panel()]))

    expect(again.newMaterials).toEqual([])
    expect(again.newModels).toEqual([])
  })

  it('goes on from where it stopped after a failure', async () => {
    const company = new Company()
    company.failsAfter = 1
    const incoming = company.receive(await sent([panel(), { ...panel(), name: 'Segundo' }, { ...panel(), name: 'Terceiro' }]))
    await expect(incoming.save()).rejects.toThrow('caiu')

    const saved = await incoming.save()
    expect(company.furniture.map(f => f.name)).toEqual(['Painel de TV', 'Segundo', 'Terceiro'])
    expect(saved).toHaveLength(3)
    expect(company.materials).toHaveLength(2)
  })
})

describe('the furniture file', () => {
  it('says which photo could not be read, instead of leaving it out', async () => {
    const broken = { ...sources, texture: async () => Promise.reject(new Error('Sem conexão.')) }

    await expect(FurnitureFile.pack([panel()], broken)).rejects.toThrow('Não foi possível ler a foto de "MDF Freijó 18 mm". Sem conexão.')
  })

  it('refuses what is not a furniture file, and what is missing something', async () => {
    const open = (content: BlobPart) => FurnitureFile.open(new Blob([content]))
    const manifest = (content: object) => zip(new Map([['moveis.json', bytes(JSON.stringify({ format: 'martellus-moveis', version: 1, furniture: [], materials: [], models: [], ...content }))]]))

    await expect(open('nome;preço')).rejects.toThrow('Este não é um arquivo de móveis do Martellus.')
    await expect(open(await zip(new Map([['foto.png', bytes('x')]])))).rejects.toThrow('Este não é um arquivo de móveis do Martellus.')
    await expect(open(await manifest({ furniture: [{ name: 'Sem peças' }] }))).rejects.toThrow('Este não é um arquivo de móveis do Martellus.')
    await expect(open(await manifest({ version: 2 }))).rejects.toThrow('versão mais nova')
    await expect(open(await manifest({ furniture: [panel()] }))).rejects.toThrow('incompleto')
  })
})
