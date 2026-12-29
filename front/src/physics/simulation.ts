import type RAPIER from '@dimforge/rapier3d-compat'
import type { RigidBody, UnitImpulseJoint, World } from '@dimforge/rapier3d-compat'
import type { MechanismFrame, Quat, RigidTransform, TestLoad } from '@/engine/kinematics'
import type { Box, Vec3 } from '@/engine'
import type { FurniturePart, Material, Mounting } from '@/types'
import { MaterialSpec } from '@/domain/material'
import { ownBox, partBox } from '@/engine/geometry'
import { quaternionOf } from '@/engine/rotation'
import { applyTransform, loadPoint, rotate, scale, transformAt } from '@/engine/kinematics'
import { clamp } from '@/lib/numbers'

type Rapier = typeof RAPIER

let loading: Promise<Rapier> | null = null

/** Rapier is ~2 MB of WebAssembly: load it only when the user turns physics on. */
export function loadRapier(): Promise<Rapier> {
  loading ??= import('@dimforge/rapier3d-compat').then(async (module) => {
    await module.default.init()
    return module.default
  })

  return loading
}

const STEP_S = 1 / 120
const MAX_STEPS_PER_FRAME = 8
const GRAVITY = 9.81
/** Below this height the test load is resting on the floor, not on the furniture. */
const LOAD_FLOOR_MM = 20
/** Horizontal pull at the top front, as in the tip-over test (≈ 5 kgf). */
export const PUSH_N = 50
/** How hard the "hand" follows the slider: natural frequency (rad/s) and the strongest push it gives. */
const HAND_OMEGA = 14
const HAND_MAX_TORQUE_NM = 40
const HAND_MAX_FORCE_N = 200

export type TiltStatus = 'stable' | 'tilting' | 'fallen'

export interface SimulationReadout {
  /** Angle of the carcass from upright, degrees. */
  tiltDeg: number
  maxTiltDeg: number
  status: TiltStatus
  /** Current opening of each mechanism (degrees or mm). */
  values: Map<string, number>
}

interface MovingBody {
  frame: MechanismFrame
  body: RigidBody
  joint: UnitImpulseJoint
  /** Inertia about the hinge (kg·m²) or mass (kg) for the hand's stiffness. */
  inertia: number
}

export interface SimulationSetup {
  parts: FurniturePart[]
  materials: Map<number, Material>
  frames: MechanismFrame[]
  /** Where the doors and drawers start. */
  values: Map<string, number>
  mounting: Mounting
}

/**
 * Rigid-body simulation of the furniture with Rapier: the carcass is one body
 * (free-standing furniture can tip; wall-mounted furniture is fixed), each door
 * or drawer is another body tied to it by a revolute or prismatic joint with the
 * mechanism's limits. A position motor plays the user's hand. Millimetres in,
 * metres inside.
 */
export class FurnitureSimulation {
  private readonly world: World
  private readonly carcass: RigidBody
  private readonly moving = new Map<string, MovingBody>()
  private readonly bodyOf = new Map<string, RigidBody>()
  private readonly boxes: Map<string, Box>
  private readonly topFront: Vec3
  private accumulator = 0
  private maxTilt = 0

  targets = new Map<string, number>()
  hold = true
  testLoad: TestLoad | null = null
  push = false

  private readonly rapier: Rapier

