// Written by the API's `laravel front:contract`. Don't edit it by hand.

export interface Accessory {
  material_id: number
  quantity: number
}

/** Who is signed in, the tenants they may act for and the ones that asked them to join. */
export interface Account {
  user: User
  tenants: TenantOption[]
  invitations: ReceivedInvitation[]
}

/** What a recipe turned into: parts that already touch, and what makes some of them move. */
export interface Assembly {
  parts: Part[]
  mechanisms: Mechanism[]
  /** Joints that aren't fastened the usual way. */
  joint_overrides: JointOverride[]
}

/** One part, or a row of alike ones. */
export interface BoardStep {
  /** `{n}` stands for the number of a repeated part. */
  name: string
  role: PartRole
  material: MaterialSlot
  /** Its lower left back corner: x, y, z. */
  at: [Formula, Formula, Formula]
  /** Width, height and depth. */
  size: [Formula, Formula, Formula]
  /** How many there are; one without it. */
  repeat?: Formula | null
  /** Left out when this is 0. */
  when?: Formula | null
  hinge?: Hinge | null
  joint?: JointTo | null
}

/** Cells for bottles lying down. */
export interface BottlesStep {
  at: [Formula, Formula, Formula]
  size: [Formula, Formula, Formula]
  across: Formula
  up: Formula
}

/** What came out of an order. */
export type Build = Assembly | { error: string }

export interface BuildInput {
  orders: BuildOrder[]
}

/**
 * Something to build: a module of the catalog by its `module_id`, a piece of the designer's palette by its `piece_id`
 * (the size is the space it goes in), or a `recipe`.
 */
export interface BuildOrder {
  module_id: number | null
  piece_id: number | null
  recipe: Recipe | null
  width_mm: number
  height_mm: number
  depth_mm: number
  /**
   * Values for the `params` of the module or recipe; those left out take their defaults. A front takes `beside_left`
   * and `beside_right`, 1 when there's another one on that side.
   */
  params: Record<string, number>
  /** Sheet for the carcass, doors and drawers, instead of the usual one. */
  material_id: number | null
  /** Sheet for backs and drawer bottoms, instead of the usual one. */
  back_material_id: number | null
  /** Tube or profile, instead of the usual one. */
  tube_material_id: number | null
  /** Room each drawer slide needs on its side, when it isn't the usual. */
  clearance_mm: number | null
  /** The existing part a piece goes on, for its joints. */
  host_uid: string | null
  /** Builds in made-up materials, for a picture. */
  sketch: boolean
}

/** A module as the tenant gets it: at its usual size, in the tenant's materials. */
export interface BuiltModule {
  id: number
  tenant_id: number | null
  key: string
  position: number
  name: string
  description: string | null
  section: ModuleSection
  /** Keys of the room types it's for; empty for all. */
  rooms: string[]
  width_mm: number
  height_mm: number
  depth_mm: number
  mounting: Mounting
  load_profile: LoadProfile
  /** How to build it at any size. Without one it's the fixed parts below. */
  recipe: Recipe | null
  /** What the recipe is built with; the tenant's usual sheet when nothing is chosen. */
  material_id: number | null
  back_material_id: number | null
  parts: Part[]
  mechanisms: Mechanism[]
  accessories: Accessory[]
  fastening: Fastening
  joint_overrides: JointOverride[]
  decorations: SceneObject[]
  created_at: string
  updated_at: string
  origin: Origin
  /** Why it can't be built with what the tenant has. Its parts are only a picture then. */
  unavailable: string | null
}

/** A box with a front of doors, drawers and open space. */
export interface CabinetStep {
  /** Its corner; the origin without it. */
  at?: [Formula, Formula, Formula] | null
  /** The whole size without it. */
  size?: [Formula, Formula, Formula] | null
  top: CabinetTop
  /** Without a back when this is 0. */
  back?: Formula | null
  /** From left to right, with a divider between them. */
  columns: Column[]
}

export type CabinetTop = 'panel' | 'rails'

/** Something a recipe asks of its size. */
export interface Check {
  /** Fails when this is 0. */
  ensure: Formula
  message: string
}

export interface Column {
  /** Share of the width; 1 without it. */
  share?: Formula | null
  repeat?: Formula | null
  /** From the top down, as one looks at the cabinet. */
  rows: Row[]
}

/** A drawer on slides: its box fills a clear space, and its front stands before it. */
export interface DrawerStep {
  /** Corner of the clear space between the sides. */
  at: [Formula, Formula, Formula]
  size: [Formula, Formula, Formula]
  /** Left and bottom of the front. */
  front_at: [Formula, Formula]
  /** Width and height of the front. */
  front_size: [Formula, Formula]
}

/**
 * The furniture's default fastening: the front-end spaces screws `screw_spacing_mm` apart (nails `nail_spacing_mm`),
 * keeping them `edge_distance_mm` from the ends of the joint. Missing fields take their defaults.
 */
