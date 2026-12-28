import type { Component } from 'vue'
import type { ThemePreference } from '@/composables/useTheme'
import type { FamilyGroup } from '@/domain/standards'
import type {
  FasteningSettings,
  FurnitureCategory,
  HardwareKind,
  HingeEdge,
  JoinMethod,
  LightKind,
  LoadProfile,
  MaterialFamily,
  MaterialKind,
  ModuleSection,
  Mounting,
  Opening,
  OpeningKind,
  PartFastenerKind,
  PartRole,
  RoomPurpose,
  SectionShape,
  WallSide,
} from '@/types'
import {
  Anchor,
  Anvil,
  AppWindow,
  Archive,
  ArrowDown,
  ArrowDownFromLine,
  ArrowDownToLine,
  ArrowLeft,
  ArrowLeftToLine,
  ArrowRight,
  ArrowRightToLine,
  ArrowUp,
  ArrowUpFromLine,
  ArrowUpToLine,
  Ban,
  Bed,
  BedDouble,
  Bolt,
  BookOpen,
  BrickWall,
  Car,
  CircleDot,
  Columns2,
  CookingPot,
  Cylinder,
  DoorClosed,
  DoorOpen,
  Droplet,
  Feather,
  FlipHorizontal2,
  Flame,
  GlassWater,
  Gem,
  Grip,
  GripVertical,
  Hammer,
  House,
  Lamp,
  LampCeiling,
  LampFloor,
  LampWallDown,
  Layers,
  LayoutPanelTop,
  Minus,
  Monitor,
  MoveDiagonal,
  MoveHorizontal,
  MoveVertical,
  Moon,
  Nut,
  Package,
  Paintbrush,
  PanelBottom,
  PanelLeft,
  PanelRight,
  PanelsTopLeft,
  PanelTop,
  Rows2,
  Screwdriver,
  Shirt,
  ShowerHead,
  Sofa,
  SquareDashed,
  SquareSplitHorizontal,
  Snowflake,
  Square,
  SquareStack,
  Sun,
  Table2,
  TreePine,
  TriangleRight,
  Undo2,
  Utensils,
  WashingMachine,
  Wrench,
} from '@lucide/vue'
import { NailIcon } from '@/components/icons/nail'
import { SECTION_ICONS } from '@/components/icons/sections'
import { Standards } from '@/domain/standards'
import {
  furnitureCategoryLabels,
  hardwareKindLabels,
  joinMethodLabels,
  lightKindLabels,
  loadProfileLabels,
  materialKindLabels,
  moduleSectionLabels,
  mountingLabels,
  openingKindLabels,
  partRoleLabels,
  roomPurposeLabels,
  sectionLabels,
  wallSideLabels,
} from './format'

/** One choice of a picker: shown as an icon button, or as a card in a dialog when there are many. */
export interface Option<T extends string = string> {
  value: T
  label: string
  icon: Component
  hint?: string
  /** Shorter label for tight button rows; the tooltip keeps the full one. */
  short?: string
  /** Groups options in a picker dialog. */
  group?: string
}

function options<T extends string>(labels: Record<T, string>, details: Record<T, Omit<Option<T>, 'value' | 'label'>>): Option<T>[] {
  return (Object.keys(details) as T[]).map(value => ({ value, label: labels[value], ...details[value] }))
}

export const PART_ROLE_OPTIONS = options<PartRole>(partRoleLabels, {
  structure: { icon: Columns2, hint: 'Laterais, base, tampo e divisórias.' },
  shelf: { icon: Rows2, short: 'Prateleira', hint: 'Parafusada nas laterais; ajuda a travar o móvel.' },
  adjustable_shelf: { icon: GripVertical, short: 'Regulável', hint: 'Apoiada em pinos; pode mudar de altura.' },
  back: { icon: PanelsTopLeft, hint: 'Painel fino atrás; trava o móvel contra "sambar".' },
  door: { icon: DoorClosed, hint: 'Presa por dobradiças.' },
  drawer_front: { icon: PanelBottom, short: 'Frente', hint: 'O que se vê da gaveta fechada.' },
  drawer: { icon: Archive, short: 'Gaveta', hint: 'Lados, traseira e fundo da gaveta, em corrediças.' },
})

