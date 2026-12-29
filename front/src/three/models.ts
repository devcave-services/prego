import type { SceneObject } from '@/types'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import * as THREE from 'three'
import { clone as cloneModel } from 'three/addons/utils/SkeletonUtils.js'
import { shallowRef } from 'vue'
import { api } from '@/api'
import { useSceneModelsStore } from '@/stores'
import { disposeObject } from './dispose'
import { SELECTED } from './theme'
import { degToRad, mm } from './units'

/** A model ready to draw: one unit wide, high and deep, standing on y = 0 and centred on it. */
export interface LoadedModel {
  template: THREE.Object3D
  /** Its size in the units of the file (metres, for a well made glTF). */
  size: THREE.Vector3
}

let gltfLoader: Promise<GLTFLoader> | null = null

function loader(): Promise<GLTFLoader> {
  gltfLoader ??= (async () => {
    const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }, js, wasm] = await Promise.all([
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/loaders/DRACOLoader.js'),
      import('three/addons/libs/meshopt_decoder.module.js'),
      import('three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url'),
      import('three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url'),
    ])
    const draco = new DRACOLoader()
    draco.setDecoderPath({ js: js.default, wasm: wasm.default } as unknown as string)

    return new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder)
  })()

  return gltfLoader
}

/** Reads a GLB into something that can be drawn many times. */
export async function parseModel(glb: ArrayBuffer): Promise<LoadedModel> {
  const { scene } = await (await loader()).parseAsync(glb, '')
  const extras: THREE.Object3D[] = []

  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) {
      // Lamps and cameras of whoever made it, and loose lines and points...
      if (object instanceof THREE.Light || object instanceof THREE.Camera || object instanceof THREE.Line || object instanceof THREE.Points)
        extras.push(object)
      return
    }
    object.castShadow = true
    object.receiveShadow = true
    object.userData.sceneModel = true
    object.geometry.userData.shared = true
    for (const material of Array.isArray(object.material) ? object.material : [object.material])
      material.userData.shared = true
  })
  extras.forEach(object => object.removeFromParent())

  scene.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(scene, true)
  if (box.isEmpty())
    throw new Error('O modelo não tem nenhuma malha para mostrar.')

  const size = box.getSize(new THREE.Vector3()).clampScalar(1e-6, Number.POSITIVE_INFINITY)
  const centre = box.getCenter(new THREE.Vector3())
  const template = new THREE.Group()
  const inner = new THREE.Group()
  inner.position.set(-centre.x, -box.min.y, -centre.z)
  inner.add(scene)
  template.scale.set(1 / size.x, 1 / size.y, 1 / size.z)
  template.add(inner)

  return { template, size }
}

/** Loads each imported model once, on first use, and hands out copies that share its meshes and images. */
export class ModelLibrary {
  /** Changes when a model finishes loading, so what was drawn without it knows to draw again. */
  readonly revision = shallowRef(0)

  private readonly loading = new Map<string, Promise<LoadedModel | null>>()
  private readonly ready = new Map<string, LoadedModel | null>()

  peek(id: number): LoadedModel | null {
    return this.ready.get(this.urlOf(id) ?? '') ?? null
  }

  /** Resolves with null when the model can't be loaded: a box stands in for it. */
  load(id: number): Promise<LoadedModel | null> {
    const url = this.urlOf(id)
    if (!url)
      return Promise.resolve(null)

    let pending = this.loading.get(url)
    if (!pending) {
      pending = fetch(url)
        .then(response => response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status))))
        .then(parseModel)
        .catch(() => null)
        .then((model) => {
          this.ready.set(url, model)
          this.revision.value++

          return model
        })
      this.loading.set(url, pending)
    }

    return pending
  }

  /** Loads the models of all these objects. */
  async loadAll(objects: Iterable<Pick<SceneObject, 'model_id'>>): Promise<void> {
    await Promise.all([...new Set([...objects].map(o => o.model_id))].map(id => this.load(id)))
  }

  private urlOf(id: number): string | null {
    const model = useSceneModelsStore().find(id)
    return model ? api.sceneModels.fileUrl(model.file) : null
  }
}

export const models = new ModelLibrary()

/** Edges of the unit box a model fills. */
const boxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0))
const placeholderMaterial = new THREE.LineBasicMaterial({ color: '#a1a1aa' })
const outlineMaterial = new THREE.LineBasicMaterial({ color: SELECTED })
for (const resource of [boxEdges, placeholderMaterial, outlineMaterial])
  resource.userData = { shared: true }

/** The copies of the models in a scene, by the object they stand for (`userData.objectUid`). */
export function syncSceneObjects(group: THREE.Object3D, objects: readonly SceneObject[], selectedUid: string | null = null) {
  const existing = new Map<string, THREE.Object3D>(group.children.map(child => [child.userData.objectUid, child]))

  for (const object of objects) {
    let node = existing.get(object.uid)
    existing.delete(object.uid)
    if (!node) {
      node = new THREE.Group()
      node.userData.objectUid = object.uid
      group.add(node)
    }
    updateObject(node, object, object.uid === selectedUid)
  }

  for (const stale of existing.values()) {
    group.remove(stale)
    disposeObject(stale)
  }
}

function updateObject(node: THREE.Object3D, object: SceneObject, selected: boolean) {
  const model = models.peek(object.model_id)
  if (!model)
    void models.load(object.model_id)

  let body = node.children[0]
  const shows = model?.template.uuid ?? 'box'
  if (!body || body.userData.shows !== shows) {
    node.clear()
    body = new THREE.Group()
    body.userData.shows = shows
    body.add(model ? cloneModel(model.template) : new THREE.LineSegments(boxEdges, placeholderMaterial), new THREE.LineSegments(boxEdges, outlineMaterial))
    node.add(body)
  }

  body.scale.set(mm(object.width_mm), mm(object.height_mm), mm(object.depth_mm))
  body.children[1]!.visible = selected
  node.position.set(mm(object.x_mm), mm(object.y_mm), mm(object.z_mm))
  node.rotation.set(0, degToRad(object.rotation_deg), 0)
  node.scale.set(1, 1, 1)
}

/** The object drawn at or around `object`, if any. */
export function objectUidOf(object: THREE.Object3D | null | undefined): string | null {
  for (let node = object ?? null; node; node = node.parent) {
    if (node.userData.objectUid)
      return node.userData.objectUid
  }

  return null
}