export interface Fastening {
  wood_method: WoodFastening
  metal_method: MetalFastening
  screw_spacing_mm: number
  edge_distance_mm: number
  nail_spacing_mm: number
}

/** A measurement or a count: a number, or arithmetic over the variables of a recipe. */
export type Formula = number | string

/**
 * A wall that isn't a room's side: a divider, a half wall or an angled one. It runs straight between two points of the
 * plan, centred on that line.
 */
export interface FreeWall {
  uid: string
  x1_mm: number
  z1_mm: number
  x2_mm: number
  z2_mm: number
  height_mm: number
}

export interface Furniture {
  id: number
  tenant_id: number
  name: string
  category: FurnitureCategory
  description: string | null
  width_mm: number
  height_mm: number
  depth_mm: number
  mounting: Mounting
  load_profile: LoadProfile
  parts: Part[]
  mechanisms: Mechanism[]
  accessories: Accessory[]
  fastening: Fastening
  joint_overrides: JointOverride[]
  decorations: SceneObject[]
  created_at: string
  updated_at: string
}

/** What a piece of furniture is for. */
export type FurnitureCategory = 'wardrobe' | 'shelf' | 'cabinet' | 'table' | 'desk' | 'nightstand' | 'niche' | 'bed' | 'other'

export interface FurnitureInput {
  name: string
  category: FurnitureCategory
  description: string | null
  width_mm: number
  height_mm: number
  depth_mm: number
  mounting: Mounting
  load_profile: LoadProfile
  parts: Part[]
  mechanisms: Mechanism[]
  accessories: Accessory[]
  fastening: Fastening
  joint_overrides: JointOverride[]
  /** Imported 3D models shown on the furniture, such as a vase on a shelf. They are never built, cut or priced. */
  decorations: SceneObject[]
}

export interface FurnitureModuleInput {
  name: string
  description: string | null
  section: ModuleSection
  /** Keys of room types; empty shows the module in every room. */
  rooms: string[]
  width_mm: number
  height_mm: number
  depth_mm: number
  mounting: Mounting
  load_profile: LoadProfile
  /** How to build it at any size. The parts, mechanisms and joints sent along with it are left out: it makes its own. */
  recipe: Recipe | null
  /** Sheet the recipe is built with; the tenant's usual one without it. */
  material_id: number | null
  back_material_id: number | null
  parts: Part[]
  mechanisms: Mechanism[]
  accessories: Accessory[]
  fastening: Fastening
  joint_overrides: JointOverride[]
  decorations: SceneObject[]
}

/** What a piece of hardware is, both in the standards and among a tenant's materials. */
export type HardwareKind =
  | 'screw'
  | 'nail'
  | 'rivet'
  | 'dowel'
  | 'minifix'
  | 'hinge'
  | 'slide'
  | 'bracket'
  | 'wall_anchor'
  | 'weld'
  | 'handle'
  | 'other'
  | 'bolt'
  | 'nut'
  | 'pin'
  | 'stay'

/** A size of hardware sold in shops and what it holds. The analysis picks fasteners among these. */
export interface HardwareSpec {
  id: number
  kind: HardwareKind
  use: HardwareUse
  diameter_mm: number | null
  length_mm: number | null
  /** Safe load across it, in newtons. */
  shear_n: number | null
  /** Safe load pulling it out, in newtons. */
  tension_n: number | null
  /** Push of a gas strut, in newtons. */
  force_n: number | null
  /** Weight a hinge or a pair of slides carries. */
  capacity_kg: number | null
  created_at: string
  updated_at: string
}

export interface HardwareSpecInput {
  kind: HardwareKind
  use: HardwareUse
  diameter_mm: number | null
  length_mm: number | null
  shear_n: number | null
  tension_n: number | null
  force_n: number | null
  capacity_kg: number | null
}

/** Which job a size is made for, when a kind has several. */
export type HardwareUse = 'general' | 'gas_strut' | 'folding_stay' | 'chipboard' | 'metal_to_wood' | 'self_drilling' | 'long'

/** Makes a board open around one of its edges. */
export interface Hinge {
  edge: HingeEdge
  /** How far it opens, in degrees. */
  limit?: Formula | null
}

/** An edge of a part, seen from the front of the furniture: where its hinges go, or where it gets edge tape. */
export type HingeEdge = 'left' | 'right' | 'bottom' | 'top' | 'back' | 'front'

export interface House {
  id: number
  tenant_id: number
  name: string
  description: string | null
  rooms: Room[]
  walls: FreeWall[]
  lights: Light[]
  placements: Placement[]
  objects: SceneObject[]
  created_at: string
  updated_at: string
}