export const MOUNTING_OPTIONS = options<Mounting>(mountingLabels, {
  floor: { icon: ArrowDownToLine, hint: 'O peso fica no chão (Y = 0).' },
  wall: { icon: BrickWall, hint: 'Todo o peso vai para a parede (Z = 0).' },
  floor_wall: { icon: Anchor, hint: 'Peso no chão e cantoneiras na parede contra tombamento.' },
})

export const LOAD_PROFILE_OPTIONS = options<LoadProfile>({ light: 'Leve', medium: 'Média', heavy: 'Pesada' }, {
  light: { icon: Feather, hint: loadProfileLabels.light },
  medium: { icon: Shirt, hint: loadProfileLabels.medium },
  heavy: { icon: BookOpen, hint: loadProfileLabels.heavy },
})

export const MATERIAL_KIND_OPTIONS = options<MaterialKind>(materialKindLabels, {
  sheet: { icon: Layers, hint: 'MDF, compensado, chapa de aço, vidro…', group: 'Cortado em peças' },
  lumber: { icon: TreePine, hint: 'Tábuas, sarrafos, caibros.', group: 'Cortado em peças' },
  tube: { icon: Cylinder, hint: 'Metalon quadrado, retangular ou redondo.', group: 'Cortado em peças' },
  profile: { icon: TriangleRight, hint: 'Cantoneira, barra chata, perfil U.', group: 'Cortado em peças' },
  hardware: { icon: Wrench, hint: 'Dobradiças, parafusos, corrediças…', group: 'Acessórios' },
  finish: { icon: Paintbrush, hint: 'Fita de borda, verniz, tinta…', group: 'Acessórios' },
  other: { icon: Package, group: 'Acessórios' },
})

const FAMILY_ICONS: Record<MaterialFamily, { icon: Component, hint?: string }> = {
  mdf: { icon: Layers },
  mdp: { icon: SquareStack },
  plywood: { icon: Rows2 },
  osb: { icon: Package },
  solid_wood: { icon: TreePine },
  steel: { icon: Anvil, hint: 'Soldável.' },
  stainless_steel: { icon: Gem },
  aluminum: { icon: Feather, hint: 'Leve; não se solda com eletrodo/MIG comum.' },
  glass: { icon: GlassWater },
  other: { icon: Package },
}
const FAMILY_GROUPS: Record<FamilyGroup, string> = { wood: 'Madeira', metal: 'Metal', glass: 'Outros', other: 'Outros' }

/** What a material may be made of, as named in the standards. */
export function materialFamilyOptions(): Option<MaterialFamily>[] {
  return Standards.current.families.map(({ family, label, group }) => ({ value: family, label, group: FAMILY_GROUPS[group], ...FAMILY_ICONS[family] }))
}

export const HARDWARE_KIND_OPTIONS = options<HardwareKind>(hardwareKindLabels, {
  screw: { icon: Screwdriver, group: 'Fixação' },
  bolt: { icon: Bolt, hint: 'Atravessa as peças e leva porca.', group: 'Fixação' },
  nut: { icon: Nut, group: 'Fixação' },
  nail: { icon: NailIcon, group: 'Fixação' },
  rivet: { icon: CircleDot, group: 'Fixação' },
  dowel: { icon: GripVertical, group: 'Fixação' },
  minifix: { icon: CircleDot, group: 'Fixação' },
  weld: { icon: Flame, hint: 'Eletrodo ou arame.', group: 'Fixação' },
  bracket: { icon: TriangleRight, hint: 'Cantoneira de montagem.', group: 'Fixação' },
  wall_anchor: { icon: Anchor, hint: 'Bucha com parafuso.', group: 'Fixação' },
  hinge: { icon: DoorClosed, group: 'Portas e gavetas' },
  slide: { icon: Archive, group: 'Portas e gavetas' },
  stay: { icon: ArrowUpFromLine, hint: 'Pistão a gás ou articulador.', group: 'Portas e gavetas' },
  handle: { icon: Grip, group: 'Portas e gavetas' },
  pin: { icon: Rows2, hint: 'Suporte de prateleira.', group: 'Outras' },
  other: { icon: Package, group: 'Outras' },
})