  constructor(rapier: Rapier, setup: SimulationSetup) {
    const { parts, materials, frames, values, mounting } = setup
    this.rapier = rapier
    this.world = new rapier.World({ x: 0, y: -GRAVITY, z: 0 })
    this.world.timestep = STEP_S
    this.boxes = new Map(parts.map(p => [p.uid, partBox(p)]))

    const floor = this.world.createRigidBody(rapier.RigidBodyDesc.fixed())
    this.world.createCollider(rapier.ColliderDesc.cuboid(20, 0.5, 20).setTranslation(0, -0.5, 0).setFriction(0.8), floor)
    if (mounting !== 'floor')
      this.world.createCollider(rapier.ColliderDesc.cuboid(20, 20, 0.5).setTranslation(0, 20, -0.5), floor)

    const movingUids = new Set(frames.flatMap(f => f.partUids))
    // Colliders are solid boxes: tubes get the density that gives the box their real (hollow) weight...
    const density = (part: FurniturePart) => {
      const extents: [number, number, number] = [part.width_mm, part.height_mm, part.depth_mm]
      return MaterialSpec.of(materials.get(part.material_id)).massKg(extents) / (extents[0] * extents[1] * extents[2] / 1e9)
    }

    this.carcass = this.world.createRigidBody(
      (mounting === 'floor' ? rapier.RigidBodyDesc.dynamic() : rapier.RigidBodyDesc.fixed()).setCanSleep(false),
    )
    for (const part of parts.filter(p => !movingUids.has(p.uid))) {
      this.addCollider(part, this.carcass, density(part))
      this.bodyOf.set(part.uid, this.carcass)
    }

    for (const frame of frames) {
      const start = transformAt(frame, values.get(frame.uid) ?? 0)
      const body = this.world.createRigidBody(
        rapier.RigidBodyDesc.dynamic()
          .setTranslation(...m(start.t))
          .setRotation(quat(start.q))
          .setCanSleep(false)
          .setAngularDamping(0.5)
          .setLinearDamping(0.5),
      )
      const members = parts.filter(p => frame.partUids.includes(p.uid))
      for (const part of members) {
        this.addCollider(part, body, density(part))
        this.bodyOf.set(part.uid, body)
      }

      const anchor = vec(m(frame.pivot))
      const params = frame.kind === 'hinge'
        ? rapier.JointData.revolute(anchor, anchor, vec(frame.axis))
        : rapier.JointData.prismatic(anchor, anchor, vec(frame.axis))
      const joint = this.world.createImpulseJoint(params, this.carcass, body, true) as UnitImpulseJoint
      const limit = frame.kind === 'hinge' ? (frame.limit * Math.PI) / 180 : frame.limit / 1000

      joint.setContactsEnabled(false)
      joint.setLimits(0, limit)
      joint.configureMotorModel(rapier.MotorModel.ForceBased)

      const mass = body.mass()
      const reach = frame.span / 1000
      this.moving.set(frame.uid, { frame, body, joint, inertia: frame.kind === 'hinge' ? (mass * reach * reach) / 3 : mass })
      this.targets.set(frame.uid, values.get(frame.uid) ?? 0)
    }

    const bounds = [...this.boxes.values()]
    this.topFront = [
      (Math.min(...bounds.map(b => b.min[0])) + Math.max(...bounds.map(b => b.max[0]))) / 2,
      Math.max(...bounds.map(b => b.max[1])),
      Math.max(...bounds.map(b => b.max[2])),
    ]

    this.applyHand()
  }

  /** Advances the simulation by the wall-clock time since the last frame. */
  step(dt: number) {
    this.accumulator = Math.min(this.accumulator + dt, STEP_S * MAX_STEPS_PER_FRAME)

    while (this.accumulator >= STEP_S) {
      this.applyLoads()
      this.world.step()
      this.accumulator -= STEP_S
    }

    this.maxTilt = Math.max(this.maxTilt, this.tilt())
  }

  setTarget(frameUid: string, value: number) {
    const moving = this.moving.get(frameUid)
    if (!moving)
      return

    this.targets.set(frameUid, clamp(value, 0, moving.frame.limit))
    this.applyHand()
  }

  setHold(hold: boolean) {
    this.hold = hold
    this.applyHand()
  }

  /** Every part's current transform, in furniture millimetres. */
  transforms(): Map<string, RigidTransform> {
    const result = new Map<string, RigidTransform>()

    for (const [uid, body] of this.bodyOf) {
      const r = body.rotation()
      const t = body.translation()
      result.set(uid, { q: [r.x, r.y, r.z, r.w], t: [t.x * 1000, t.y * 1000, t.z * 1000] })
    }

    return result
  }

  /** Where the test load hangs right now (mm), to draw it. */
  loadAt(): Vec3 | null {
    const moving = this.testLoad ? this.moving.get(this.testLoad.frameUid) : undefined
    if (!moving)
      return null

    return applyTransform(this.bodyTransform(moving.body), loadPoint(moving.frame, this.boxes, 0))
  }

  readout(): SimulationReadout {
    const tiltDeg = this.tilt()
    const values = new Map<string, number>()

    for (const [uid, moving] of this.moving)
      values.set(uid, this.valueOf(moving))

    return {
      tiltDeg,
      maxTiltDeg: this.maxTilt,
      status: this.maxTilt > 20 ? 'fallen' : tiltDeg > 0.5 ? 'tilting' : 'stable',
      values,
    }
  }

