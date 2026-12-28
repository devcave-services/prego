import type { MaterialTexture, TexturePreset } from '@/types'
import { shallowRef } from 'vue'
import * as THREE from 'three'
import { api } from '@/api'

/** The images of one surface, repeating both ways. Shared by every scene: never dispose them with an object. */
export interface SurfaceMaps {
  map: THREE.Texture
  normalMap: THREE.Texture | null
  roughnessMap: THREE.Texture | null
}

type Source = Pick<MaterialTexture, 'preset' | 'image'>

/** Loads the images of materials once each, on first use. */
export class SurfaceLibrary {
  /** Changes when a surface finishes loading, so previews drawn without it know to draw again. */
  readonly revision = shallowRef(0)

  private readonly loader = new THREE.TextureLoader()
  private readonly loading = new Map<string, Promise<SurfaceMaps | null>>()
  private readonly ready = new Map<string, SurfaceMaps | null>()

  constructor() {
    this.loader.setCrossOrigin('anonymous')
  }

  key(source: Source | null | undefined): string | null {
    return source?.image ? `image:${source.image}` : source?.preset ? `preset:${source.preset}` : null
  }

  /** The surface if it's loaded; undefined while it isn't (or when it has no images). */
  peek(source: Source): SurfaceMaps | undefined {
    return this.ready.get(this.key(source) ?? '') ?? undefined
  }

  /** Resolves with null when the image can't be loaded: the plain colour stands in. */
  load(source: Source): Promise<SurfaceMaps | null> {
    const key = this.key(source)
    if (!key)
      return Promise.resolve(null)

    let pending = this.loading.get(key)
    if (!pending) {
      pending = this.fetch(source).catch(() => null).then((maps) => {
        this.ready.set(key, maps)
        this.revision.value++

        return maps
      })
      this.loading.set(key, pending)
    }

    return pending
  }

  preset(preset: TexturePreset): Promise<SurfaceMaps | null> {
    return this.load({ preset, image: null })
  }

  private async fetch(source: Source): Promise<SurfaceMaps> {
    if (source.image)
      return { map: await this.image(api.textures.url(source.image), true), normalMap: null, roughnessMap: null }

    const folder = `${import.meta.env.BASE_URL}textures/${source.preset}`
    const [map, normalMap, roughnessMap] = await Promise.all([
      this.image(`${folder}/color.webp`, true),
      this.image(`${folder}/normal.webp`, false),
      this.image(`${folder}/roughness.webp`, false),
    ])

    return { map, normalMap, roughnessMap }
  }

  private async image(url: string, color: boolean): Promise<THREE.Texture> {
    const texture = await this.loader.loadAsync(url)
    const { width, height } = texture.image as { width: number, height: number }

    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    texture.anisotropy = 8
    // UVs count repetitions of the width; a photo that isn't square keeps its proportions...
    texture.repeat.set(1, width / height)
    if (color)
      texture.colorSpace = THREE.SRGBColorSpace
    texture.userData.shared = true

    return texture
  }
}

export const surfaces = new SurfaceLibrary()

/** Small picture of a surface, for swatches and pickers. */
export function surfaceThumb(source: Source | null | undefined): string | null {
  if (source?.image)
    return api.textures.url(source.image)

  return source?.preset ? `${import.meta.env.BASE_URL}textures/${source.preset}/thumb.webp` : null
}
