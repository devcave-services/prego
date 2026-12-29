import type { ConvertedModel } from './ModelBundle'
import type { LoadedModel } from '../models'
import type { LibraryFiles, LibraryModel, SceneModelInput } from '@/types'
import * as THREE from 'three'
import { parseModel } from '../models'
import { modelPicture } from '../thumbnail'
import { packGltf, rotateGlb } from './glb'
import { OBJECT_LIMITS } from '@/domain/scene'
import { clamp, round } from '@/lib/numbers'

/** The largest file the API keeps. */
export const MAX_GLB_BYTES = 60 * 1024 * 1024

export const UNITS = [
  { value: 'm', label: 'metros', mm: 1000 },
  { value: 'cm', label: 'cm', mm: 10 },
  { value: 'mm', label: 'mm', mm: 1 },
  { value: 'in', label: 'polegadas', mm: 25.4 },
] as const

/** Millimetres per unit of the file: the first unit that makes it the size of something found in a house. */
export function guessUnit(largest: number): number {
  const fits = (min: number, max: number) => UNITS.find(unit => largest * unit.mm >= min && largest * unit.mm <= max)?.mm

  return fits(150, 4000) ?? fits(10, 20000) ?? 1000 / largest
}

/** A model about to be imported: it can still be turned upright and given another size. */
export class ModelImport {
  readonly loaded: LoadedModel
  readonly missing: string[]
  readonly picture: string
  private readonly glb: Uint8Array<ArrayBuffer>

  private constructor(glb: Uint8Array<ArrayBuffer>, loaded: LoadedModel, missing: string[]) {
    this.glb = glb
    this.loaded = loaded
    this.missing = missing
    this.picture = modelPicture(loaded)
  }

  static async prepare({ glb, missing, zUp }: Pick<ConvertedModel, 'glb' | 'missing' | 'zUp'>): Promise<ModelImport> {
    const upright = zUp ? rotateGlb(glb, quarterTurn('x', -1)) : glb
    if (upright.length > MAX_GLB_BYTES)
      throw new Error(`O modelo tem ${Math.round(upright.length / 1024 / 1024)} MB; o limite é 60 MB. Baixe uma versão com texturas menores (1K ou 2K).`)

    return new ModelImport(upright, await parseModel(upright.slice().buffer), missing)
  }

  /** Width, height and depth in the units of the file. */
  get size(): [number, number, number] {
    return this.loaded.size.toArray()
  }

  turned(axis: 'x' | 'y' | 'z'): Promise<ModelImport> {
    return ModelImport.prepare({ glb: rotateGlb(this.glb, quarterTurn(axis, 1)), missing: this.missing, zUp: false })
  }

  /** What the API keeps, with every unit of the file worth `mmPerUnit`. */
  toInput(name: string, mmPerUnit: number, origin: Pick<SceneModelInput, 'source' | 'source_id'> = {}): SceneModelInput {
    const [width_mm, height_mm, depth_mm] = this.size.map(v => clamp(round(v * mmPerUnit), OBJECT_LIMITS.minSize, OBJECT_LIMITS.maxSize)) as [number, number, number]

    return { name, ...origin, width_mm, height_mm, depth_mm, thumbnail: this.picture, file: new Blob([this.glb], { type: 'model/gltf-binary' }) }
  }
}

/** Downloads a Poly Haven model, straight from its servers, and packs it in one file. */
export async function importFromLibrary(model: LibraryModel, files: LibraryFiles): Promise<SceneModelInput> {
  if (files.size_bytes > MAX_GLB_BYTES)
    throw new Error('Este modelo é grande demais para importar.')

  const { glb, missing } = await packGltf(await (await download(files.url)).json(), async (uri) => {
    const url = files.include[uri]
    return url ? new Uint8Array(await (await download(url)).arrayBuffer()) : null
  })
  const ready = await ModelImport.prepare({ glb, missing, zUp: false })

  return ready.toInput(model.name, 1000, { source: 'poly_haven', source_id: model.id })
}

async function download(url: string): Promise<Response> {
  const response = await fetch(url, { referrerPolicy: 'no-referrer' })
  if (!response.ok)
    throw new Error('A Poly Haven não respondeu. Tente de novo em instantes.')

  return response
}

function quarterTurn(axis: 'x' | 'y' | 'z', turns: number): [number, number, number, number] {
  const about = new THREE.Vector3(Number(axis === 'x'), Number(axis === 'y'), Number(axis === 'z'))
  return new THREE.Quaternion().setFromAxisAngle(about, (turns * Math.PI) / 2).toArray() as [number, number, number, number]
}
