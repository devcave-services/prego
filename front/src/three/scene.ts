import type { ViewportPalette } from './theme'
import * as THREE from 'three'
import { LIGHT_PALETTE } from './theme'

export interface SceneLights {
  hemisphere: THREE.HemisphereLight
  sun: THREE.DirectionalLight
}

export function addLights(scene: THREE.Scene): SceneLights {
  const hemisphere = new THREE.HemisphereLight(0xffffff, 0xb8b2a7, 0.45)
  scene.add(hemisphere)

  const sun = new THREE.DirectionalLight(0xffffff, 1.8)
  sun.position.set(4, 8, 6)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.left = -8
  sun.shadow.camera.right = 8
  sun.shadow.camera.top = 8
  sun.shadow.camera.bottom = -8
  sun.shadow.camera.far = 30
  sun.shadow.bias = -0.0005
  scene.add(sun, sun.target)

  return { hemisphere, sun }
}

export function applyLightPalette(lights: SceneLights, palette: ViewportPalette) {
  lights.hemisphere.color.set(palette.skyLight)
  lights.hemisphere.groundColor.set(palette.groundLight)
  lights.hemisphere.intensity = palette.hemisphereIntensity
  lights.sun.intensity = palette.sunIntensity
}

/** A shadow catcher with a 10 cm grid; recolours itself with the theme. */
export class Ground extends THREE.Group {
  private readonly size: number
  private readonly shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>
  private grid: THREE.GridHelper

  constructor(size = 20, palette: ViewportPalette = LIGHT_PALETTE) {
    super()
    this.name = 'ground'
    this.size = size
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.ShadowMaterial({ opacity: palette.shadowOpacity }))
    this.shadow.rotation.x = -Math.PI / 2
    this.shadow.receiveShadow = true
    this.grid = this.createGrid(palette)
    this.add(this.shadow, this.grid)
  }

  setPalette(palette: ViewportPalette) {
    this.shadow.material.opacity = palette.shadowOpacity
    this.remove(this.grid)
    this.grid.geometry.dispose()
    ;(this.grid.material as THREE.Material).dispose()
    this.grid = this.createGrid(palette)
    this.add(this.grid)
  }

  private createGrid(palette: ViewportPalette): THREE.GridHelper {
    const grid = new THREE.GridHelper(this.size, this.size * 10, palette.gridMajor, palette.gridMinor)
    grid.position.y = -0.01

    return grid
  }
}

export interface LabelColors {
  primary: string
  secondary: string
}

/** Flat text label rendered on a canvas, readable from the top view. */
export function createLabel(lines: string[], widthMetres = 1.6, colors: LabelColors = { primary: LIGHT_PALETTE.label, secondary: LIGHT_PALETTE.labelMuted }): THREE.Sprite {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128 * lines.length
  const ctx = canvas.getContext('2d')!

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  lines.forEach((line, i) => {
    ctx.font = i === 0 ? '600 64px "Google Sans", sans-serif' : '48px "Google Sans", sans-serif'
    ctx.fillStyle = i === 0 ? colors.primary : colors.secondary
    ctx.fillText(line, canvas.width / 2, 64 + i * 112)
  })

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace

  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }))
  sprite.scale.set(widthMetres, (widthMetres * canvas.height) / canvas.width, 1)
  sprite.renderOrder = 10

  return sprite
}

export function labelColors(palette: ViewportPalette): LabelColors {
  return { primary: palette.label, secondary: palette.labelMuted }
}

/** A wall section behind the furniture, at Z = 0. */
export function createWall(box: THREE.Box3, color = LIGHT_PALETTE.backdrop): THREE.Mesh {
  const size = box.isEmpty() ? new THREE.Vector3(1, 1, 0) : box.getSize(new THREE.Vector3())
  const width = size.x + 1.2
  const height = Math.max(size.y + 0.6, 1.2)
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ color, roughness: 1, transparent: true, opacity: 0.85 }),
  )

  wall.name = 'wall'
  wall.receiveShadow = true
  wall.position.set(box.isEmpty() ? 0 : (box.min.x + box.max.x) / 2, height / 2 + (box.isEmpty() ? 0 : Math.min(box.min.y, 0)), -0.0005)

  return wall
}
