import type { FloorPlan, Rect } from '@/domain/house'
import type { Furniture, FurniturePart, HouseLight, Material, SceneObject } from '@/types'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { isTextured, MaterialSpec, textureWidth } from '@/domain/material'
import { buildFurnitureGroup } from '../furniture'
import { DEFAULT_CEILING_MM } from '@/domain/house'
import { buildRooms } from '../house'
import { buildFixture, lightSources } from '../lights'
import { models, syncSceneObjects } from '../models'
import { surfaces } from '../surfaces'
import { LIGHT_PALETTE } from '../theme'
import { degToRad, mm } from '../units'
import { mapBox } from '../uv'

/** A place to look from. */
export interface RenderView {
  id: string
  label: string
  position: THREE.Vector3
  target: THREE.Vector3
  fov: number
}

/** What a picture is of: the objects, where to look at them from, and whether they need a studio around them. */
export interface RenderContent {
  root: THREE.Group
  views: RenderView[]
  /** Furniture alone gets a floor and a wall; a house has its own. */
  studio: boolean
  /** The lamps of a house, brightest first, and a switch for how they look; none when it has none. */
  lamps?: { sources: THREE.Light[], glow: (on: boolean) => void }
}

const EDGE_RADIUS = 0.0008
const FRONT_VIEWS: Array<[id: string, label: string, from: [number, number, number], fov: number]> = [
  ['perspective', 'Perspectiva', [0.75, 0.42, 1.15], 32],
  ['front', 'Frente', [0, 0.12, 1], 28],
  ['left', 'Outro lado', [-0.8, 0.35, 1.05], 32],
  ['top', 'De cima', [0.45, 1.1, 0.95], 32],
]

type FurnitureShape = Pick<Furniture, 'parts' | 'width_mm' | 'depth_mm' | 'decorations'>

/** Everything a picture needs must be there when it starts: there's no second chance once light is being traced. */
async function loadSurfaces(furniture: FurnitureShape[], materials: Map<number, Material>) {
  const used = new Set(furniture.flatMap(item => item.parts.map(part => part.material_id)))
  await Promise.all([
    ...[...used].map(id => materials.get(id)?.texture).filter(isTextured).map(texture => surfaces.load(texture)),
    models.loadAll(furniture.flatMap(item => item.decorations ?? [])),
  ])
}

export async function furnitureContent(furniture: FurnitureShape, materials: Map<number, Material>): Promise<RenderContent> {
  await loadSurfaces([furniture], materials)
  const root = new THREE.Group()
  root.add(buildFurnitureGroup(furniture, materials, { centered: true }))
  polish(root, materials)
  const box = new THREE.Box3().setFromObject(root)

  return { root, studio: true, views: FRONT_VIEWS.map(([id, label, from, fov]) => frame(id, label, box, from, fov, 1.12)) }
}

export async function houseContent(plan: FloorPlan, furniture: Map<number, Furniture>, materials: Map<number, Material>, lights: HouseLight[], objects: SceneObject[], fullWalls: boolean): Promise<RenderContent> {
  const placed = plan.placed.filter(item => furniture.has(item.placement.furniture_id))
  await Promise.all([
    loadSurfaces(placed.map(item => furniture.get(item.placement.furniture_id)!), materials),
    models.loadAll(objects),
    ...plan.rooms.map(room => room.floor_texture && surfaces.preset(room.floor_texture)),
  ])

  const root = new THREE.Group()
  root.add(buildRooms(plan, { mode: '3d', palette: { ...LIGHT_PALETTE, wall: '#f1efea' }, fullWalls }))
  for (const item of placed) {
    const group = buildFurnitureGroup(furniture.get(item.placement.furniture_id)!, materials, { centered: true })
    group.position.set(mm(item.placement.x_mm), mm(item.bottom), mm(item.placement.z_mm))
    group.rotation.y = degToRad(item.placement.rotation_deg)
    root.add(group)
  }
  const decoration = new THREE.Group()
  syncSceneObjects(decoration, objects)
  root.add(decoration)
  if (fullWalls)
    root.add(...plan.rooms.map(room => ceilingOf(plan.innerRect(room), room.height_mm)))
  const fixtures = lights.map(light => buildFixture(light, { flat: false, lit: true, ceiling: plan.roomAt({ x: light.x_mm, z: light.z_mm })?.height_mm ?? DEFAULT_CEILING_MM }))
  root.add(...fixtures)
  polish(root, materials)

  const box = new THREE.Box3().setFromObject(root)
  const sources = lightSources(lights)
  if (sources.length)
    root.add(...sources)
  const views = [
    frame('overview', 'Visão geral', box, [0.55, 0.95, 1.05], 35, 0.78),
    frame('above', 'De cima', box, [0.02, 1.3, 0.25], 35, 0.85),
  ]
  for (const room of plan.rooms) {
    // From inside, at eye height, in one corner looking at the opposite one...
    const inner = plan.innerRect(room)
    const at = (x: number, y: number, z: number) => new THREE.Vector3(
      mm(inner.minX + (inner.maxX - inner.minX) * x),
      mm(y),
      mm(inner.minZ + (inner.maxZ - inner.minZ) * z),
    )
    views.push({ id: room.uid, label: `Dentro: ${room.name}`, position: at(0.93, 1550, 0.95), target: at(0.25, 950, 0.2), fov: 65 })
  }

  return { root, views, studio: false, lamps: sources.length ? { sources, glow: on => glow(fixtures, on) } : undefined }
}