export interface HouseInput {
  name: string
  description: string | null
  rooms: Room[]
  /** Loose walls inside or outside the rooms. Rooms already have their four walls. */
  walls: FreeWall[]
  lights: Light[]
  placements: Placement[]
  /** Imported 3D models that decorate the house: plants, appliances, a car outside. */
  objects: SceneObject[]
}

/** Asks a person, by e-mail, to join a tenant. It waits until someone signed in with that address answers. */
export interface Invitation {
  id: number
  tenant_id: number
  email: string
  role: MemberRole
  created_at: string
  updated_at: string
}

export interface InvitationInput {
  email: string
  role: MemberRole
}

/** The fastening a joint override forces on one joint. */
export type JointMethod = 'screws' | 'nails' | 'dowels' | 'minifix' | 'groove' | 'brackets' | 'weld' | 'bolts' | 'glue' | 'none'

/**
 * Forces the fastening of the joint between two parts. `key` is `"<uidA>|<uidB>"` with the uids sorted, and a
 * `null` field keeps what the front-end would choose.
 */
export interface JointOverride {
  key: string
  method: JointMethod | null
  count: number | null
  diameter_mm: number | null
  length_mm: number | null
}

/** Fastens a board to an earlier one in a way that isn't the usual. */
export interface JointTo {
  /** Name of the earlier part. When the recipe has none by that name, it's the existing part the piece goes on. */
  to: string
  method: JointMethod
}

/** What to download for a model: a glTF file and the ones it names, by the path it uses for them. */
export interface LibraryFiles {
  url: string
  include: Record<string, string>
  size_bytes: number
}

/** A model of the catalogue. */
export interface LibraryModel {
  id: string
  name: string
  categories: string[]
  tags: string[]
  authors: string[]
  thumbnail_url: string | null
  width_mm: number | null
  height_mm: number | null
  depth_mm: number | null
  polygons: number | null
}

/** A light of the house, at a point of the plan. `height_mm` is where the light comes out, above the floor. */
export interface Light {
  uid: string
  kind: LightKind
  x_mm: number
  z_mm: number
  height_mm: number
  /** Turn about the vertical: where a `wall` light faces (0 = +Z) and how a `strip` runs (0 = along X). */
  rotation_deg: number
  /** Length of a `strip`; other kinds ignore it. */
  length_mm: number
  /** Total light given, e.g. 800 for a 9 W LED bulb. */
  lumens: number
  /** Colour temperature: 2700 warm, 4000 neutral, 6500 cold. */
  kelvin: number
  on: boolean
}

/**
 * What a light looks like and how it is fixed: `ceiling` (flush panel), `spot` (recessed), `pendant` (hangs from the
 * ceiling), `wall` (sconce), `floor` (standing lamp) or `strip` (LED strip, e.g. under a cabinet).
 */
export type LightKind = 'ceiling' | 'spot' | 'pendant' | 'wall' | 'floor' | 'strip'

/** Expected content load on shelves and other horizontal surfaces; the settings say how many kg/m² each one is. */
export type LoadProfile = 'light' | 'medium' | 'heavy'

export interface Material {
  id: number
  tenant_id: number
  name: string
  kind: MaterialKind
  /** Always there on what parts are cut from: sheets, lumber, tubes and profiles. */
  family: MaterialFamily | null
  /** What a piece of hardware is; the analysis counts it by this. */
  hardware_kind: HardwareKind | null
  unit: MaterialUnit
  length_mm: number | null
  width_mm: number | null
  thickness_mm: number | null
  /** Hardware only: with `length_mm`, tells one screw from another. */
  diameter_mm: number | null
  /** How many come in one unit bought: 100 in a box of screws, 2 in a pair of slides. */
  pack_quantity: number
  /** Hardware only: the weight a hinge or a pair of slides carries, when it isn't the usual. */
  capacity_kg: number | null
  section: SectionShape | null
  section_height_mm: number | null
  /** Thickness of the tape put on this sheet's banded edges, taken off the cut size. */
  edge_band_mm: number | null
  /** The finish material that tape is bought as, for the estimate. */
  edge_band_material_id: number | null
  unit_price: string
  stock_quantity: number
  color: string
  texture: MaterialTexture | null
  notes: string | null
  created_at: string
  updated_at: string
}

