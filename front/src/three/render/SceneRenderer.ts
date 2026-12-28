import type { LightMood } from '../environment'
import type { RenderContent, RenderView } from './content'
import type { TexturePreset } from '@/types'
import type { WebGLPathTracer } from 'three-gpu-pathtracer'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { presetOf } from '@/domain/material'
import { disposeObject } from '../dispose'
import { createEnvironment, mainLight } from '../environment'
import { MAX_DRAWN_LIGHTS } from '../lights'
import { surfaces } from '../surfaces'

export interface Stage {
  mood: LightMood
  /** Floor under furniture shown alone; null = plain. */
  floor: TexturePreset | null
  wall: string
  /** Whether the lamps of the house are on. */
  lamps: boolean
}

/** `fast` draws at once with approximate light; `traced` follows light rays and gets cleaner with every sample. */
export type RenderMode = 'fast' | 'traced'

/** At night, with the lamps on, what is left of the light from outside. */
const NIGHT = 0.1
/** Lamps by day compete with the window; with rays, a closed room also gathers all their bounces. */
const LAMPS_BY_DAY = 0.5
const LAMPS_TRACED = 0.38
const STUDIO_SIZE = 14
/** Around a house the ground reaches the horizon. */
const OUTDOOR_SIZE = 300
const LIGHTING: Record<LightMood, { fast: number, traced: number, sun: number, exposure: number }> = {
  studio: { fast: 0.6, traced: 0.8, sun: 1.3, exposure: 1 },
  day: { fast: 0.65, traced: 0.85, sun: 2.1, exposure: 1 },
  evening: { fast: 1, traced: 1.2, sun: 1.8, exposure: 1.15 },
}

/**
 * Takes pictures of furniture and houses on its own canvas. The user turns
 * around the scene in either mode; in `traced` the picture starts over
 * whenever something changes and refines until `samples` are done.
 */
