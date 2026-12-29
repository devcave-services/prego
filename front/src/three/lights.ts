import type { HouseLight } from '@/types'
import * as THREE from 'three'
import { disposeObject } from './dispose'
import { SELECTED } from './theme'
import { degToRad, mm } from './units'
import { clamp } from '@/lib/numbers'

/** Real lamps are far dimmer than the sun the scenes are exposed for: this brings a well lit room to the same brightness. */
const EXPOSURE = 0.09
/** Eyes adapt to warm light and see it nearly white; without this, rooms at 3000 K come out orange. */
const ADAPTATION = 0.5
/** Lights the graphics card draws at once, and how many of them cast shadows (each takes one of its few texture slots). */
export const MAX_DRAWN_LIGHTS = 16
const MAX_SHADOWS = 8
const BODY = '#e8e6e1'
const METAL = '#3f3f46'
const HIT_RADIUS = 0.15

/** Colour of a light of this temperature (Tanner Helland's fit of black body colours). */
export function kelvinColor(kelvin: number): THREE.Color {
  const t = kelvin / 100
  const channel = (value: number) => clamp(value, 0, 255) / 255
  const red = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592
  const green = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492
  const blue = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307

  return new THREE.Color().setRGB(channel(red), channel(green), channel(blue), THREE.SRGBColorSpace).lerp(new THREE.Color('#ffffff'), ADAPTATION)
}

type LampSource = THREE.PointLight | THREE.SpotLight

export interface FixtureStyle {
  flat: boolean
  /** Height of the ceiling over the light, for the cord of a pendant. */
  ceiling: number
  /** Whether lamps glow (the light they give is made by `lightSources`). */
  lit: boolean
  selected?: boolean
}

/** The lamp itself, with its origin where the light comes out; picking through `lightUid`. */
export function buildFixture(light: HouseLight, style: FixtureStyle): THREE.Group {
  const group = new THREE.Group()
  group.position.set(mm(light.x_mm), style.flat ? 3.5 : mm(light.height_mm), mm(light.z_mm))
  group.rotation.y = degToRad(light.rotation_deg)
  group.userData.lightUid = light.uid
  const color = kelvinColor(light.kelvin)

  if (style.flat) {
    group.add(planSymbol(light, color, style.selected ?? false))
  }
  else {
    const glowing = style.lit && light.on
    const glow = new THREE.MeshStandardMaterial({ color: glowing ? color : '#f5f3ee', emissive: color, emissiveIntensity: glowing ? 1.6 : 0, roughness: 0.6 })
    const meshes = fixtureMeshes(light, glow, style.ceiling)
    // The path tracer reads this flag too: a lamp's own body mustn't block its light...
    meshes.forEach(mesh => Object.assign(mesh.material, { castShadow: false }))
    group.add(...meshes)
    if (style.selected) {
      const ring = new THREE.LineLoop(circle(HIT_RADIUS * 1.3), new THREE.LineBasicMaterial({ color: SELECTED, depthTest: false }))
      ring.renderOrder = 20
      group.add(ring)
    }
  }

  // Lamps are small: a clear ball (or box, for strips) around them takes the clicks...
  const geometry = light.kind === 'strip'
    ? new THREE.BoxGeometry(mm(light.length_mm), HIT_RADIUS, HIT_RADIUS)
    : new THREE.SphereGeometry(HIT_RADIUS, 12, 8)
  group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })))

  return group
}

function fixtureMeshes(light: HouseLight, glow: THREE.Material, ceiling: number): THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] {
  const body = (color = BODY) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide })
  const at = (geometry: THREE.BufferGeometry, material: THREE.Material, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(0, y, z)
    return mesh
  }

  switch (light.kind) {
    case 'ceiling':
      return [at(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 40), glow, -0.02)]
    case 'spot':
      return [at(new THREE.CylinderGeometry(0.055, 0.055, 0.008, 28), body(), -0.004), at(new THREE.CylinderGeometry(0.038, 0.038, 0.004, 24), glow, -0.01)]
    case 'pendant': {
      const cord = Math.max(mm(ceiling - light.height_mm) - 0.2, 0.01)
      return [
        at(new THREE.CylinderGeometry(0.03, 0.19, 0.2, 36, 1, true), body(METAL), 0.1),
        at(new THREE.SphereGeometry(0.04, 20, 14), glow, 0.06),
        at(new THREE.CylinderGeometry(0.003, 0.003, cord, 6), body(METAL), 0.2 + cord / 2),
      ]
    }
    case 'wall':
      return [at(new THREE.BoxGeometry(0.1, 0.24, 0.02), body(METAL), 0, 0.01), at(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 24), glow, 0, 0.07)]
    case 'floor': {
      const height = Math.max(mm(light.height_mm), 0.05)
      return [
        at(new THREE.CylinderGeometry(0.15, 0.19, 0.24, 36, 1, true), glow),
        at(new THREE.CylinderGeometry(0.011, 0.011, height, 10), body(METAL), -height / 2 - 0.05),
        at(new THREE.CylinderGeometry(0.13, 0.14, 0.02, 32), body(METAL), 0.01 - height),
      ]
    }
    case 'strip':
      return [at(new THREE.BoxGeometry(mm(light.length_mm), 0.008, 0.012), glow, 0)]
  }
}