/** Um material encontrado, como o modelo o descreve. Nada é salvo: o usuário revisa antes. */
export interface MaterialCandidate {
  /** Nome curto com o que distingue o material: tipo, cor ou padrão e espessura. Ex.: "MDF Branco TX 15mm". */
  name: string
  /**
   * sheet (chapa), lumber (tábua, ripa, sarrafo), tube (metalon, tubo), profile (cantoneira, barra chata, perfil U),
   * hardware (dobradiça, corrediça, puxador, parafuso), finish (fita de borda, tinta, verniz) ou other.
   */
  kind: MaterialKind
  /** Do que é feito. Sempre em sheet, lumber, tube e profile: é de onde saem o peso e a resistência. */
  family: MaterialFamily | null
  /**
   * Que ferragem é. Sempre em hardware: screw, bolt, nut (porca), nail, rivet, dowel (cavilha), minifix, pin (suporte de
   * prateleira), hinge (dobradiça), slide (corrediça), bracket (cantoneira de montagem), wall_anchor (bucha), stay
   * (pistão ou articulador), handle (puxador) ou other.
   */
  hardware_kind: HardwareKind | null
  /** Como o preço é cobrado: sheet (por chapa), piece (por peça ou barra), meter, square_meter, liter ou unit. */
  unit: MaterialUnit
  /** Só ferragens: diâmetro do parafuso, prego, rebite ou cavilha, em milímetros. */
  diameter_mm: number | null
  /** Só ferragens: quantas peças vêm em cada unidade comprada. Ex.: 100 em um cento, 2 em um par de corrediças. */
  pack_quantity: number | null
  /** Maior medida em milímetros: comprimento da chapa, da tábua, da barra, do parafuso ou da corrediça. */
  length_mm: number | null
  /** Largura em milímetros; em tubos e perfis, a largura da seção (ou o diâmetro). */
  width_mm: number | null
  /** Espessura em milímetros; em tubos e perfis, a espessura da parede. */
  thickness_mm: number | null
  /** Só tubos (square, rectangular, round) e perfis (angle, flat, channel). */
  section: SectionShape | null
  /** Só tubos e perfis: a altura da seção, quando diferente da largura. */
  section_height_mm: number | null
  /** Preço de uma unidade de compra. Null se não aparece; nunca invente. */
  unit_price: number | null
  /** Quantidade em estoque do usuário, só se a origem for uma lista dele. O estoque da loja não conta. */
  stock_quantity: number | null
  /** Cor predominante em #RRGGBB, vista na imagem ou deduzida do nome. */
  color: string | null
  /** A textura pronta mais parecida, só se o material tem um padrão visível (madeirado, pedra, metal escovado). */
  texture: TexturePreset | null
  /** Marca, código, link ou o que faltou ou ficou em dúvida. Curto. */
  notes: string | null
}

/** What the material is made of; its weight and strength come from it. */
export type MaterialFamily =
  | 'mdf'
  | 'mdp'
  | 'plywood'
  | 'osb'
  | 'solid_wood'
  | 'steel'
  | 'stainless_steel'
  | 'aluminum'
  | 'glass'
  | 'other'

/** The families themselves are fixed, since the analysis treats some of them apart; their figures aren't. */
export interface MaterialFamilyInput {
  label: string
  density_kg_m3: number
  elasticity_mpa: number
  strength_mpa: number
  creep: number
  screw_holding: number
}

/** Usual physical properties of a family of materials: catalogue figures, not certified data for a product. */
export interface MaterialFamilySpec {
  id: number
  family: MaterialFamily
  label: string
  density_kg_m3: number
  /** Modulus of elasticity. */
  elasticity_mpa: number
  /** Bending strength of wood, panels and glass; yield strength of metals. */
  strength_mpa: number
  /** Long-term creep factor (Eurocode 5, service class 1): MDF and MDP creep a lot, metals don't. */
  creep: number
  /** Screw holding compared to MDF, which is 1; 0 where wood screws don't apply. */
  screw_holding: number
  created_at: string
  updated_at: string
}

export interface MaterialInput {
  name: string
  kind: MaterialKind
  /** What sheets, lumber, tubes and profiles are made of: their weight and strength come from it. */
  family: MaterialFamily | null
  /** What a piece of `hardware` is, so the analysis can count it. */
  hardware_kind: HardwareKind | null
  unit: MaterialUnit
  length_mm: number | null
  width_mm: number | null
  thickness_mm: number | null
  /** Hardware only: diameter of a screw, bolt, nail, rivet or dowel, whose length goes in `length_mm`. */
  diameter_mm: number | null
  /** How many come in one unit bought: 100 in a box of screws, 2 in a pair of slides. */
  pack_quantity: number
  /** Hardware only: the weight a hinge or a pair of slides carries, when it isn't the usual. */
  capacity_kg: number | null
  section: SectionShape | null
  section_height_mm: number | null
  /** Sheets and lumber only: thickness of the edge tape. The cut size of a part leaves room for it. */
  edge_band_mm: number | null
  /** The `finish` material the tape is bought as. */
  edge_band_material_id: number | null
  unit_price: string
  stock_quantity: number
  color: string
  /** How it looks when rendered; without one it's drawn in its plain `color`. */
  texture: MaterialTexture | null
  notes: string | null
}

/**
 * `tube` (metalon, round tube) and `profile` (angle, flat bar, channel) are bars: `length_mm` is the bar length,
 * `width_mm`/`section_height_mm` the section and `thickness_mm` the wall.
 */
