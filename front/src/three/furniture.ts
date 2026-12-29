import type { SlideRail } from '@/engine'
import type { RigidTransform } from '@/engine/kinematics'
import type { SurfaceMaps } from './surfaces'
import type { ViewportPalette } from './theme'
import type { Furniture, FurniturePart, Material } from '@/types'
import * as THREE from 'three'
import { quaternionOf } from '@/engine/rotation'
import { isTextured, MaterialSpec, textureWidth } from '@/domain/material'
import { disposeObject } from './dispose'
import { models, syncSceneObjects } from './models'
import { cutBox, cutCylinder, cutKey } from './solid'
import { surfaces } from './surfaces'
import { SELECTED } from './theme'
import { mm } from './units'
import { mapBox, mapCylinder } from './uv'

const unitBox = new THREE.BoxGeometry(1, 1, 1)
unitBox.userData.shared = true

const unitEdges = new THREE.EdgesGeometry(unitBox)
unitEdges.userData.shared = true

/** Unit cylinders (Ø 1, length 1) along X, Y and Z, for round tubes. */
const unitCylinders = [0, 1, 2].map((axis) => {
  const geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 24)
  if (axis === 0)
    geometry.rotateZ(Math.PI / 2)
  else if (axis === 2)
    geometry.rotateX(Math.PI / 2)
  geometry.userData.shared = true

  return { geometry, edges: Object.assign(new THREE.EdgesGeometry(geometry, 30), { userData: { shared: true } }) }
})

const edgeMaterial = new THREE.LineBasicMaterial({ color: 0x27272a, transparent: true, opacity: 0.35 })
edgeMaterial.userData.shared = true

/** Part outlines follow the theme (they're shared by every part mesh, in every viewport). */
export function applyEdgePalette(palette: Pick<ViewportPalette, 'partEdge' | 'partEdgeOpacity'>) {
  edgeMaterial.color.set(palette.partEdge)
  edgeMaterial.opacity = palette.partEdgeOpacity
}

const LEVEL_COLORS = { error: new THREE.Color('#ef4444'), warning: new THREE.Color('#f59e0b') }
const SELECTED_EMISSIVE = new THREE.Color(SELECTED)
const MISSING_MATERIAL_COLOR = '#a1a1aa'
const BLACK = new THREE.Color(0x000000)

export interface PartStyle {
  selectedUids?: readonly string[]
  /** Parts with problems are tinted red (error) or amber (warning). */
  levels?: Map<string, 'warning' | 'error'>
  /** See-through parts, so fasteners inside them show. */
  xray?: boolean
}

/**
 * Keeps one mesh per part inside `group`, reusing meshes by uid so a part can be
 * dragged with TransformControls while the parts array keeps changing.
 */
export function syncPartMeshes(
  group: THREE.Group,
  parts: FurniturePart[],
  materials: Map<number, Material>,
  style: PartStyle = {},
) {
  const existing = new Map<string, THREE.Mesh>()
  for (const child of group.children) {
    if (child.userData.partUid)
      existing.set(child.userData.partUid, child as THREE.Mesh)
  }

  for (const part of parts) {
    let mesh = existing.get(part.uid)
    existing.delete(part.uid)

    if (!mesh) {
      mesh = createPartMesh(part.uid)
      group.add(mesh)
    }

    updatePartMesh(mesh, part, materials.get(part.material_id), style)
  }

  for (const stale of existing.values()) {
    group.remove(stale)
    disposeObject(stale)
  }
}

export interface FurnitureGroupOptions extends PartStyle {
  /** Put the group origin at the centre of the footprint (used when placing furniture in a house). */
  centered?: boolean
}

export function buildFurnitureGroup(
  furniture: Pick<Furniture, 'parts' | 'width_mm' | 'depth_mm'> & Partial<Pick<Furniture, 'decorations'>>,
  materials: Map<number, Material>,
  options: FurnitureGroupOptions = {},
): THREE.Group {
  const outer = new THREE.Group()
  const inner = new THREE.Group()

  syncPartMeshes(inner, furniture.parts, materials, options)
  if (furniture.decorations?.length) {
    const decorations = new THREE.Group()
    syncSceneObjects(decorations, furniture.decorations)
    inner.add(decorations)
  }

  if (options.centered)
    inner.position.set(-mm(furniture.width_mm) / 2, 0, -mm(furniture.depth_mm) / 2)

  outer.add(inner)

  return outer
}

/** Which of the furniture's imported models can already be drawn. */
export function decorationsKey(furniture: Partial<Pick<Furniture, 'decorations'>>): string {
  return (furniture.decorations ?? []).map(d => `${d.model_id}${models.peek(d.model_id) ? '' : '?'}`).join()
}

