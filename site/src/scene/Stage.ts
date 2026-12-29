import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { HammerScene } from './HammerScene'
import { createSurfaces, ramp } from './materials'
import { RoomScene } from './RoomScene'
import { Sideboard } from './Sideboard'

interface Shot {
  /** Colour behind the scene, as in the section's own CSS. */
  background: string
  target: [number, number, number]
  /** Degrees around (0 = from the front) and above. */
  around: number
  above: number
  /** Metres that must fit across the free part of the screen. */
  fits: [width: number, height: number]
}

/** One per section, in the page's order. Time runs with the scroll: at 2, the middle of the third section. */
const SHOTS: Shot[] = [
  { background: '#c9732e', target: [0.1, 0.16, 0], around: 16, above: 17, fits: [0.95, 0.72] },
  { background: '#efe6df', target: [0, 0.98, 0], around: 32, above: 13, fits: [2.95, 2.2] },
  { background: '#c2aea5', target: [0, 0.42, 0.2], around: 28, above: 19, fits: [2.1, 1.45] },
  { background: '#331d14', target: [0, 0.42, 0], around: -24, above: 14, fits: [1.75, 1.25] },
  { background: '#c2955a', target: [0, 0, 0], around: 0, above: 62, fits: [6.5, 4.6] },
  { background: '#efe6df', target: [-0.05, 0.95, 0.7], around: 33, above: 20, fits: [4.8, 3.2] },
]

const FOV = 28
const WIDE = 900

