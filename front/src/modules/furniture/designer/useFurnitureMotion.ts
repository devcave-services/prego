import type { Ref } from 'vue'
import type { ResolvedMechanism } from '@/engine'
import type { RigidTransform, TestLoad } from '@/engine/kinematics'
import type { SimulationReadout } from '@/physics/simulation'
import type { FurnitureInput, Material } from '@/types'
import { useIntervalFn } from '@vueuse/core'
import { computed, markRaw, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { toast } from 'vue-sonner'
import { createMotionScene, partTransforms, poseStatics, sweep } from '@/engine/kinematics'
import { FurnitureSimulation, loadRapier } from '@/physics/simulation'
import { useSettingsStore } from '@/stores'

/** A child leaning on an open door or drawer, as in the furniture tip-over standards. */
export const TEST_LOAD_KG = 22

export type PhysicsState = 'off' | 'loading' | 'running'

/**
 * State of the designer's "Testar" mode: where each door and drawer is, what
 * stopped it, the statics in that pose and, optionally, a live Rapier simulation.
 */
export function useFurnitureMotion(
  furniture: Ref<FurnitureInput | null>,
  mechanisms: Ref<ResolvedMechanism[]>,
  materials: Ref<Map<number, Material>>,
) {
  const settings = useSettingsStore()
  const active = ref(false)
  const values = ref(new Map<string, number>())
  const blockers = ref(new Map<string, string>())
  /** Mechanism moved last: the test load hangs on it. */
  const focus = ref<string | null>(null)
  const loaded = ref(false)
  const physics = ref(false)
  const physicsState = ref<PhysicsState>('off')
  const push = ref(false)
  const hold = ref(true)
  const simulation = shallowRef<FurnitureSimulation | null>(null)
  const readout = ref<SimulationReadout | null>(null)

  const scene = computed(() => furniture.value
    ? createMotionScene(furniture.value.parts, mechanisms.value, furniture.value.mounting)
    : null)
  const frames = computed(() => scene.value?.frames ?? [])
  const testLoad = computed<TestLoad | null>(() => loaded.value && focus.value ? { frameUid: focus.value, kg: TEST_LOAD_KG } : null)
  const transforms = computed<Map<string, RigidTransform>>(() => active.value && !simulation.value
    ? partTransforms(frames.value, values.value)
    : new Map())
  const statics = computed(() => active.value && furniture.value
    ? poseStatics(furniture.value, materials.value, frames.value, values.value, testLoad.value, settings.analysis)
    : null)

  /** Moves a door/drawer toward `target`; without physics it stops where it would hit something. */
  function move(uid: string, target: number) {
    focus.value = uid

    if (simulation.value) {
      simulation.value.setTarget(uid, target)
      return
    }
    if (!scene.value)
      return

    const result = sweep(scene.value, uid, values.value.get(uid) ?? 0, target, values.value)
    values.value = new Map(values.value).set(uid, result.value)

    const next = new Map(blockers.value)
    if (result.blocker)
      next.set(uid, result.blocker)
    else
      next.delete(uid)
    blockers.value = next
  }

  function openAll() {
    const first = focus.value
    for (const frame of frames.value)
      move(frame.uid, frame.limit)
    focus.value = first ?? frames.value[0]?.uid ?? null
  }

  function closeAll() {
    const first = focus.value
    for (const frame of [...frames.value].reverse())
      move(frame.uid, 0)
    focus.value = first
  }

  async function startPhysics() {
    physicsState.value = 'loading'
    try {
      const rapier = await loadRapier()
      if (!physics.value || !furniture.value)
        return

      simulation.value?.dispose()
      const created = new FurnitureSimulation(rapier, {
        parts: furniture.value.parts,
        materials: materials.value,
        frames: frames.value,
        values: values.value,
        mounting: furniture.value.mounting,
      })
      created.testLoad = testLoad.value
      created.push = push.value
      created.setHold(hold.value)
      simulation.value = markRaw(created)
      blockers.value = new Map()
      physicsState.value = 'running'
    }
    catch (error) {
      physics.value = false
      physicsState.value = 'off'
      toast.error('Não foi possível iniciar a física.', { description: String(error) })
    }
  }

  function stopPhysics() {
    simulation.value?.dispose()
    simulation.value = null
    readout.value = null
    physicsState.value = 'off'
  }

  /** Back to everything closed and upright. */
  function reset() {
    values.value = new Map()
    blockers.value = new Map()
    if (physics.value)
      void startPhysics()
  }

  watch(physics, on => (on ? startPhysics() : stopPhysics()))
  watch(testLoad, (load) => {
    if (simulation.value)
      simulation.value.testLoad = load
  })
  watch(push, (on) => {
    if (simulation.value)
      simulation.value.push = on
  })
  watch(hold, on => simulation.value?.setHold(on))

  // Edits to the furniture while testing rebuild the world from the current pose...
  watch(scene, () => {
    const known = new Set(frames.value.map(f => f.uid))
    values.value = new Map([...values.value].filter(([uid]) => known.has(uid)))
    if (focus.value && !known.has(focus.value))
      focus.value = null
    if (simulation.value)
      void startPhysics()
  })

  watch(active, (on) => {
    if (on)
      return

    physics.value = false
    values.value = new Map()
    blockers.value = new Map()
    loaded.value = false
    push.value = false
    hold.value = true
  })

  useIntervalFn(() => {
    if (!simulation.value)
      return

    readout.value = simulation.value.readout()
    values.value = new Map(readout.value.values)
  }, 100)

  onScopeDispose(() => simulation.value?.dispose())

  return {
    active,
    values,
    blockers,
    focus,
    loaded,
    physics,
    physicsState,
    push,
    hold,
    simulation,
    readout,
    frames,
    transforms,
    statics,
    move,
    openAll,
    closeAll,
    reset,
  }
}

export type FurnitureMotion = ReturnType<typeof useFurnitureMotion>
