import type { FileResolver } from './glb'
import * as THREE from 'three'
import { disposeObject } from '../dispose'
import { isGlb, packGltf } from './glb'

type Bytes = Uint8Array<ArrayBuffer>

/** Formats that hold a model; the others only come along (textures, .bin, .mtl). */
export const MODEL_EXTENSIONS = ['glb', 'gltf', 'obj', 'fbx', 'stl'] as const
type ModelExtension = typeof MODEL_EXTENSIONS[number]

export const ACCEPTED_FILES = ['.zip', ...MODEL_EXTENSIONS.map(e => `.${e}`), '.bin', '.mtl', 'image/*'].join(',')
const MAX_BYTES = 400 * 1024 * 1024

/** A model as one GLB, and what its format says about it. */
export interface ConvertedModel {
  glb: Bytes
  /** Textures the model names but that weren't sent. */
  missing: string[]
  /** glTF is always in metres with Y up; the other formats leave it to whoever exported them. */
  metres: boolean
  /** STL files usually come from CAD, where Z points up. */
  zUp: boolean
}

/** The files a user picked or a ZIP held, one or more of them models. */
export class ModelBundle {
  private readonly files: Map<string, Bytes>

  constructor(files: Map<string, Bytes>) {
    this.files = files
  }

  static async from(picked: File[]): Promise<ModelBundle> {
    if (picked.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES)
      throw new Error('Os arquivos somam mais de 400 MB.')

    const files = new Map<string, Bytes>()
    for (const file of picked) {
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (extensionOf(file.name) !== 'zip') {
        files.set(file.name, bytes)
        continue
      }
      for (const [path, content] of await unzip(bytes))
        files.set(path, content)
    }

    return new ModelBundle(files)
  }

  /** Paths of the models inside, best formats first: kits usually bring the same model in several. */
  get models(): string[] {
    const rank = (path: string) => MODEL_EXTENSIONS.indexOf(extensionOf(path) as ModelExtension)
    const all = [...this.files.keys()].filter(path => rank(path) >= 0)
    const best = Math.min(...all.map(rank))

    return all.filter(path => rank(path) === best).sort((a, b) => a.localeCompare(b))
  }

  async convert(path: string): Promise<ConvertedModel> {
    const bytes = this.files.get(path)
    if (!bytes)
      throw new Error('O arquivo do modelo não foi encontrado.')

    switch (extensionOf(path)) {
      case 'glb':
        if (!isGlb(bytes))
          throw new Error('O arquivo não é um GLB válido.')
        return { glb: bytes, missing: [], metres: true, zUp: false }
      case 'gltf': {
        const packed = await packGltf(JSON.parse(new TextDecoder().decode(bytes)), this.resolver(path))
        return { ...packed, metres: true, zUp: false }
      }
      default:
        return this.export(path, bytes)
    }
  }

  /** Files are looked up from the model's folder, then by name alone: exporters often keep the author's own paths. */
  private find(path: string, uri: string): Bytes | null {
    const folder = path.split('/').slice(0, -1)
    const steps = [...folder]
    for (const step of uri.replaceAll('\\', '/').split('/')) {
      if (step === '..')
        steps.pop()
      else if (step && step !== '.')
        steps.push(step)
    }
    const exact = this.files.get(steps.join('/'))
    if (exact)
      return exact

    const name = steps.at(-1)?.toLowerCase()
    const alike = [...this.files.keys()].find(key => key.split('/').at(-1)!.toLowerCase() === name)

    return alike ? this.files.get(alike)! : null
  }

  private resolver(path: string): FileResolver {
    return async uri => this.find(path, uri)
  }

  /** Reads formats three.js knows and writes them as GLB. */
  private async export(path: string, bytes: Bytes): Promise<ConvertedModel> {
    const textures = new TextureFiles(uri => this.find(path, uri))
    try {
      const object = await this.parse(path, bytes, textures.manager)
      await textures.settled()
      standardize(object)
      const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
      const glb = await new GLTFExporter().parseAsync(object, { binary: true, onlyVisible: true, maxTextureSize: 2048 }) as ArrayBuffer
      disposeObject(object)

      return { glb: new Uint8Array(glb), missing: textures.missing, metres: false, zUp: extensionOf(path) === 'stl' }
    }
    finally {
      textures.dispose()
    }
  }

