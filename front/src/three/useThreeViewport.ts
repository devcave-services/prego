import type { ViewportPalette } from './theme'
import type { Ref } from 'vue'
import { useEventListener } from '@vueuse/core'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { disposeObject } from './dispose'
import { createEnvironment } from './environment'
import { addLights, applyLightPalette, Ground } from './scene'
import { NIGHT_PALETTE, useViewportPalette } from './theme'

export type ViewMode = '3d' | '2d'

const CLICK_TOLERANCE_PX = 5
const ORTHO_HEIGHT = 50

/**
 * Owns a renderer, a perspective + top-down orthographic camera pair with orbit
 * controls, the render loop, resizing and full disposal on unmount.
 */
export function useThreeViewport(container: Ref<HTMLElement | null>) {
  const scene = new THREE.Scene()
  const themePalette = useViewportPalette()
  /** Nearly dark, for the lamps of a house to show; never on the plan, which is read as a drawing. */
  const night = ref(false)
  const palette = computed(() => (night.value ? NIGHT_PALETTE : themePalette.value))
  scene.background = new THREE.Color(palette.value.background)

  // Metal and lacquer are mostly reflections: without surroundings they look like flat plastic...
  const environment = createEnvironment('studio')
  scene.environment = environment

  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.domElement.classList.add('block', 'size-full', 'outline-none')

  const perspective = new THREE.PerspectiveCamera(45, 1, 0.05, 200)
  perspective.position.set(2.5, 2, 3)

  const orthographic = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.05, 200)
  orthographic.position.set(0, ORTHO_HEIGHT, 0.001)

  const orbit = new OrbitControls(perspective, renderer.domElement)
  orbit.enableDamping = true
  orbit.maxPolarAngle = Math.PI / 2 - 0.02

  const planOrbit = new OrbitControls(orthographic, renderer.domElement)
  planOrbit.enableRotate = false
  planOrbit.enableDamping = true
  planOrbit.screenSpacePanning = true
  planOrbit.enabled = false

  const lights = addLights(scene)
  const paletteHandlers: Array<(palette: ViewportPalette) => void> = []
  const grounds: Ground[] = []

  watch(palette, (next) => {
    ;(scene.background as THREE.Color).set(next.background)
    applyLightPalette(lights, next)
    scene.environmentIntensity = next.environmentIntensity
    grounds.forEach(ground => ground.setPalette(next))
    paletteHandlers.forEach(handler => handler(next))
  }, { immediate: true })

  const mode = ref<ViewMode>('3d')
  /** What the plan has to show, in metres. Kept because the panel gets its real width only after the first `frame`. */
  let planExtent = { width: 10, depth: 10 }
  let resizeObserver: ResizeObserver | undefined
  const clickHandlers: Array<(event: PointerEvent) => void> = []
  const frameHandlers: Array<(dt: number) => void> = []
  const clock = new THREE.Clock()

  function activeCamera(): THREE.PerspectiveCamera | THREE.OrthographicCamera {
    return mode.value === '3d' ? perspective : orthographic
  }

  function activeOrbit(): OrbitControls {
    return mode.value === '3d' ? orbit : planOrbit
  }

  function setMode(next: ViewMode) {
    mode.value = next
    // The plan is read flat, from straight above: shadows there are only smudges...
    lights.sun.castShadow = next === '3d'
    orbit.enabled = next === '3d'
    planOrbit.enabled = next === '2d'
  }

  /** Lets a TransformControls drag without the orbit controls fighting it. */
  function setOrbitEnabled(enabled: boolean) {
    orbit.enabled = enabled && mode.value === '3d'
    planOrbit.enabled = enabled && mode.value === '2d'
  }

  /** While something is being drawn with the left button, the right one turns the 3D view (and pans the plan). */
  function setDrawing(drawing: boolean) {
    orbit.mouseButtons = drawing
      ? { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE }
      : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
    planOrbit.mouseButtons = { LEFT: drawing ? null : THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
  }

  function resize() {
    const el = container.value
    if (!el)
      return

    const width = Math.max(el.clientWidth, 1)
    const height = Math.max(el.clientHeight, 1)
    const aspect = width / height

    renderer.setSize(width, height, false)
    perspective.aspect = aspect
    perspective.updateProjectionMatrix()
    updateOrthoFrustum(aspect)
    // Resizing clears the canvas, and the next frame comes too late: dragging a panel border would flicker...
    renderer.render(scene, activeCamera())
  }

  function updateOrthoFrustum(aspect = perspective.aspect) {
    const height = Math.max(planExtent.depth, planExtent.width / aspect)

    orthographic.top = height / 2
    orthographic.bottom = -height / 2
    orthographic.left = (-height * aspect) / 2
    orthographic.right = (height * aspect) / 2
    orthographic.updateProjectionMatrix()
  }

  /** Points both cameras at a bounding box, the perspective one looking from `from`. */
  function frame(box: THREE.Box3, padding = 1.35, from = new THREE.Vector3(0.9, 0.75, 1.2)) {
    if (box.isEmpty())
      return

    const center = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3())
    const radius = Math.max(size.length() / 2, 0.3)
    const distance = (radius * padding) / Math.sin(THREE.MathUtils.degToRad(perspective.fov / 2))
    const direction = from.clone().normalize()

    perspective.position.copy(center).addScaledVector(direction, distance)
    orbit.target.copy(center)
    orbit.update()

    planExtent = { width: size.x * padding, depth: size.z * padding }
    orthographic.zoom = 1
    orthographic.position.set(center.x, ORTHO_HEIGHT, center.z + 0.001)
    planOrbit.target.set(center.x, 0, center.z)
    updateOrthoFrustum()
    planOrbit.update()
  }

  /** A ray from the active camera through the pointer. */
  function raycaster(event: PointerEvent): THREE.Raycaster {
    const rect = renderer.domElement.getBoundingClientRect()
    const pointer = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    )
    const caster = new THREE.Raycaster()
    caster.setFromCamera(pointer, activeCamera())

    return caster
  }

  /** Raycasts from a pointer event against `objects`. */
  function pick(event: PointerEvent, objects: THREE.Object3D[]): THREE.Intersection | undefined {
    return raycaster(event).intersectObjects(objects, true).find(hit => hit.object.visible && hit.object.type === 'Mesh')
  }

  /** Adds a ground grid that follows the theme. */
  function addGround(size: number): Ground {
    const ground = new Ground(size, palette.value)
    grounds.push(ground)
    scene.add(ground)

    return ground
  }

  /** Runs `handler` whenever the theme changes (labels, walls and other themed objects rebuild there). */
  function onPalette(handler: (palette: ViewportPalette) => void) {
    paletteHandlers.push(handler)
  }

  /** Runs `handler` before every render with the seconds since the previous frame. */
  function onFrame(handler: (dt: number) => void) {
    frameHandlers.push(handler)
  }

  /** Registers a handler for clicks (any button) that are not the end of an orbit drag. */
  function onClick(handler: (event: PointerEvent) => void) {
    clickHandlers.push(handler)
  }

  let pointerDown: { x: number, y: number } | null = null
  const handlePointerDown = (event: PointerEvent) => {
    pointerDown = { x: event.clientX, y: event.clientY }
  }
  const handlePointerUp = (event: PointerEvent) => {
    if (!pointerDown)
      return

    const moved = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y)
    pointerDown = null

    if (moved <= CLICK_TOLERANCE_PX)
      clickHandlers.forEach(handler => handler(event))
  }

  // A number still being typed belongs to what's selected now, not to what this click is about to pick or drag...
  useEventListener(container, 'pointerdown', () => (document.activeElement as HTMLElement | null)?.blur(), { capture: true })

  onMounted(() => {
    container.value?.appendChild(renderer.domElement)
    renderer.domElement.addEventListener('pointerdown', handlePointerDown)
    renderer.domElement.addEventListener('pointerup', handlePointerUp)

    resizeObserver = new ResizeObserver(resize)
    if (container.value)
      resizeObserver.observe(container.value)
    resize()

    renderer.setAnimationLoop(() => {
      const dt = Math.min(clock.getDelta(), 0.1)
      frameHandlers.forEach(handler => handler(dt))
      activeOrbit().update()
      renderer.render(scene, activeCamera())
    })
  })

  onBeforeUnmount(() => {
    renderer.setAnimationLoop(null)
    resizeObserver?.disconnect()
    renderer.domElement.removeEventListener('pointerdown', handlePointerDown)
    renderer.domElement.removeEventListener('pointerup', handlePointerUp)
    orbit.dispose()
    planOrbit.dispose()
    disposeObject(scene)
    environment.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  })

  return {
    scene,
    palette,
    night,
    addGround,
    onPalette,
    renderer,
    perspective,
    orthographic,
    mode,
    activeCamera,
    setMode,
    setOrbitEnabled,
    setDrawing,
    frame,
    pick,
    raycaster,
    onClick,
    onFrame,
  }
}

export type ThreeViewport = ReturnType<typeof useThreeViewport>