export const SECTION_OPTIONS = options<SectionShape>(sectionLabels, {
  square: { icon: SECTION_ICONS.square, hint: 'Metalon quadrado (ex.: 30 × 30).' },
  rectangular: { icon: SECTION_ICONS.rectangular, hint: 'Metalon retangular (ex.: 20 × 40).' },
  round: { icon: SECTION_ICONS.round, hint: 'Tubo redondo (Ø).' },
  angle: { icon: SECTION_ICONS.angle, hint: 'Cantoneira de abas iguais ou não.' },
  flat: { icon: SECTION_ICONS.flat, hint: 'Barra chata (largura × espessura).' },
  channel: { icon: SECTION_ICONS.channel, hint: 'Perfil U.' },
})

export const JOIN_METHOD_OPTIONS = options<JoinMethod>(joinMethodLabels, {
  screws: { icon: Screwdriver, hint: 'Rápido e firme; a cabeça pode ficar aparente.', group: 'Madeira' },
  minifix: { icon: CircleDot, hint: 'Desmontável, sem cabeça aparente.', group: 'Madeira' },
  dowels: { icon: GripVertical, hint: 'Cola + cavilhas; acabamento limpo.', group: 'Madeira' },
  nails: { icon: NailIcon, hint: 'Para fundos e peças finas.', group: 'Madeira' },
  groove: { icon: SquareSplitHorizontal, hint: 'Peça fina encaixada num rasgo.', group: 'Madeira' },
  brackets: { icon: TriangleRight, hint: 'Cantoneiras por dentro.', group: 'Qualquer material' },
  weld: { icon: Flame, hint: 'Metal com metal; estrutura rígida.', group: 'Metal' },
  bolts: { icon: Nut, hint: 'Atravessa as duas peças; desmontável.', group: 'Qualquer material' },
  glue: { icon: Droplet, hint: 'Só cola (vidro, peças apoiadas).', group: 'Qualquer material' },
  none: { icon: Ban, hint: 'As peças só encostam.', group: 'Qualquer material' },
})

export const WOOD_METHOD_OPTIONS = JOIN_METHOD_OPTIONS.filter(
  (o): o is Option<FasteningSettings['wood_method']> => ['screws', 'minifix', 'dowels'].includes(o.value),
)
export const METAL_METHOD_OPTIONS = JOIN_METHOD_OPTIONS.filter(
  (o): o is Option<FasteningSettings['metal_method']> => ['weld', 'bolts'].includes(o.value),
)

export const HINGE_EDGE_OPTIONS: Option<HingeEdge>[] = [
  { value: 'left', label: 'À esquerda', icon: ArrowLeftToLine },
  { value: 'right', label: 'À direita', icon: ArrowRightToLine },
  { value: 'top', label: 'Em cima', icon: ArrowUpToLine },
  { value: 'bottom', label: 'Embaixo', icon: ArrowDownToLine },
  { value: 'back', label: 'Atrás (tampa)', icon: ArrowUpFromLine },
  { value: 'front', label: 'Na frente (tampa)', icon: ArrowDownFromLine },
]