export type MaterialKind = 'sheet' | 'lumber' | 'tube' | 'profile' | 'hardware' | 'finish' | 'other'

/** What a part is made of. */
export type MaterialSlot = 'tube' | 'glass' | 'main' | 'back' | 'wood'

/** How a material looks when it's rendered: a preset or an uploaded image (or neither, for a plain colour) and its shine. */
export interface MaterialTexture {
  preset: TexturePreset | null
  /** File name of an image uploaded to `/api/textures`; used instead of a preset. */
  image: string | null
  /** Real width the image covers, so its pattern keeps its true size on every part. Presets know their own. */
  width_mm: number | null
  /** Turns the pattern 90°, across the part instead of along it. */
  rotated: boolean
  /** Multiplies the image by the material's colour, as a stain would. */
  tint: boolean
  /** 0 (matte) to 1 (mirror gloss); null keeps the surface's natural shine. */
  gloss: number | null
}

export type MaterialUnit = 'sheet' | 'piece' | 'meter' | 'square_meter' | 'liter' | 'unit'

/**
 * Parts that move together: a hinge swings them around one edge of the first part, a slide pulls them out to the front.
 * `limit` is the opening angle in degrees for hinges and the travel in mm for slides; `count` overrides the number of
 * hinges the front-end recommends. Missing `edge`/`anchor_uid` are inferred by the front-end from the parts' contacts.
 */
export interface Mechanism {
  uid: string
  kind: MechanismKind
  part_uids: string[]
  anchor_uid: string | null
  edge: HingeEdge | null
  limit: number
  count: number | null
  /** Slides only: the least room the slide needs on each side of the drawer box. 12.7 mm when missing. */
  clearance_mm: number | null
}

/** How a group of parts moves: swinging on hinges (doors, flaps, lids) or sliding on runners (drawers). */
export type MechanismKind = 'hinge' | 'slide'

/** What a person may do in a tenant: owners also manage its people and its name. */
export type MemberRole = 'owner' | 'member'

/** How metal parts (tubes and profiles) are joined unless a joint override says otherwise. */
export type MetalFastening = 'weld' | 'bolts'

/** Where a 3D model came from. */
export type ModelSource = 'upload' | 'poly_haven'

/** Where a module goes: on the floor, hung above it, from the floor to the top, or on its own (tables, benches, islands). */
export type ModuleSection = 'base' | 'wall' | 'tall' | 'standalone'

/** How the furniture is held in place: standing on the floor, hanging on the wall, or both. */
export type Mounting = 'floor' | 'wall' | 'floor_wall'

export type Need = 'tube' | 'glass'

/**
 * A door, window or passage in a room's wall. `offset_mm` runs from the wall's start (min X for top/bottom, min Z for
 * left/right) to the opening's near edge, and `sill_mm` is the height of its bottom above the floor.
 */
export interface Opening {
  uid: string
  kind: OpeningKind
  wall: Wall
  offset_mm: number
  width_mm: number
  height_mm: number
  sill_mm: number
  hinge: OpeningHinge
  swing: OpeningSwing
}

/** The end of the opening where a door's hinges go: the wall's start (min X or min Z) or its end. */
export type OpeningHinge = 'start' | 'end'

export type OpeningKind = 'door' | 'window' | 'passage'

/** Whether a door swings into the room or out of it. */
export type OpeningSwing = 'inward' | 'outward'

/** Whose version of a catalog record someone is looking at. */
export type Origin = 'shared' | 'customized' | 'own'

export type OversizePolicy = 'alert' | 'add_piece'

/** A whole number people may choose. Between 0 and 1 it's a yes or no. */
export interface Param {
  key: string
  label: string
  default: number
  min: number
  max: number
}

/**
 * A rectangular panel or board, sized along X/Y/Z and placed by its minimum corner (the furniture's front faces +Z).
 * `rotation` then turns it about its own centre; sizes, cuts, edges and fasteners stay the ones from before the turn.
 * The furniture input checks that `material_id` is one of the user's materials, since only it knows the user.
 */
export interface Part {
  uid: string
  name: string
  role: PartRole
  material_id: number
  width_mm: number
  height_mm: number
  depth_mm: number
  x_mm: number
  y_mm: number
  z_mm: number
  /** How the part is turned about its own centre, for angles other than 90°: a brace at 45°, splayed legs… */
  rotation: PartRotation
  /** Edges finished with tape. Sizes are the finished ones: the cut plan takes off the tape's thickness. */
  banded_edges: HingeEdge[]
  /** Ends or edges cut at an angle, one cut per side. Sizes stay the ones before the cut, from long point to long point. */
  cuts: PartCut[]
  /** Fasteners placed by hand, driven into this part from one of its faces; they follow the part when it moves. */
  fasteners: PartFastener[]
  /** The module it came with; parts of one module are selected and moved together. */
  module: PartModule | null
}

