import type { LoadedModel } from './models'
import * as THREE from 'three'
import { clone as cloneModel } from 'three/addons/utils/SkeletonUtils.js'
import type { Furniture, FurnitureInput, Material } from '@/types'
import { isTextured } from '@/domain/material'
import { makePart } from '@/lib/parts'
import { disposeObject } from './dispose'
import { createEnvironment } from './environment'
import { appearanceKey, buildFurnitureGroup, decorationsKey } from './furniture'
import { models } from './models'
import { surfaces } from './surfaces'

const WIDTH = 480
const HEIGHT = 360

let renderer: THREE.WebGLRenderer | null = null
let environment: THREE.DataTexture | null = null
const cache = new Map<string, string>()

/**
 * Renders a furniture preview to a data URL with one shared offscreen renderer,
 * so a grid of cards doesn't need one WebGL context each. Reading it in a
 * computed draws it again when the textures it was missing arrive.
 */
export function furnitureThumbnail(furniture: Furniture, materials: Map<number, Material>, padding = 1.15): string {
  void surfaces.revision.value
  void models.revision.value
  const pending = furniture.parts.some(part => isPending(materials.get(part.material_id)))
  const key = `${furniture.id}:${furniture.updated_at}:${pending}:${appearanceKey(furniture.parts, materials)}:${decorationsKey(furniture)}`
  const cached = cache.get(key)
  if (cached)
    return cached

  const url = picture(buildFurnitureGroup(furniture, materials, { centered: true }), padding).toDataURL('image/png')
  cache.set(key, url)

  return url
}

/** A picture of a module; the same parts always share one, whichever module they're of. */
export function moduleThumbnail(module: Omit<FurnitureInput, 'category'>, materials: Map<number, Material>): string {
  const version = JSON.stringify(module.parts.map(p => [p.x_mm, p.y_mm, p.z_mm, p.width_mm, p.height_mm, p.depth_mm, p.rotation, p.cuts]))

  // Below zero, it never takes the picture of a furniture...
  return furnitureThumbnail({ ...module, category: 'other', id: -2, tenant_id: 0, created_at: '', updated_at: version }, materials)
}

/** A small picture of an imported model, to keep with it. */
export function modelPicture(model: LoadedModel): string {
  const group = new THREE.Group()
  group.scale.copy(model.size)
  group.add(cloneModel(model.template))

  return picture(group, 1.05).toDataURL('image/webp', 0.8)
}

/** Draws the object in the shared renderer, then frees it. The canvas is only good until the next picture. */
function picture(object: THREE.Object3D, padding: number): HTMLCanvasElement {
  renderer ??= createRenderer()

  const scene = new THREE.Scene()
  environment ??= createEnvironment('studio')
  scene.environment = environment
  scene.environmentIntensity = 0.55
  const sun = new THREE.DirectionalLight(0xFFFFFF, 1.2)
  sun.position.set(3, 6, 5)
  scene.add(sun, object)

  const box = new THREE.Box3().setFromObject(object)
  const center = box.getCenter(new THREE.Vector3())
  const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 1e-4)
  const distance = (radius * padding) / Math.sin(THREE.MathUtils.degToRad(35 / 2))
  // Imported models come in any unit, so the light and the clipping follow their size...
  const camera = new THREE.PerspectiveCamera(35, WIDTH / HEIGHT, distance / 100, distance * 10)
  camera.position.copy(center).add(new THREE.Vector3(0.75, 0.55, 1.1).normalize().multiplyScalar(distance))
  camera.lookAt(center)

  renderer.render(scene, camera)
  disposeObject(scene)

  return renderer.domElement
}

/** Whether the material's images are still on their way. */
function isPending(material: Pick<Material, 'texture'> | undefined): boolean {
  return isTextured(material?.texture) && !surfaces.peek(material.texture)
}

const SAMPLE_PARTS = [
  { uid: 'board', width_mm: 520, height_mm: 380, depth_mm: 18, x_mm: 0, y_mm: 0, z_mm: 0 },
  { uid: 'block', width_mm: 170, height_mm: 130, depth_mm: 170, x_mm: 330, y_mm: 0, z_mm: 90 },
]

/** A board and a block of the material, as it will look in the furniture. */
export function materialPreview(material: Material): string {
  void surfaces.revision.value
  const parts = SAMPLE_PARTS.map(part => makePart({ ...part, name: '', material_id: material.id }))

  return furnitureThumbnail(
    { id: -1, updated_at: '', parts, width_mm: 520, depth_mm: 260 } as unknown as Furniture,
    new Map([[material.id, material]]),
    0.85,
  )
}

function createRenderer(): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  r.setPixelRatio(1)
  r.setSize(WIDTH, HEIGHT, false)
  r.setClearColor(0x000000, 0)

  return r
}