/** What a drawing of these parts depends on besides the parts themselves. */
export function appearanceKey(parts: FurniturePart[], materials: Map<number, Material>): string {
  const used = [...new Set(parts.map(part => part.material_id))]

  return JSON.stringify(used.map((id) => {
    const material = materials.get(id)

    return [id, material?.color, material?.texture, MaterialSpec.of(material).family]
  }))
}

/** Tints every part mesh below `root`: orange when selected, red or amber when it has a problem. */
export function setHighlighted(root: THREE.Object3D, highlighted: boolean, level: 'warning' | 'error' | null = null) {
  const color = highlighted ? SELECTED_EMISSIVE : level ? LEVEL_COLORS[level] : BLACK
  const intensity = highlighted ? 0.35 : level ? 0.3 : 0

  root.traverse((object) => {
    if (!object.userData.partUid)
      return

    const material = (object as THREE.Mesh).material as THREE.MeshStandardMaterial
    material.emissive.copy(color)
    material.emissiveIntensity = intensity
  })
}

/**
 * Moves part meshes to where their mechanism (or the physics) put them; parts
 * without a transform go back to their rest position.
 */
export function posePartMeshes(group: THREE.Group, transforms: Map<string, RigidTransform>) {
  const rotation = new THREE.Quaternion()

  for (const child of group.children) {
    const part = child.userData.part as FurniturePart | undefined
    if (!part)
      continue

    const rest = new THREE.Vector3(
      mm(part.x_mm + part.width_mm / 2),
      mm(part.y_mm + part.height_mm / 2),
      mm(part.z_mm + part.depth_mm / 2),
    )
    const tr = transforms.get(part.uid)

    child.quaternion.set(...quaternionOf(part.rotation))
    if (!tr) {
      child.position.copy(rest)
      continue
    }

    rotation.set(...tr.q)
    child.quaternion.premultiply(rotation)
    child.position.copy(rest.applyQuaternion(rotation)).add(new THREE.Vector3(mm(tr.t[0]), mm(tr.t[1]), mm(tr.t[2])))
  }
}

/**
 * Drawer slides, drawn as steel bars filling the gap beside the box. Each one
 * carries a stand-in part with its drawer's uid, so `posePartMeshes` moves it
 * along when the drawer opens.
 */
export function buildSlideRails(rails: SlideRail[]): THREE.Mesh[] {
  return rails.map(({ part_uid, box }) => {
    const size = box.max.map((max, i) => Math.max(max - box.min[i]!, 0.5))
    const mesh = new THREE.Mesh(unitBox, new THREE.MeshStandardMaterial({ color: '#9ca3af', metalness: 0.8, roughness: 0.35 }))
    mesh.scale.set(mm(size[0]!), mm(size[1]!), mm(size[2]!))
    mesh.userData.part = {
      uid: part_uid,
      x_mm: box.min[0],
      y_mm: box.min[1],
      z_mm: box.min[2],
      width_mm: size[0]!,
      height_mm: size[1]!,
      depth_mm: size[2]!,
    } satisfies Partial<FurniturePart>
    mesh.castShadow = true

    return mesh
  })
}

function createPartMesh(uid: string): THREE.Mesh {
  const mesh = new THREE.Mesh(unitBox, new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0 }))
  mesh.userData.partUid = uid
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.add(new THREE.LineSegments(unitEdges, edgeMaterial))

  return mesh
}

function updatePartMesh(mesh: THREE.Mesh, part: FurniturePart, material: Material | undefined, style: PartStyle) {
  const w = Math.max(mm(part.width_mm), 0.001)
  const h = Math.max(mm(part.height_mm), 0.001)
  const d = Math.max(mm(part.depth_mm), 0.001)
  const spec = MaterialSpec.of(material)

  setShape(mesh, part, spec, material)
  mesh.scale.set(w, h, d)
  mesh.position.set(mm(part.x_mm) + w / 2, mm(part.y_mm) + h / 2, mm(part.z_mm) + d / 2)
  mesh.quaternion.set(...quaternionOf(part.rotation))
  mesh.userData.part = part

  const meshMaterial = mesh.material as THREE.MeshStandardMaterial
  const level = style.levels?.get(part.uid)
  const tint = level ? LEVEL_COLORS[level] : null
  const selected = style.selectedUids?.includes(part.uid) === true
  const xray = style.xray === true

  applySurface(mesh, material, spec, () => updatePartMesh(mesh, part, material, style))
  // The glow alone hardly shows on white, so what is selected takes the colour too...
  if (selected)
    meshMaterial.color.lerp(SELECTED_EMISSIVE, 0.35)
  else if (tint)
    meshMaterial.color.lerp(tint, 0.45)

  meshMaterial.emissive.copy(selected ? SELECTED_EMISSIVE : tint ?? BLACK)
  meshMaterial.emissiveIntensity = selected ? 0.25 : tint ? 0.15 : 0

  const seeThrough = xray || spec.isGlass
  if (meshMaterial.transparent !== seeThrough) {
    meshMaterial.transparent = seeThrough
    meshMaterial.needsUpdate = true
  }
  meshMaterial.opacity = xray ? (selected ? 0.55 : 0.22) : spec.isGlass ? 0.4 : 1
  meshMaterial.depthWrite = !seeThrough
  mesh.castShadow = !xray
}