/** Seen only from inside: from above, the picture (and the daylight) goes through it. */
function ceilingOf(inner: Rect, height: number): THREE.Mesh {
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(mm(inner.maxX - inner.minX), mm(inner.maxZ - inner.minZ)),
    new THREE.MeshStandardMaterial({ color: '#f6f5f2', roughness: 0.95 }),
  )
  ceiling.rotation.x = Math.PI / 2
  ceiling.position.set(mm((inner.minX + inner.maxX) / 2), mm(height), mm((inner.minZ + inner.maxZ) / 2))

  return ceiling
}

/** Lights up or puts out the lamps' own surfaces. */
function glow(fixtures: THREE.Object3D[], on: boolean) {
  for (const fixture of fixtures) {
    fixture.traverse((object) => {
      const material = object instanceof THREE.Mesh ? object.material as THREE.MeshStandardMaterial : null
      if (!material?.emissive)
        return
      material.userData.emissiveIntensity ??= material.emissiveIntensity
      material.emissiveIntensity = on ? material.userData.emissiveIntensity : 0
    })
  }
}

function frame(id: string, label: string, box: THREE.Box3, from: [number, number, number], fov: number, padding: number): RenderView {
  const target = box.getCenter(new THREE.Vector3())
  const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.2)
  const distance = (radius * padding) / Math.sin(THREE.MathUtils.degToRad(fov / 2))

  return { id, label, fov, target, position: target.clone().addScaledVector(new THREE.Vector3(...from).normalize(), distance) }
}

/** Turns the editor's drawing into something to photograph: no outlines, labels or click areas, real glass and slightly worn edges. */
function polish(root: THREE.Group, materials: Map<number, Material>) {
  const drawings: THREE.Object3D[] = []

  root.traverse((object) => {
    if (object instanceof THREE.Line || object instanceof THREE.Sprite) {
      drawings.push(object)
      return
    }
    // Imported models already look as their author meant, and share their materials with the editor...
    if (!(object instanceof THREE.Mesh) || object.userData.sceneModel)
      return

    const material = object.material as THREE.MeshStandardMaterial
    if (material.transparent && material.opacity < 0.2) {
      drawings.push(object)
      return
    }
    const part = object.userData.part as FurniturePart | undefined
    if (part)
      roundEdges(object, part, materials.get(part.material_id))
    // The door leaves of a house are drawn a little see-through, but they aren't glass...
    if (material.transparent && material.opacity < 0.7)
      object.material = glassLike(material)
    else
      Object.assign(material, { transparent: false, opacity: 1, depthWrite: true })
  })

  for (const object of drawings) {
    object.removeFromParent()
    if (object instanceof THREE.Sprite)
      object.material.map?.dispose()
    else if (object instanceof THREE.Mesh && !object.geometry.userData.shared)
      object.geometry.dispose()
  }
}

function roundEdges(mesh: THREE.Mesh, part: FurniturePart, material: Material | undefined) {
  // Cut parts already have their own shape, and a mitre has to stay sharp to close...
  if (MaterialSpec.of(material).sectionShape === 'round' || part.cuts?.length)
    return

  const size: [number, number, number] = [part.width_mm, part.height_mm, part.depth_mm]
  const metres = size.map(value => Math.max(mm(value), 0.001)) as [number, number, number]
  const geometry = new RoundedBoxGeometry(...metres, 2, Math.min(EDGE_RADIUS, Math.min(...metres) / 4))
  if (isTextured(material?.texture))
    mapBox(geometry, { size, width: textureWidth(material.texture), rotated: material.texture.rotated, seed: part.uid })
  if (!mesh.geometry.userData.shared)
    mesh.geometry.dispose()
  mesh.geometry = geometry
  mesh.scale.set(1, 1, 1)
}

function glassLike(source: THREE.MeshStandardMaterial): THREE.MeshPhysicalMaterial {
  const glass = new THREE.MeshPhysicalMaterial({
    color: source.color.clone().lerp(new THREE.Color('#ffffff'), 0.88),
    roughness: 0.02,
    metalness: 0,
    transmission: 1,
    ior: 1.5,
    thickness: 0.006,
  })
  source.dispose()

  return glass
}