/** An end or edge of a part sawn at an angle instead of square, as in a mitred frame. */
export interface PartCut {
  /** The side of the part that is cut. */
  end: HingeEdge
  /** The side, next to `end`, that keeps its full length: the outer side of a mitred corner. */
  long_side: HingeEdge
  /** Degrees away from a square cut: 45 for a mitre between two equal parts. */
  angle_deg: number
}

/** A fastener at an exact spot of a part's face, driven straight into it. Missing sizes are chosen by the front-end. */
export interface PartFastener {
  uid: string
  kind: PartFastenerKind
  /** The face it goes in through. */
  face: HingeEdge
  /** Distance from the part's minimum corner along the face's first axis (X, or Y on the left and right faces). */
  u_mm: number
  /** Distance along the face's other axis (Z, or Y on the front and back faces). */
  v_mm: number
  diameter_mm: number | null
  length_mm: number | null
}

/** A fastener the user puts at an exact spot. Bolts come with a nut, and `weld` is a single bead. */
export type PartFastenerKind = 'screw' | 'bolt' | 'rivet' | 'nail' | 'dowel' | 'weld'

/** A module that was added to a piece of furniture. */
export interface PartModule {
  /** Tells it from another copy of the same module. */
  uid: string
  name: string
}

/** What a part does in the furniture; the front-end uses it to pick fasteners (hinges for doors, pins for adjustable shelves…). */
export type PartRole = 'structure' | 'shelf' | 'adjustable_shelf' | 'back' | 'door' | 'drawer_front' | 'drawer'

/**
 * Degrees about the furniture's axes, counterclockwise seen from the tip of each: first X, then Y, then Z. All zero
 * for a part along the axes; quarter turns swap the part's sizes instead.
 */
export interface PartRotation {
  x_deg: number
  y_deg: number
  z_deg: number
}

/** A reusable part recipe for the designer's "add part" menu. Empty sizes and material are taken from the furniture. */
export interface PartTemplate {
  id: number
  tenant_id: number | null
  key: string
  position: number
  category: PieceCategory
  name: string
  /** What the new part is called, when it isn't the name of the piece. */
  part_name: string | null
  description: string | null
  role: PartRole
  placement: TemplatePlacement
  /** What it's made of when no material is chosen. */
  material_slot: MaterialSlot
  material_id: number | null
  /** Keys of the room types it's for; empty for all. */
  rooms: string[]
  width_mm: number | null
  height_mm: number | null
  depth_mm: number | null
  behavior: TemplateBehavior
  hinge_edge: HingeEdge | null
  limit: number | null
  /** The least room each slide needs beside the drawer box. */
  clearance_mm: number | null
  /** How to build it in the box its `placement` finds, for pieces made of several parts. */
  recipe: Recipe | null
  created_at: string
  updated_at: string
}

/** A catalog record along with whose version it is. */
export interface PartTemplateEntry {
  id: number
  tenant_id: number | null
  key: string
  position: number
  category: PieceCategory
  name: string
  /** What the new part is called, when it isn't the name of the piece. */
  part_name: string | null
  description: string | null
  role: PartRole
  placement: TemplatePlacement
  /** What it's made of when no material is chosen. */
  material_slot: MaterialSlot
  material_id: number | null
  /** Keys of the room types it's for; empty for all. */
  rooms: string[]
  width_mm: number | null
  height_mm: number | null
  depth_mm: number | null
  behavior: TemplateBehavior
  hinge_edge: HingeEdge | null
  limit: number | null
  /** The least room each slide needs beside the drawer box. */
  clearance_mm: number | null
  /** How to build it in the box its `placement` finds, for pieces made of several parts. */
  recipe: Recipe | null
  created_at: string
  updated_at: string
  origin: Origin
}

export interface PartTemplateInput {
  name: string
  /** What the new part is called, when it isn't the name of the piece. */
  part_name: string | null
  description: string | null
  category: PieceCategory
  role: PartRole
  placement: TemplatePlacement
  material_slot: MaterialSlot
  material_id: number | null
  /** Keys of room types; empty shows the piece in every room. */
  rooms: string[]
  width_mm: number | null
  height_mm: number | null
  depth_mm: number | null
  behavior: TemplateBehavior
  hinge_edge: HingeEdge | null
  limit: number | null
  clearance_mm: number | null
  /** How to build a piece made of several parts, in the space its `placement` finds. */
  recipe: Recipe | null
}

/** A person of the tenant, as the others see them. */
export interface Person {
  id: number
  user_id: number
  name: string
  email: string
  role: MemberRole
}

/** Sections of the designer's palette of pieces. */
export type PieceCategory = 'structure' | 'front' | 'inside' | 'finish' | 'support'