/** Colour, images and shine of the material. `redo` runs once images that are still loading arrive. */
function applySurface(mesh: THREE.Mesh, material: Material | undefined, spec: MaterialSpec, redo: () => void) {
  const target = mesh.material as THREE.MeshStandardMaterial
  const texture = material?.texture ?? null
  // Only the latest request may touch the mesh: the material may change while images load...
  const request = {}
  mesh.userData.surfaceRequest = request

  let maps: SurfaceMaps | undefined
  if (isTextured(texture)) {
    maps = surfaces.peek(texture)
    if (!maps) {
      void surfaces.load(texture).then((loaded) => {
        if (loaded && mesh.parent && mesh.userData.surfaceRequest === request)
          redo()
      })
    }
  }

  target.color.set(maps && !texture?.tint ? '#ffffff' : material?.color ?? MISSING_MATERIAL_COLOR)
  target.metalness = spec.isMetal ? 0.75 : 0
  const natural = maps?.roughnessMap ? 1 : spec.isMetal ? 0.35 : spec.isGlass ? 0.05 : 0.6
  target.roughness = texture?.gloss != null ? 1 - 0.95 * texture.gloss : natural

  const roughnessMap = texture?.gloss != null ? null : maps?.roughnessMap ?? null
  if (target.map !== (maps?.map ?? null) || target.roughnessMap !== roughnessMap) {
    target.map = maps?.map ?? null
    target.normalMap = maps?.normalMap ?? null
    target.roughnessMap = roughnessMap
    target.needsUpdate = true
  }
}

/**
 * Round tubes are drawn as cylinders along their longest side, everything else is
 * a box. Parts with angled cuts have a shape of their own.
 */
function setShape(mesh: THREE.Mesh, part: FurniturePart, spec: MaterialSpec, material: Material | undefined) {
  const sizes = [part.width_mm, part.height_mm, part.depth_mm]
  const axis = sizes.indexOf(Math.max(...sizes))
  const cylinder = spec.sectionShape === 'round' ? unitCylinders[axis]! : null
  const base = cylinder?.geometry ?? unitBox
  const textured = isTextured(material?.texture)
  const cut = part.cuts?.length > 0
  const shape = cut ? cutKey(part, cylinder !== null) : base
  const changed = mesh.userData.shape !== shape

  if (cut && changed) {
    const { geometry, edges } = cylinder ? cutCylinder(part, cylinder.geometry) : cutBox(part)
    disposeOwnGeometry(mesh)
    mesh.geometry = geometry
    setEdges(mesh, edges)
  }
  else if (!cut) {
    // The pattern's scale depends on the part's size, so a textured part has its own copy of the shape...
    if (textured && (changed || mesh.geometry.userData.shared)) {
      disposeOwnGeometry(mesh)
      mesh.geometry = base.clone()
      mesh.geometry.userData = {}
    }
    else if (!textured && mesh.geometry !== base) {
      disposeOwnGeometry(mesh)
      mesh.geometry = base
    }
    if (changed)
      setEdges(mesh, cylinder?.edges ?? unitEdges)
  }
  mesh.userData.shape = shape

  if (!isTextured(material?.texture))
    return

  const mapping = {
    size: sizes as [number, number, number],
    width: textureWidth(material.texture),
    rotated: material.texture.rotated,
    seed: part.uid,
  }
  if (cylinder)
    mapCylinder(mesh.geometry, cylinder.geometry.getAttribute('uv') as THREE.BufferAttribute, mapping)
  else
    mapBox(mesh.geometry, mapping)
}

function setEdges(mesh: THREE.Mesh, geometry: THREE.BufferGeometry) {
  const edges = mesh.children.find(child => child instanceof THREE.LineSegments) as THREE.LineSegments | undefined
  if (!edges)
    return

  if (!edges.geometry.userData.shared)
    edges.geometry.dispose()
  edges.geometry = geometry
}

function disposeOwnGeometry(mesh: THREE.Mesh) {
  if (!mesh.geometry.userData.shared)
    mesh.geometry.dispose()
}
