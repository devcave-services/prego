import type { ManualFixing } from './manual'
import type { HardwareSize } from '@/domain/standards'
import type { FasteningSettings, FurniturePart, HardwareKind, JoinMethod, JointOverride, LoadProfile, Mechanism, Mounting } from '@/types'

/** Furniture-space coordinates in millimetres: X = width, Y = up, Z = depth (front faces +Z). */
export type Vec3 = [number, number, number]
export type Axis = 0 | 1 | 2

export interface Box {
  min: Vec3
  max: Vec3
}

export type Level = 'ok' | 'info' | 'warning' | 'error'

/** `stay` = gas strut or lid stay that holds a flap door open; `weld` counts weld beads. */
export type FastenerKind = Exclude<HardwareKind, 'handle' | 'other'>

/** Every way the engine joins things: the user-pickable ones plus hardware the mechanisms and supports bring. */
export type JointMethod =
  | Exclude<JoinMethod, 'none'>
  | 'hinges'
  | 'pins'
  | 'slides'
  | 'bearing'
  | 'wall_anchors'
  | 'contact'
  | 'manual'

/** A fastener drawn in 3D: a segment from head to tip, in furniture millimetres. */
export interface FastenerMarker {
  kind: FastenerKind
  head: Vec3
  tip: Vec3
  radius: number
}

export interface FastenerLine {
  kind: FastenerKind
  /** What it's called in the lists. */
  spec: string
  /** What it's looked up by among the registered materials. */
  size: HardwareSize
  quantity: number
}

export interface Joint {
  id: string
  /** Sorted part uids joined by "|", for part-to-part joints the user can override. */
  key?: string
  method: JointMethod
  /** What the engine would pick on its own (absent for doors, drawers and supports). */
  auto?: JointMethod
  /** Methods that make sense for this pair, offered in the joint editor. */
  options?: JoinMethod[]
  /** The user changed the method, count or size of this joint. */
  overridden?: boolean
  /** Part the fasteners go through, or the moving part (door, drawer). */
  a: string
  /** Receiving part, or the building itself. */
  b: string | 'floor' | 'wall'
  /** Whether the joint holds the part in place (a door closing against the carcass does not). */
  structural: boolean
  fastener: FastenerLine | null
  /** Extra hardware the joint needs (e.g. the screws of each hinge). */
  extras: FastenerLine[]
  markers: FastenerMarker[]
  level: Level
  notes: string[]
  /** Where the two parts touch (absent for floor/wall supports). */
  contact?: { axis: Axis, patch: Box, miter?: boolean }
}

export type CheckCode =
  | 'floating'
  | 'no_floor'
  | 'no_wall'
  | 'collision'
  | 'sag'
  | 'bending'
  | 'joint_load'
  | 'cantilever'
  | 'tipping'
  | 'anti_tip'
  | 'wall_anchor'
  | 'hinge'
  | 'door_width'
  | 'drawer_slide'
  | 'drawer_rub'
  | 'thin_edge'
  | 'butt_joint'
  | 'racking'
  | 'behind_wall'
  | 'door_gap'
  | 'short_screw'
  | 'buckling'
  | 'slender'
  | 'cut'
  | 'fixing'

export interface Check {
  id: string
  level: Exclude<Level, 'ok'>
  code: CheckCode
  title: string
  message: string
  part_uids: string[]
  /** The number behind the verdict, e.g. "flecha 4,2 mm (limite 3,1 mm)". */
  metric?: string
  /** What to do about it. */
  hint?: string
  /** Changes to the parts that solve it, for a one-click fix. */
  fix?: CheckFix
}

/** One face of a part moved `by` mm along `axis` (`side` 1 = the max face). */
export interface FaceShift {
  uid: string
  axis: Axis
  side: 1 | -1
  by: number
}

export interface CheckFix {
  label: string
  shifts: FaceShift[]
}

/** The body of a drawer slide, filling the gap between the box and the side. */
export interface SlideRail {
  /** Drawer part it's screwed to, so it follows the drawer when it opens. */
  part_uid: string
  box: Box
}

export interface AnalysisStats {
  /** Self weight of all parts. */
  weight_kg: number
  /** Expected content on horizontal surfaces, from the load profile. */
  content_kg: number
  /** Centre of mass of the empty furniture. */
  center_of_mass: Vec3
  fasteners: number
}

/** A hinge or slide as the engine understood it: explicit ones from the furniture plus the ones it inferred. */
export interface ResolvedMechanism extends Mechanism {
  /** Inferred from the part's role (not saved in the furniture yet). */
  auto: boolean
  /** Door or drawer-front name, for the UI. */
  name: string
  /** Hinges actually used (from `count` or the hinge-maker table). */
  hinges: number
}

export interface Analysis {
  joints: Joint[]
  mechanisms: ResolvedMechanism[]
  /** Drawer slides, drawn in 3D. */
  rails: SlideRail[]
  fasteners: FastenerLine[]
  /** Fasteners the user placed, as they turned out. */
  fixings: ManualFixing[]
  checks: Check[]
  /** Parts connected to the floor or the wall through structural joints. */
  supported: Set<string>
  /** Worst problem level per part, used to tint the 3D view. */
  partLevels: Map<string, 'warning' | 'error'>
  stats: AnalysisStats
}

export interface AnalysisInput {
  parts: FurniturePart[]
  mounting: Mounting
  load_profile: LoadProfile
  mechanisms?: Mechanism[]
  fastening?: FasteningSettings
  joint_overrides?: JointOverride[]
}