/** The six faces of a part, to say where something is cut or driven in. */
export const PART_FACE_OPTIONS: Option<HingeEdge>[] = [
  { value: 'left', label: 'Esquerda', icon: ArrowLeftToLine },
  { value: 'right', label: 'Direita', icon: ArrowRightToLine },
  { value: 'bottom', label: 'Embaixo', icon: ArrowDownToLine },
  { value: 'top', label: 'Em cima', icon: ArrowUpToLine },
  { value: 'back', label: 'Atrás', icon: ArrowUpFromLine },
  { value: 'front', label: 'Na frente', icon: ArrowDownFromLine },
]

export const PART_FASTENER_OPTIONS: Option<PartFastenerKind>[] = [
  { value: 'screw', label: 'Parafuso', icon: Screwdriver, hint: 'Atravessa a peça e entra na de trás; autobrocante no metal.' },
  { value: 'bolt', label: 'Com porca', icon: Nut, hint: 'Atravessa todas as peças, com porca do outro lado.' },
  { value: 'rivet', label: 'Rebite', icon: CircleDot, hint: 'Metal com metal, por um lado só.' },
  { value: 'weld', label: 'Solda', icon: Flame, hint: 'Um cordão no encontro de duas peças de metal.' },
  { value: 'nail', label: 'Prego', icon: NailIcon, hint: 'Madeira fina em madeira.' },
  { value: 'dowel', label: 'Cavilha', icon: GripVertical, hint: 'Por dentro da junta, com cola.' },
]

export const FURNITURE_CATEGORY_OPTIONS = options<FurnitureCategory>(furnitureCategoryLabels, {
  wardrobe: { icon: Shirt },
  shelf: { icon: BookOpen },
  cabinet: { icon: Archive },
  table: { icon: Table2 },
  desk: { icon: Lamp },
  nightstand: { icon: Bed },
  niche: { icon: LayoutPanelTop },
  bed: { icon: BedDouble },
  other: { icon: Package },
})

export const ROOM_PURPOSE_OPTIONS = options<RoomPurpose>(roomPurposeLabels, {
  living: { icon: Sofa },
  dining: { icon: Utensils },
  kitchen: { icon: CookingPot, hint: 'Pede mais luz.' },
  bedroom: { icon: BedDouble },
  bathroom: { icon: ShowerHead, hint: 'Pede mais luz.' },
  laundry: { icon: WashingMachine, hint: 'Pede mais luz.' },
  office: { icon: Monitor, hint: 'Pede mais luz.' },
  workshop: { icon: Hammer, hint: 'Pede mais luz.' },
  circulation: { icon: DoorOpen },
  storage: { icon: Archive },
  garage: { icon: Car },
  outdoor: { icon: TreePine },
  other: { icon: House },
})

export const MODULE_SECTION_OPTIONS = options<ModuleSection>(moduleSectionLabels, {
  base: { icon: PanelBottom, short: 'Inferior', hint: 'Fica no chão, encostado na parede.' },
  wall: { icon: PanelTop, short: 'Aéreo', hint: 'Pendurado na parede, acima dos inferiores.' },
  tall: { icon: PanelLeft, short: 'Torre', hint: 'Do chão até em cima, como paneleiros e roupeiros.' },
  standalone: { icon: Table2, short: 'Pronto', hint: 'Um móvel por si só: mesa, banco, bancada, ilha.' },
})

export const OPENING_KIND_OPTIONS = options<OpeningKind>(openingKindLabels, {
  door: { icon: DoorOpen, hint: 'Porta de giro.' },
  window: { icon: AppWindow, hint: 'Com peitoril.' },
  passage: { icon: SquareDashed, hint: 'Vão sem porta.' },
})

export const WALL_SIDE_OPTIONS = options<WallSide>(wallSideLabels, {
  top: { icon: PanelTop },
  bottom: { icon: PanelBottom },
  left: { icon: PanelLeft },
  right: { icon: PanelRight },
})