/**
 * A piece of furniture on the plan: x/z is the centre of its footprint in house coordinates, rotated about Y, and
 * `elevation_mm` lifts wall-hung furniture off the floor. The house input checks that `furniture_id` is the user's.
 */
export interface Placement {
  uid: string
  furniture_id: number
  room_uid: string | null
  x_mm: number
  z_mm: number
  rotation_deg: number
  elevation_mm: number
}

export interface ReceivedInvitation {
  id: number
  tenant: string
  role: MemberRole
}

/**
 * How to build something at any size.
 *
 * Formulas may use the size (`W`, `H`, `D`), the thickness of the main sheet (`t`), of the `back` and of the `glass`,
 * the `wood` boards (thickness) and `wood_width`, the tube's section (`tube_w`, `tube_h`), the `gap` between fronts and
 * the `edge` gap around them, the slide's `clearance`, `has_tube` and `has_glass` (0 or 1), the recipe's own params and
 * variables and, in anything repeated, `i` (from 0) and `n` (from 1). Pieces of the palette also get the measures typed
 * in them (`own_w`, `own_h`, `own_d`, 0 when empty) and `has_host`, for when they go on an existing part.
 */
export interface Recipe {
  /** Materials it can't be built without, besides a sheet. */
  needs?: Need[]
  /** What people may choose besides the size, such as how many shelves. */
  params?: Param[]
  /** Values used more than once, each one able to use those before it. */
  variables?: Variable[]
  /** What has to be true for it to fit, and what to say otherwise. */
  checks?: Check[]
  steps: Step[]
}

/** A rectangular room on the floor plan, positioned by its minimum corner on the XZ plane. */
export interface Room {
  uid: string
  name: string
  purpose: RoomPurpose
  x_mm: number
  z_mm: number
  width_mm: number
  depth_mm: number
  height_mm: number
  floor_color: string
  /** Photographed floor, drawn instead of the plain colour. */
  floor_texture: TexturePreset | null
  openings: Opening[]
}

/** What people do in a room. Rooms for work want about twice the light of the others. */
export type RoomPurpose =
  | 'kitchen'
  | 'dining'
  | 'living'
  | 'bedroom'
  | 'bathroom'
  | 'laundry'
  | 'office'
  | 'workshop'
  | 'circulation'
  | 'storage'
  | 'garage'
  | 'outdoor'
  | 'other'

/** A kind of room modules and pieces are meant for; the designer's palette is filtered by it. They refer to it by `key`. */
export interface RoomType {
  id: number
  tenant_id: number | null
  key: string
  name: string
  /** Name of the icon, among the ones the front-end has. */
  icon: string
  position: number
  created_at: string
  updated_at: string
}

/** A catalog record along with whose version it is. */
export interface RoomTypeEntry {
  id: number
  tenant_id: number | null
  key: string
  name: string
  /** Name of the icon, among the ones the front-end has. */
  icon: string
  position: number
  created_at: string
  updated_at: string
  origin: Origin
}

export interface RoomTypeInput {
  name: string
  icon: string
  position: number
}

export interface Row {
  front: RowFront
  /** Clear height; rows without it split what is left by their `share`. */
  height?: Formula | null
  share?: Formula | null
  shelves?: Formula | null
  /** Cells for bottles lying down: across, then up. */
  bottles?: [Formula, Formula] | null
  /** Clothes rail near the top. */
  rail?: boolean
  /** Glass doors. */
  glass?: boolean
  /** The side a single door's hinges are on; left without it. */
  hinge?: HingeEdge | null
  repeat?: Formula | null
  /** Left out when this is 0. */
  when?: Formula | null
}

/** What closes the front of a row. */
export type RowFront = 'open' | 'door' | 'drawer' | 'doors' | 'flap' | 'corner'

/** A 3D model the user imported, kept as one GLB file. It only decorates: it has no materials, cost or structure. */
export interface SceneModel {
  id: number
  tenant_id: number
  name: string
  source: ModelSource
  /** The model's id in the library it came from. */
  source_id: string | null
  /** Random name of the file, served without a token. */
  file: string
  size_bytes: number
  /** Size it is inserted with; each object made from it keeps its own. */
  width_mm: number
  height_mm: number
  depth_mm: number
  /** Small picture, as a data URL. */
  thumbnail: string | null
  created_at: string
  updated_at: string
}

/**
 * One of the user's 3D models standing in a house or on a piece of furniture, only for looks: it is never cut, priced or
 * checked for collisions. x/z is the centre of its footprint and `y_mm` its bottom. In a house those are house
 * coordinates; in furniture, the same ones its parts use.
 */
