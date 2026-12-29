import * as THREE from 'three'

export interface Surfaces {
  wood: THREE.MeshStandardMaterial
  white: THREE.MeshStandardMaterial
  back: THREE.MeshStandardMaterial
  steel: THREE.MeshStandardMaterial
  floor: THREE.MeshStandardMaterial
}

/** What the scenes are made of. `loaded` runs whenever a photo arrives, to draw again. */
export function createSurfaces(loaded: () => void): Surfaces {
  const loader = new THREE.TextureLoader()
  const photo = (path: string, color: boolean) => {
    const texture = loader.load(`/textures/${path}.webp`, loaded)
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.anisotropy = 8
    if (color)
      texture.colorSpace = THREE.SRGBColorSpace

    return texture
  }
  const textured = (name: string) => new THREE.MeshStandardMaterial({
    map: photo(`${name}/color`, true),
    normalMap: photo(`${name}/normal`, false),
    roughnessMap: photo(`${name}/roughness`, false),
  })

  return {
    wood: textured('teak'),
    white: new THREE.MeshStandardMaterial({ color: '#e6dfd6', roughness: 0.55 }),
    back: new THREE.MeshStandardMaterial({ color: '#d3c4b2', roughness: 0.7 }),
    steel: new THREE.MeshStandardMaterial({ color: '#2b2725', roughness: 0.42, metalness: 0.7 }),
    floor: textured('herringbone'),
  }
}

/** A box whose grain runs along its longest side, at its real scale (`tile` metres per repetition). */
export function grainedBox(x: number, y: number, z: number, tile = 1, seed = 0): THREE.BoxGeometry {
  const geometry = new THREE.BoxGeometry(x, y, z)
  const size = [x, y, z]
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute

  for (let i = 0; i < position.count; i++) {
    const across = [normal.getX(i), normal.getY(i), normal.getZ(i)].findIndex(n => Math.abs(n) > 0.5)
    const [a, b] = [0, 1, 2].filter(axis => axis !== across).sort((p, q) => size[q]! - size[p]!) as [number, number]
    uv.setXY(i, position.getComponent(i, a) / tile + seed * 0.37, position.getComponent(i, b) / tile + seed * 0.61)
  }

  return geometry
}

/** 0 before `from`, 1 after `to`, easing in and out between. */
export function ramp(t: number, from: number, to: number): number {
  return THREE.MathUtils.smoothstep(t, from, to)
}