export const DOOR_HINGE_OPTIONS: Option<Opening['hinge']>[] = [
  { value: 'start', label: 'Dobradiça no início', icon: ArrowLeftToLine },
  { value: 'end', label: 'Dobradiça no fim', icon: ArrowRightToLine },
]

export const LIGHT_KIND_OPTIONS = options<LightKind>(lightKindLabels, {
  ceiling: { icon: CircleDot, hint: 'Rente ao teto, ilumina o cômodo todo.' },
  spot: { icon: Sun, short: 'Spot', hint: 'Embutido no teto, com facho para baixo.' },
  pendant: { icon: LampCeiling, hint: 'Pendurado por um fio, sobre mesa ou bancada.' },
  wall: { icon: LampWallDown, hint: 'Na parede mais próxima.' },
  floor: { icon: LampFloor, short: 'De piso', hint: 'Em pé, ao lado do sofá ou da poltrona.' },
  strip: { icon: Minus, short: 'Fita', hint: 'Linha de luz, sob um armário ou numa sanca.' },
})

/** Usual colour temperatures (K). */
export const LIGHT_TONE_OPTIONS: Option<'2700' | '3000' | '4000' | '6500'>[] = [
  { value: '2700', label: 'Âmbar', icon: Flame, hint: '2700 K, aconchegante.' },
  { value: '3000', label: 'Quente', icon: Lamp, hint: '3000 K, a mais usada em casa.' },
  { value: '4000', label: 'Neutra', icon: Sun, hint: '4000 K, para cozinha e trabalho.' },
  { value: '6500', label: 'Fria', icon: Snowflake, hint: '6500 K, branca azulada.' },
]

export const DOOR_SWING_OPTIONS: Option<Opening['swing']>[] = [
  { value: 'inward', label: 'Abre para dentro', icon: Undo2 },
  { value: 'outward', label: 'Abre para fora', icon: FlipHorizontal2 },
]

/** Which way a bar (tube, profile) runs: the axis of its length. */
export const BAR_DIRECTION_OPTIONS: Option<'0' | '1' | '2'>[] = [
  { value: '0', label: 'Na largura', icon: MoveHorizontal, hint: 'Deitada, da esquerda para a direita (X).' },
  { value: '1', label: 'Em pé', icon: MoveVertical, hint: 'Na vertical, como uma perna (Y).' },
  { value: '2', label: 'Na profundidade', icon: MoveDiagonal, hint: 'Deitada, de trás para a frente (Z).' },
]

/** How a sheet or board stands: the axis of its thickness. */
export const SHEET_ORIENTATION_OPTIONS: Option<'0' | '1' | '2'>[] = [
  { value: '0', label: 'De lado', icon: PanelLeft, hint: 'Em pé, como uma lateral ou divisória (espessura em X).' },
  { value: '1', label: 'Deitada', icon: PanelBottom, hint: 'Como uma base, um tampo ou uma prateleira (espessura em Y).' },
  { value: '2', label: 'De frente', icon: Square, hint: 'Como uma porta, uma frente de gaveta ou o fundo (espessura em Z).' },
]

/** Where the front of a placed furniture faces on the plan (its rotation: 0° faces down the plan). */
export const FACING_OPTIONS: Option<'0' | '90' | '180' | '-90'>[] = [
  { value: '0', label: 'Frente para baixo (0°)', icon: ArrowDown },
  { value: '90', label: 'Frente para a direita (90°)', icon: ArrowRight },
  { value: '180', label: 'Frente para cima (180°)', icon: ArrowUp },
  { value: '-90', label: 'Frente para a esquerda (−90°)', icon: ArrowLeft },
]

export const THEME_OPTIONS: Option<ThemePreference>[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Escuro', icon: Moon },
  { value: 'auto', label: 'Sistema', icon: Monitor },
]

export function optionOf<T extends string>(list: Option<T>[], value: T | null | undefined): Option<T> | undefined {
  return list.find(o => o.value === value)
}
