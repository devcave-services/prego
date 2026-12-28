import * as THREE from 'three'

export type LightMood = 'studio' | 'day' | 'evening'

interface Mood {
  zenith: string
  horizon: string
  ground: string
  /** Bright panels: direction (degrees around, degrees up), size (degrees) and strength. */
  panels: Array<{ azimuth: number, elevation: number, width: number, height: number, color: string, power: number }>
}

const MOODS: Record<LightMood, Mood> = {
  studio: {
    zenith: '#dfe3e8',
    horizon: '#c9ccd0',
    ground: '#8d8a86',
    panels: [
      { azimuth: 50, elevation: 45, width: 60, height: 40, color: '#ffffff', power: 9 },
      { azimuth: -55, elevation: 30, width: 35, height: 55, color: '#eef4ff', power: 4 },
      { azimuth: 170, elevation: 55, width: 70, height: 25, color: '#fff6ea', power: 3 },
    ],
  },
  day: {
    zenith: '#9fc2ea',
    horizon: '#e8eef3',
    ground: '#a39a8c',
    panels: [{ azimuth: 40, elevation: 48, width: 26, height: 26, color: '#fff3dc', power: 30 }],
  },
  evening: {
    zenith: '#2b3147',
    horizon: '#6d5a55',
    ground: '#3a302a',
    panels: [
      { azimuth: 35, elevation: 60, width: 40, height: 30, color: '#ffc98a', power: 13 },
      { azimuth: -80, elevation: 25, width: 25, height: 45, color: '#ffb066', power: 5 },
    ],
  },
}

const WIDTH = 512
const HEIGHT = 256

/**
 * Light from all around as a panorama, drawn in code: soft gradient plus
 * photographer's panels. It lights and reflects in both the raster views and
 * the path tracer. Azimuth 0 is in front (+Z), positive to the right.
 */
export function createEnvironment(mood: LightMood): THREE.DataTexture {
  const { zenith, horizon, ground, panels } = MOODS[mood]
  const [top, middle, bottom] = [zenith, horizon, ground].map(color => new THREE.Color(color)) as [THREE.Color, THREE.Color, THREE.Color]
  const lights = panels.map(panel => ({ ...panel, light: new THREE.Color(panel.color).multiplyScalar(panel.power) }))
  const data = new Float32Array(WIDTH * HEIGHT * 4)
  const pixel = new THREE.Color()

  for (let y = 0; y < HEIGHT; y++) {
    const elevation = ((y + 0.5) / HEIGHT - 0.5) * 180
    for (let x = 0; x < WIDTH; x++) {
      // An equirectangular map has +Z at u = 0.75, and u grows toward -X from there...
      const azimuth = wrap(270 - ((x + 0.5) / WIDTH) * 360)
      pixel.copy(middle).lerp(elevation > 0 ? top : bottom, Math.min(Math.abs(elevation) / 60, 1) ** 0.7)

      for (const { light, ...panel } of lights) {
        const dx = Math.abs(wrap(azimuth - panel.azimuth)) / (panel.width / 2)
        const dy = Math.abs(elevation - panel.elevation) / (panel.height / 2)
        // Panels fade at the border, so reflections don't end in a hard line...
        const edge = 1 - THREE.MathUtils.smoothstep(Math.max(dx, dy), 0.8, 1.05)
        pixel.r += light.r * edge
        pixel.g += light.g * edge
        pixel.b += light.b * edge
      }
      data.set([pixel.r, pixel.g, pixel.b, 1], (y * WIDTH + x) * 4)
    }
  }

  const texture = new THREE.DataTexture(data, WIDTH, HEIGHT, THREE.RGBAFormat, THREE.FloatType)
  texture.mapping = THREE.EquirectangularReflectionMapping
  texture.colorSpace = THREE.LinearSRGBColorSpace
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.wrapS = THREE.RepeatWrapping
  texture.needsUpdate = true

  return texture
}

/** Where a mood's main light comes from, for the raster view's shadows. */
export function mainLight(mood: LightMood): { direction: THREE.Vector3, color: string } {
  const main = MOODS[mood].panels[0]!
  const [a, e] = [THREE.MathUtils.degToRad(main.azimuth), THREE.MathUtils.degToRad(main.elevation)]

  return {
    direction: new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)),
    color: main.color,
  }
}

function wrap(degrees: number): number {
  return ((degrees + 540) % 360) - 180
}