  dispose() {
    this.world.free()
  }

  private addCollider(part: FurniturePart, body: RigidBody, density: number) {
    const box = ownBox(part)
    const half = [0, 1, 2].map(a => Math.max((box.max[a]! - box.min[a]!) / 2000, 0.0005)) as Vec3
    const center = [0, 1, 2].map(a => (box.max[a]! + box.min[a]!) / 2000) as Vec3

    this.world.createCollider(
      this.rapier.ColliderDesc.cuboid(...half).setTranslation(...center).setRotation(quat(quaternionOf(part.rotation))).setDensity(density).setFriction(0.6),
      body,
    )
  }

  /** The hand holds each door/drawer at its slider value; let go, the joints only have a little friction. */
  private applyHand() {
    for (const [uid, { frame, joint, inertia }] of this.moving) {
      if (!this.hold) {
        joint.setMotorMaxForce(frame.kind === 'hinge' ? 0.5 : 2)
        joint.configureMotorVelocity(0, inertia * 2)
        continue
      }

      const target = this.targets.get(uid) ?? 0
      const position = frame.kind === 'hinge' ? (target * Math.PI) / 180 : target / 1000
      joint.setMotorMaxForce(frame.kind === 'hinge' ? HAND_MAX_TORQUE_NM : HAND_MAX_FORCE_N)
      joint.configureMotorPosition(position, inertia * HAND_OMEGA * HAND_OMEGA, inertia * 2 * HAND_OMEGA)
    }
  }

  private applyLoads() {
    // `resetForces` keeps the torques that `addForceAtPoint` added; without `resetTorques` they pile up every step...
    for (const body of [this.carcass, ...[...this.moving.values()].map(m => m.body)]) {
      body.resetForces(true)
      body.resetTorques(true)
    }

    const moving = this.testLoad ? this.moving.get(this.testLoad.frameUid) : undefined
    const at = moving && applyTransform(this.bodyTransform(moving.body), loadPoint(moving.frame, this.boxes, 0))
    // Someone leaning on the drawer stops pushing once it reaches the floor...
    if (moving && at && this.testLoad && at[1] > LOAD_FLOOR_MM)
      moving.body.addForceAtPoint({ x: 0, y: -this.testLoad.kg * GRAVITY, z: 0 }, vec(m(at)), true)

    if (this.push && this.carcass.isDynamic()) {
      const at = applyTransform(this.bodyTransform(this.carcass), this.topFront)
      this.carcass.addForceAtPoint({ x: 0, y: 0, z: PUSH_N }, vec(m(at)), true)
    }
  }

  private bodyTransform(body: RigidBody): RigidTransform {
    const r = body.rotation()
    const t = body.translation()
    return { q: [r.x, r.y, r.z, r.w], t: [t.x * 1000, t.y * 1000, t.z * 1000] }
  }

  /** Joint coordinate from the two bodies' poses: angle about the hinge, or travel along the slide. */
  private valueOf({ frame, body }: MovingBody): number {
    const c = this.bodyTransform(this.carcass)
    const d = this.bodyTransform(body)
    const inverse: Quat = [-c.q[0], -c.q[1], -c.q[2], c.q[3]]

    if (frame.kind === 'hinge') {
      const rel = multiply(inverse, d.q)
      const along = rel[0] * frame.axis[0] + rel[1] * frame.axis[1] + rel[2] * frame.axis[2]
      return (2 * Math.atan2(along, rel[3]) * 180) / Math.PI
    }

    const offset = rotate(inverse, [d.t[0] - c.t[0], d.t[1] - c.t[1], d.t[2] - c.t[2]])
    return offset[0] * frame.axis[0] + offset[1] * frame.axis[1] + offset[2] * frame.axis[2]
  }

  private tilt(): number {
    const r = this.carcass.rotation()
    return (2 * Math.acos(Math.min(1, Math.abs(r.w))) * 180) / Math.PI
  }
}

function m(v: Vec3): Vec3 {
  return scale(v, 1 / 1000)
}

function vec(v: Vec3) {
  return { x: v[0], y: v[1], z: v[2] }
}

function quat(q: Quat) {
  return { x: q[0], y: q[1], z: q[2], w: q[3] }
}

function multiply(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a
  const [bx, by, bz, bw] = b
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ]
}