/** Draws the page's scenes in one canvas, only while it's on screen and something changes. */
export class Stage {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 60)
  private readonly sun = new THREE.DirectionalLight('#fff4e6', 1.9)
  private readonly shadow = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.22 }))
  private readonly hammer: HammerScene
  private readonly sideboard: Sideboard
  private readonly room: RoomScene
  private readonly background = new THREE.Color(SHOTS[0]!.background)
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)')
  private time = 0
  private goal = 0
  private onScreen = true
  private stale = true
  private frame = 0
  private last = 0

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    this.renderer.shadowMap.enabled = true
    this.renderer.toneMapping = THREE.NoToneMapping
    this.scene.background = this.background

    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.5
    pmrem.dispose()

    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.01
    this.shadow.rotation.x = -Math.PI / 2
    this.shadow.position.y = -0.002
    this.shadow.receiveShadow = true

    const surfaces = createSurfaces(() => this.redraw())
    this.hammer = new HammerScene(surfaces)
    this.sideboard = new Sideboard(surfaces)
    this.room = new RoomScene(surfaces)
    this.scene.add(this.sun, this.sun.target, this.shadow, this.hammer.group, this.sideboard.group, this.room.group)

    new IntersectionObserver(([entry]) => {
      this.onScreen = entry!.isIntersecting
      this.redraw()
    }).observe(canvas)
    new ResizeObserver(() => this.redraw()).observe(canvas)
  }

  /** Where the scroll is, in sections. */
  goTo(time: number): void {
    // Without motion, each section has its picture and nothing happens in between...
    this.goal = this.still.matches ? Math.round(time) : time
    this.redraw()
  }

  strike(): void {
    this.hammer.strike()
    this.redraw()
  }

  private redraw(): void {
    this.stale = true
    if (!this.frame && this.onScreen)
      this.frame = requestAnimationFrame(now => this.tick(now, true))
  }

  private tick(now: number, first = false): void {
    this.frame = 0
    if (!this.onScreen)
      return
    const dt = first ? 1 / 60 : Math.min((now - this.last) / 1000, 0.1)
    this.last = now

    const away = this.goal - this.time
    this.time = this.still.matches || Math.abs(away) < 0.0005 ? this.goal : this.time + away * (1 - Math.exp(-dt * 7))
    const fading = this.fade(dt)
    this.hammer.advance(this.still.matches ? 1 : dt)
    this.stale = false
    this.draw()

    if (this.time !== this.goal || fading || this.hammer.busy || this.stale)
      this.frame = requestAnimationFrame(next => this.tick(next))
  }

  /** The colour changes at the border between two sections, quickly: their texts are never on the wrong one. */
  private fade(dt: number): boolean {
    const wanted = new THREE.Color(SHOTS[Math.round(this.goal)]!.background)
    const { background: is } = this
    is.lerp(wanted, this.still.matches ? 1 : 1 - Math.exp(-dt * 9))
    if (Math.abs(is.r - wanted.r) + Math.abs(is.g - wanted.g) + Math.abs(is.b - wanted.b) > 0.004)
      return true
    is.copy(wanted)

    return false
  }

  private draw(): void {
    const t = this.time
    const hammer = 1 - ramp(t, 0.3, 0.6)
    this.hammer.group.visible = hammer > 0.001
    this.hammer.group.scale.setScalar(Math.max(hammer, 0.001))
    this.sideboard.group.visible = t > 0.4
    this.sideboard.group.scale.setScalar(Math.max(ramp(t, 0.4, 0.75), 0.001))
    this.sideboard.update({
      exploded: 1 - ramp(t, 1.12, 1.62),
      open: ramp(t, 1.6, 1.95) - ramp(t, 2.25, 2.55),
      xray: ramp(t, 2.55, 2.9) - ramp(t, 3.2, 3.45),
      cut: ramp(t, 3.35, 3.92) - ramp(t, 4.2, 4.75),
    })
    this.room.update(ramp(t, 4.55, 5))
    ;(this.shadow.material as THREE.ShadowMaterial).opacity = 0.22 * (1 - (ramp(t, 2.55, 2.9) - ramp(t, 3.2, 3.45)) * 0.8)

    this.aim(t)
    this.renderer.render(this.scene, this.camera)
  }

  private aim(t: number): void {
    const { clientWidth: width, clientHeight: height } = this.canvas
    const ratio = Math.min(devicePixelRatio, 1.75)
    if (this.canvas.width !== Math.floor(width * ratio) || this.canvas.height !== Math.floor(height * ratio)) {
      this.renderer.setPixelRatio(ratio)
      this.renderer.setSize(width, height, false)
    }

    const from = SHOTS[Math.floor(t)]!
    const to = SHOTS[Math.min(Math.floor(t) + 1, SHOTS.length - 1)]!
    const way = ramp(t % 1, 0.2, 0.8)
    const mix = (a: number, b: number) => a + (b - a) * way

    // The text takes the left of a wide screen, and the bottom of a narrow one...
    const wide = width >= WIDE
    const free = wide ? { width: width * 0.56, height: height * 0.92 } : { width: width * 0.96, height: height * 0.5 }
    const tangent = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * 2
    const distance = (shot: Shot) => Math.max(shot.fits[0] / (free.width / height), shot.fits[1] / (free.height / height)) / tangent

    const target = new THREE.Vector3(...from.target).lerp(new THREE.Vector3(...to.target), way)
    const [around, above] = [mix(from.around, to.around), mix(from.above, to.above)].map(THREE.MathUtils.degToRad) as [number, number]
    // Sizes go from half a metre to six: mixed by ratio, or the big one would take over at once...
    const far = Math.exp(mix(Math.log(distance(from)), Math.log(distance(to))))
    this.camera.position.set(Math.sin(around) * Math.cos(above), Math.sin(above), Math.cos(around) * Math.cos(above)).multiplyScalar(far).add(target)
    this.camera.lookAt(target)
    this.camera.aspect = width / height
    this.camera.setViewOffset(width, height, wide ? -width * 0.2 : 0, wide ? -height * 0.03 : height * 0.2, width, height)

    // Shadows as sharp as the scene is small...
    const reach = Math.max(1, far * 0.36)
    this.sun.position.set(target.x - reach * 0.7, target.y + reach * 2, target.z + reach * 1.3)
    this.sun.target.position.copy(target)
    const { camera } = this.sun.shadow
    Object.assign(camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.01, far: reach * 6 })
    camera.updateProjectionMatrix()
  }
}