/** The usual symbol on a lighting plan: a crossed circle, or a line for strips. */
function planSymbol(light: HouseLight, color: THREE.Color, selected: boolean): THREE.Group {
  const group = new THREE.Group()
  const ink = new THREE.LineBasicMaterial({ color: selected ? SELECTED : '#27272a', depthTest: false, transparent: true })
  const fill = new THREE.MeshBasicMaterial({ color: light.on ? color : '#a1a1aa', depthTest: false, transparent: true, opacity: 0.95 })
  const [w, d] = [mm(light.length_mm), 0.06]
  const strip = light.kind === 'strip'
  const radius = light.kind === 'spot' ? 0.08 : 0.13
  const shape = new THREE.Mesh(strip ? new THREE.PlaneGeometry(w, d) : new THREE.CircleGeometry(radius, 32), fill)
  shape.rotation.x = -Math.PI / 2
  const line = (...points: Array<[number, number]>) => new THREE.BufferGeometry().setFromPoints(points.map(([x, z]) => new THREE.Vector3(x, 0, z)))
  const r = radius * Math.SQRT1_2
  group.add(shape, strip
    ? new THREE.LineLoop(line([-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]), ink)
    : new THREE.LineLoop(circle(radius), ink))
  if (!strip)
    group.add(new THREE.Line(line([-r, -r], [r, r]), ink), new THREE.Line(line([-r, r], [r, -r]), ink))
  group.children.forEach((child, i) => (child.renderOrder = 15 + i))

  return group
}

function circle(radius: number): THREE.BufferGeometry {
  return new THREE.BufferGeometry().setFromPoints(Array.from({ length: 48 }, (_, i) => {
    const a = (i / 48) * Math.PI * 2
    return new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius)
  }))
}

/** Where a lamp's light starts, just outside its body so the body doesn't swallow it. */
const EMITS_FROM: Record<Exclude<HouseLight['kind'], 'strip'>, [y: number, z: number]> = {
  ceiling: [-0.08, 0],
  spot: [-0.03, 0],
  pendant: [-0.01, 0],
  wall: [0, 0.16],
  floor: [0, 0],
}

/** The light the lamps that are on give, brightest first: beyond `MAX_SHADOWS`, without shadows. */
export function lightSources(lights: HouseLight[]): LampSource[] {
  const sources = lights.filter(l => l.on).flatMap(sourcesOf).sort((a, b) => b.userData.lumens - a.userData.lumens)
  for (const source of sources.slice(0, MAX_SHADOWS)) {
    source.castShadow = true
    const shadow = source.shadow
    shadow.mapSize.set(512, 512)
    shadow.camera.near = 0.03
    shadow.camera.far = 15
    shadow.bias = -0.002
    shadow.normalBias = 0.02
    shadow.radius = 3
    // The scene stands still most of the time: whoever changes it asks for new shadows...
    shadow.autoUpdate = false
    shadow.needsUpdate = true
  }

  return sources
}

export function refreshShadows(sources: Iterable<THREE.Object3D>): void {
  for (const source of sources) {
    if ((source instanceof THREE.PointLight || source instanceof THREE.SpotLight) && source.castShadow)
      source.shadow.needsUpdate = true
  }
}

function sourcesOf(light: HouseLight): LampSource[] {
  const color = kelvinColor(light.kelvin)
  const turn = degToRad(light.rotation_deg)
  const place = <T extends THREE.Light>(source: T, x: number, y: number, z: number, lumens: number) => {
    source.position.set(mm(light.x_mm) + x * Math.cos(turn) + z * Math.sin(turn), mm(light.height_mm) + y, mm(light.z_mm) - x * Math.sin(turn) + z * Math.cos(turn))
    source.userData.lumens = lumens
    return source
  }

  if (light.kind === 'strip') {
    // A line of light, as a few points along it...
    const count = clamp(Math.round(light.length_mm / 700), 1, 4)
    const step = mm(light.length_mm) / count
    return Array.from({ length: count }, (_, i) =>
      place(new THREE.PointLight(color, candela(light.lumens / count, 4 * Math.PI)), (i - (count - 1) / 2) * step, -0.03, 0, light.lumens / count))
  }

  const [y, z] = EMITS_FROM[light.kind]
  if (light.kind === 'spot') {
    const angle = degToRad(42)
    const spot = place(new THREE.SpotLight(color, candela(light.lumens, 2 * Math.PI * (1 - Math.cos(angle * 0.8))), 0, angle, 0.7), 0, y, z, light.lumens)
    spot.target.position.set(spot.position.x, 0, spot.position.z)
    // The target has to be part of the scene to count...
    spot.target.position.sub(spot.position)
    spot.add(spot.target)
    return [spot]
  }

  // Lamps with a body behind them send everything to the other half...
  const solidAngle = light.kind === 'floor' ? 4 * Math.PI : 2.6 * Math.PI
  return [place(new THREE.PointLight(color, candela(light.lumens, solidAngle)), 0, y, z, light.lumens)]
}

const candela = (lumens: number, solidAngle: number) => (lumens / solidAngle) * EXPOSURE

/** Empties a group of lamps or light sources, freeing their shadow maps too. */
export function clearLights(group: THREE.Group): void {
  for (const child of [...group.children]) {
    child.removeFromParent()
    disposeObject(child)
  }
}