export interface SceneObject {
  uid: string
  /** From `list_models`. */
  model_id: number
  name: string
  x_mm: number
  y_mm: number
  z_mm: number
  /** Turn about the vertical. */
  rotation_deg: number
  /** Size before turning. Keep the model's own proportions. */
  width_mm: number
  height_mm: number
  depth_mm: number
}

/** The cross-section of a tube or profile bar. */
export type SectionShape = 'square' | 'rectangular' | 'round' | 'angle' | 'flat' | 'channel'

export interface Setting {
  id: number
  tenant_id: number
  currency: string
  oversize_policy: OversizePolicy
  waste_percentage: number
  saw_kerf_mm: number
  /** Gap between a door or drawer front and whatever is beside it. */
  door_gap_mm: number
  /** Gap from a door or drawer front to the furniture's own outline. */
  edge_gap_mm: number
  /** Weight each kind of load profile puts on a square metre of shelf. */
  light_load_kg_m2: number
  medium_load_kg_m2: number
  heavy_load_kg_m2: number
  /** Keys of the shared modules the tenant took off the palette. */
  hidden_modules: string[]
  created_at: string
  updated_at: string
}

export interface SettingsInput {
  currency: string
  oversize_policy: OversizePolicy
  waste_percentage: number
  saw_kerf_mm: number
  door_gap_mm: number
  edge_gap_mm: number
  light_load_kg_m2: number
  medium_load_kg_m2: number
  heavy_load_kg_m2: number
  hidden_modules: string[]
}

/** Shared modules are always recipes, since every tenant builds them with its own materials. */
export interface SharedModuleInput {
  name: string
  description: string | null
  section: ModuleSection
  rooms: string[]
  position: number
  width_mm: number
  height_mm: number
  depth_mm: number
  mounting: Mounting
  load_profile: LoadProfile
  recipe: Recipe
}

/** A shared piece says which kind of material it takes, not which material: each tenant has its own. */
export interface SharedPieceInput {
  name: string
  part_name: string | null
  description: string | null
  category: PieceCategory
  position: number
  role: PartRole
  placement: TemplatePlacement
  material_slot: MaterialSlot
  rooms: string[]
  width_mm: number | null
  height_mm: number | null
  depth_mm: number | null
  behavior: TemplateBehavior
  hinge_edge: HingeEdge | null
  limit: number | null
  clearance_mm: number | null
  recipe: Recipe | null
}

/** The figures the analysis works with: what materials and hardware withstand. */
export interface Standards {
  families: MaterialFamilySpec[]
  hardware: HardwareSpec[]
}

export type Step =
  | { kind: 'cabinet' } & CabinetStep
  | { kind: 'board' } & BoardStep
  | { kind: 'drawer' } & DrawerStep
  | { kind: 'bottles' } & BottlesStep

/** The mechanism a part made from the template gets when it's added. */
export type TemplateBehavior = 'none' | 'hinge' | 'slide'

/** Where the designer puts a new piece, and the box a recipe fills: only it knows the furniture, which isn't saved yet. */
export type TemplatePlacement =
  | 'side'
  | 'divider'
  | 'horizontal'
  | 'shelf'
  | 'back'
  | 'front'
  | 'free'
  | 'bottom'
  | 'bay'
  | 'gap'
  | 'under'
  | 'counter'
  | 'facing'
  | 'frame'

/** A company whose people share materials, furniture, houses and settings. */
export interface Tenant {
  id: number
  name: string
  created_at: string
  updated_at: string
}

export interface TenantOption {
  id: number
  name: string
  role: MemberRole
}

/** A photographed surface the front-end ships with, named for what it looks like. Wood runs its grain along the part. */
export type TexturePreset =
  | 'oak'
  | 'light_oak'
  | 'walnut'
  | 'grey_walnut'
  | 'cherry'
  | 'plywood'
  | 'osb'
  | 'white_marble'
  | 'black_marble'
  | 'travertine'
  | 'brushed_metal'
  | 'linen'
  | 'fendi'
  | 'teak'
  | 'striped_walnut'
  | 'maple'
  | 'pine'
  | 'concrete'
  | 'laminate_floor'
  | 'herringbone'

export interface User {
  id: number
  name: string
  email: string
  email_verified_at: string | null
  /** Administrators edit the catalog shared by every tenant. */
  is_admin: boolean
  created_at: string
  updated_at: string
}

export interface Variable {
  name: string
  value: Formula
}

/**
 * A room's wall on the floor plan (X → right, Z → down): `top` is the min-Z wall, `bottom` the max-Z one, `left` the
 * min-X one and `right` the max-X one.
 */
export type Wall = 'top' | 'bottom' | 'left' | 'right'

/** How wood parts are joined unless a joint override says otherwise. */
export type WoodFastening = 'screws' | 'minifix' | 'dowels'

/** How many records the example workshop added. */
export interface Workshop {
  materials: number
  furniture: number
  part_templates: number
  houses: number
}