  private async parse(path: string, bytes: Bytes, manager: THREE.LoadingManager): Promise<THREE.Object3D> {
    const buffer = bytes.slice().buffer
    switch (extensionOf(path)) {
      case 'fbx': {
        const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js')
        return new FBXLoader(manager).parse(buffer, '')
      }
      case 'stl': {
        const { STLLoader } = await import('three/addons/loaders/STLLoader.js')
        return new THREE.Mesh(new STLLoader(manager).parse(buffer), new THREE.MeshStandardMaterial({ color: '#c9c9cc', roughness: 0.6 }))
      }
      default: {
        const [{ OBJLoader }, { MTLLoader }] = await Promise.all([import('three/addons/loaders/OBJLoader.js'), import('three/addons/loaders/MTLLoader.js')])
        const text = new TextDecoder().decode(bytes)
        const loader = new OBJLoader(manager)
        const library = text.match(/^mtllib\s+(\S.*)$/m)?.[1]?.trim()
        const mtl = library && this.find(path, library)
        if (mtl) {
          const materials = new MTLLoader(manager).parse(new TextDecoder().decode(mtl), '')
          materials.preload()
          loader.setMaterials(materials)
        }
        return loader.parse(text)
      }
    }
  }
}

/** Serves the textures of a model from the files that came with it, never from the network. */
class TextureFiles {
  readonly manager = new THREE.LoadingManager()
  readonly missing: string[] = []
  private readonly urls: string[] = []
  private loading = false
  private done: () => void = () => {}

  constructor(find: (uri: string) => Uint8Array<ArrayBuffer> | null) {
    this.manager.setURLModifier((uri) => {
      if (uri.startsWith('blob:') || uri.startsWith('data:'))
        return uri
      const bytes = find(uri)
      if (!bytes)
        this.missing.push(uri.replaceAll('\\', '/').split('/').at(-1)!)
      const url = bytes ? URL.createObjectURL(new Blob([bytes])) : BLANK
      if (bytes)
        this.urls.push(url)

      return url
    })
    this.manager.onStart = () => (this.loading = true)
    this.manager.onLoad = () => {
      this.loading = false
      this.done()
    }
  }

  settled(): Promise<void> {
    return this.loading ? new Promise(resolve => (this.done = resolve)) : Promise.resolve()
  }

  dispose() {
    this.urls.forEach(url => URL.revokeObjectURL(url))
  }
}

const BLANK = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII='

/** GLB only knows physical materials; OBJ and FBX bring older kinds. */
function standardize(root: THREE.Object3D) {
  const converted = new Map<THREE.Material, THREE.Material>()
  const convert = (material: THREE.Material) => {
    if (material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshBasicMaterial)
      return material
    let next = converted.get(material)
    if (!next) {
      const { color, map, normalMap, emissive, emissiveMap } = material as THREE.MeshPhongMaterial
      const { name, side, opacity, transparent, alphaTest, vertexColors } = material
      next = new THREE.MeshStandardMaterial({ name, side, opacity, transparent, alphaTest, vertexColors, color, map, normalMap, emissive, emissiveMap, roughness: 0.65, metalness: 0 })
      converted.set(material, next)
    }
    return next
  }

  root.traverse((object) => {
    if (object instanceof THREE.Mesh)
      object.material = Array.isArray(object.material) ? object.material.map(convert) : convert(object.material)
  })
}

async function unzip(bytes: Bytes): Promise<Array<[string, Bytes]>> {
  const { unzipSync } = await import('three/addons/libs/fflate.module.js')
  let total = 0
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(bytes, {
      // A small ZIP can unpack into something enormous...
      filter: (entry: { name: string, originalSize: number }) => {
        if (entry.name.endsWith('/') || entry.name.startsWith('__MACOSX/'))
          return false
        total += entry.originalSize
        if (total > MAX_BYTES)
          throw new Error('grande')
        return true
      },
    })
  }
  catch {
    throw new Error(total > MAX_BYTES ? 'O ZIP tem mais de 400 MB descompactado.' : 'Não foi possível abrir o ZIP.')
  }

  return Object.entries(entries).map(([path, content]) => [path, new Uint8Array(content)])
}

export function extensionOf(path: string): string {
  return path.split('.').pop()!.toLowerCase()
}