export class SceneRenderer {
  onProgress: (samples: number) => void = () => {}
  onError: (error: unknown) => void = () => {}

  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.02, 200)
  private readonly controls: OrbitControls
  private readonly sun = new THREE.DirectionalLight()
  private readonly set = new THREE.Group()
  private environment: THREE.DataTexture | null = null
  private content: RenderContent | null = null
  private stage: Stage = { mood: 'studio', floor: null, wall: '#e7e4de', lamps: true }
  private stageRequest = 0
  private mode: RenderMode = 'fast'
  private tracer: WebGLPathTracer | null = null
  /** The scene changed since the tracer last read it. */
  private stale = true
  private preparing = false
  private samples = 200
  private disposed = false

  constructor(canvas: HTMLCanvasElement) {
    // The drawing buffer is kept, so the picture can be saved at any moment...
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.NeutralToneMapping

    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(4096, 4096)
    this.sun.shadow.bias = -0.0003
    this.sun.shadow.normalBias = 0.01
    this.sun.shadow.radius = 4
    this.scene.add(this.sun, this.sun.target, this.set)

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.maxPolarAngle = Math.PI / 2 + 0.05
    this.controls.addEventListener('change', () => this.tracer?.updateCamera())

    this.renderer.setAnimationLoop(() => this.tick())
  }

  setSize(width: number, height: number) {
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.tracer?.updateCamera()
  }

  setContent(content: RenderContent) {
    if (this.content) {
      this.scene.remove(this.content.root)
      disposeObject(this.content.root)
    }
    this.content = content
    this.scene.add(content.root)
    this.aimSun()
    void this.setStage(this.stage)
  }

  async setStage(stage: Stage) {
    this.stage = { ...stage }
    const request = ++this.stageRequest
    const floor = this.content?.studio ? presetOf(stage.floor) : null
    const maps = floor && await surfaces.preset(floor.value)
    // A later choice, or the dialog closing, wins over a slow download...
    if (request !== this.stageRequest || this.disposed)
      return

    this.environment?.dispose()
    this.environment = createEnvironment(stage.mood)
    this.scene.environment = this.environment
    this.scene.background = new THREE.Color(this.content?.studio ? stage.wall : stage.mood === 'evening' ? '#23263a' : '#dfe6ec')
    this.renderer.toneMappingExposure = LIGHTING[stage.mood].exposure

    disposeObject(this.set)
    this.set.clear()
    const size = this.content?.studio ? STUDIO_SIZE : OUTDOOR_SIZE
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshStandardMaterial({ color: this.content?.studio ? '#d9d5cd' : '#c9ccc6', roughness: 0.85 }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.002
    ground.receiveShadow = true
    this.set.add(ground)

    if (floor && maps) {
      const uv = ground.geometry.getAttribute('uv')
      for (let i = 0; i < uv.count; i++)
        uv.setXY(i, uv.getX(i) * STUDIO_SIZE * 1000 / floor.width_mm, uv.getY(i) * STUDIO_SIZE * 1000 / floor.width_mm)
      Object.assign(ground.material, maps, { roughness: 1 }).color.set('#ffffff')
    }
    if (this.content?.studio) {
      const back = new THREE.Box3().setFromObject(this.content.root).min.z
      const wall = new THREE.Mesh(
        new THREE.PlaneGeometry(STUDIO_SIZE, 5),
        new THREE.MeshStandardMaterial({ color: stage.wall, roughness: 0.95 }),
      )
      wall.position.set(0, 2.5, back - 0.002)
      wall.receiveShadow = true
      this.set.add(wall)
    }
    this.aimSun()
    this.applyMode()
  }

  look(view: RenderView) {
    this.camera.fov = view.fov
    this.camera.position.copy(view.position)
    this.camera.updateProjectionMatrix()
    this.controls.target.copy(view.target)
    this.controls.update()
    this.tracer?.updateCamera()
  }

  setSamples(samples: number) {
    this.samples = samples
  }

  setMode(mode: RenderMode) {
    this.mode = mode
    this.applyMode()
  }

  toBlob(): Promise<Blob | null> {
    return new Promise(resolve => this.renderer.domElement.toBlob(resolve, 'image/png'))
  }

  dispose() {
    this.disposed = true
    this.renderer.setAnimationLoop(null)
    this.controls.dispose()
    this.tracer?.dispose()
    if (this.content)
      disposeObject(this.content.root)
    disposeObject(this.set)
    this.environment?.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }

  /** The tracer gets its soft light from the surroundings; the sun only stands in for them in the fast mode. */
  private applyMode() {
    const lighting = LIGHTING[this.stage.mood]
    const traced = this.mode === 'traced'
    const lamps = this.stage.lamps ? this.content?.lamps : undefined
    const outside = lamps && this.stage.mood === 'evening' ? NIGHT : 1
    this.sun.visible = !traced
    this.sun.intensity = lighting.sun * outside
    this.scene.environmentIntensity = (traced ? lighting.traced : lighting.fast) * outside
    this.content?.lamps?.glow(Boolean(lamps))
    // Following rays, the number of lamps doesn't matter; the graphics card can only add up so many...
    const dimmed = (traced ? LAMPS_TRACED : 1) * (this.stage.mood === 'evening' ? 1 : LAMPS_BY_DAY)
    this.content?.lamps?.sources.forEach((source, i) => {
      source.visible = Boolean(lamps) && (traced || i < MAX_DRAWN_LIGHTS)
      source.userData.intensity ??= source.intensity
      source.intensity = source.userData.intensity * dimmed
    })
    this.stale = true
  }

  private aimSun() {
    if (!this.content)
      return

    const box = new THREE.Box3().setFromObject(this.content.root)
    const center = box.getCenter(new THREE.Vector3())
    const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.5) * 1.3
    const { direction, color } = mainLight(this.stage.mood)
    this.sun.color.set(color)
    this.sun.position.copy(center).addScaledVector(direction, radius * 3)
    this.sun.target.position.copy(center)
    const view = this.sun.shadow.camera
    Object.assign(view, { left: -radius, right: radius, top: radius, bottom: -radius, near: 0.1, far: radius * 6 })
    view.updateProjectionMatrix()
  }

  private tick() {
    if (!this.content)
      return

    if (this.mode === 'fast') {
      this.renderer.render(this.scene, this.camera)
      return
    }
    if (this.stale) {
      void this.prepareTracer()
      return
    }
    if (!this.tracer || this.tracer.samples >= this.samples)
      return

    this.tracer.renderSample()
    this.onProgress(Math.min(Math.floor(this.tracer.samples), this.samples))
  }

  private async prepareTracer() {
    if (this.preparing)
      return

    this.preparing = true
    this.stale = false
    this.onProgress(0)
    // Until there's something better, the fast picture...
    this.renderer.render(this.scene, this.camera)
    try {
      if (!this.tracer) {
        // Only who asks for a realistic picture downloads the tracer...
        const { WebGLPathTracer } = await import('three-gpu-pathtracer')
        if (this.disposed)
          return
        this.tracer = new WebGLPathTracer(this.renderer)
        this.tracer.tiles.set(2, 2)
        this.tracer.bounces = 6
        this.tracer.filterGlossyFactor = 0.5
        this.tracer.renderDelay = 0
        this.tracer.fadeDuration = 0
        this.tracer.minSamples = 1
      }
      this.tracer.setScene(this.scene, this.camera)
    }
    catch (error) {
      this.mode = 'fast'
      this.applyMode()
      this.onError(error)
    }
    finally {
      this.preparing = false
    }
  }
}
