import type { JointMethod } from '@/engine/types'
import type { FurnitureCategory, HardwareKind, JoinMethod, LightKind, LoadProfile, MaterialKind, MaterialUnit, MemberRole, ModuleSection, Mounting, OpeningKind, Origin, PartRole, PieceCategory, RoomPurpose, SectionShape, WallSide } from '@/types'

export const materialKindLabels: Record<MaterialKind, string> = {
  sheet: 'Chapa',
  lumber: 'Madeira maciça',
  tube: 'Tubo / metalon',
  profile: 'Perfil / cantoneira',
  hardware: 'Ferragem',
  finish: 'Acabamento',
  other: 'Outro',
}

export const sectionLabels: Record<SectionShape, string> = {
  square: 'Quadrado',
  rectangular: 'Retangular',
  round: 'Redondo',
  angle: 'Cantoneira (L)',
  flat: 'Barra chata',
  channel: 'Perfil U',
}

export const joinMethodLabels: Record<JoinMethod, string> = {
  screws: 'Parafusos',
  minifix: 'Minifix',
  dowels: 'Cavilhas',
  nails: 'Pregos / grampos',
  groove: 'Canal (rasgo)',
  brackets: 'Cantoneiras',
  weld: 'Solda',
  bolts: 'Parafuso com porca',
  glue: 'Só cola',
  none: 'Sem fixação',
}

/** Every way the engine joins parts, including the hardware doors, drawers and supports bring. */
export const jointMethodLabels: Record<JointMethod, string> = {
  ...(({ none: _none, ...pickable }) => pickable)(joinMethodLabels),
  hinges: 'Dobradiças',
  pins: 'Pinos',
  slides: 'Corrediças',
  bearing: 'Apoiada',
  wall_anchors: 'Buchas',
  contact: 'Só encosta',
  manual: 'Fixação manual',
}

export const lightKindLabels: Record<LightKind, string> = {
  ceiling: 'Plafon',
  spot: 'Spot embutido',
  pendant: 'Pendente',
  wall: 'Arandela',
  floor: 'Luminária de piso',
  strip: 'Fita de LED',
}

export const openingKindLabels: Record<OpeningKind, string> = {
  door: 'Porta',
  window: 'Janela',
  passage: 'Vão livre',
}

export const wallSideLabels: Record<WallSide, string> = {
  top: 'Parede de cima',
  bottom: 'Parede de baixo',
  left: 'Parede da esquerda',
  right: 'Parede da direita',
}

export const hardwareKindLabels: Record<HardwareKind, string> = {
  screw: 'Parafuso',
  nail: 'Prego',
  dowel: 'Cavilha',
  minifix: 'Minifix',
  bolt: 'Parafuso para porca',
  nut: 'Porca',
  rivet: 'Rebite',
  weld: 'Solda',
  pin: 'Pino',
  hinge: 'Dobradiça',
  slide: 'Corrediça',
  bracket: 'Cantoneira',
  wall_anchor: 'Bucha',
  stay: 'Pistão',
  handle: 'Puxador',
  other: 'Outra',
}

export const materialUnitLabels: Record<MaterialUnit, string> = {
  sheet: 'chapa',
  piece: 'peça',
  meter: 'metro',
  square_meter: 'm²',
  liter: 'litro',
  unit: 'unidade',
}

export const furnitureCategoryLabels: Record<FurnitureCategory, string> = {
  wardrobe: 'Armário',
  shelf: 'Estante',
  cabinet: 'Gabinete',
  table: 'Mesa',
  desk: 'Escrivaninha',
  nightstand: 'Criado-mudo',
  niche: 'Nicho',
  bed: 'Cama',
  other: 'Outro',
}

export const roomPurposeLabels: Record<RoomPurpose, string> = {
  kitchen: 'Cozinha',
  dining: 'Sala de jantar',
  living: 'Sala de estar',
  bedroom: 'Quarto',
  bathroom: 'Banheiro ou lavabo',
  laundry: 'Lavanderia',
  office: 'Escritório',
  workshop: 'Oficina ou ateliê',
  circulation: 'Corredor ou entrada',
  storage: 'Depósito ou closet',
  garage: 'Garagem',
  outdoor: 'Área externa',
  other: 'Outro',
}

export const moduleSectionLabels: Record<ModuleSection, string> = {
  base: 'Módulos inferiores',
  wall: 'Módulos aéreos',
  tall: 'Torres',
  standalone: 'Móveis prontos',
}

export const pieceCategoryLabels: Record<PieceCategory, string> = {
  structure: 'Estrutura',
  front: 'Portas e gavetas',
  inside: 'Parte interna',
  finish: 'Acabamento',
  support: 'Pés e apoio',
}

export const originLabels: Record<Origin, string> = {
  shared: 'Pronto',
  customized: 'Personalizado',
  own: 'Seu',
}

export const memberRoleLabels: Record<MemberRole, string> = {
  owner: 'Responsável',
  member: 'Membro',
}

export const partRoleLabels: Record<PartRole, string> = {
  structure: 'Estrutura',
  shelf: 'Prateleira fixa',
  adjustable_shelf: 'Prateleira regulável',
  back: 'Fundo',
  door: 'Porta',
  drawer_front: 'Frente de gaveta',
  drawer: 'Caixa de gaveta',
}

export const partRoleHints: Record<PartRole, string> = {
  structure: 'Laterais, base, tampo e divisórias, parafusados entre si.',
  shelf: 'Parafusada nas laterais; ajuda a travar o móvel.',
  adjustable_shelf: 'Apoiada em pinos; pode mudar de altura.',
  back: 'Painel fino pregado atrás; trava o móvel contra "sambar".',
  door: 'Presa por dobradiças na lateral que ela cobre.',
  drawer_front: 'O que se vê da gaveta fechada; leva fita nas quatro bordas.',
  drawer: 'Lados, traseira e fundo da gaveta; corre em corrediças.',
}

export const mountingLabels: Record<Mounting, string> = {
  floor: 'Apoiado no chão',
  wall: 'Suspenso na parede',
  floor_wall: 'Chão + parede',
}

export const mountingHints: Record<Mounting, string> = {
  floor: 'O peso fica no chão (Y = 0).',
  wall: 'Todo o peso vai para a parede (Z = 0), em buchas ou cantoneiras.',
  floor_wall: 'Peso no chão e cantoneiras na parede contra tombamento.',
}

export const loadProfileLabels: Record<LoadProfile, string> = {
  light: 'Leve: decoração',
  medium: 'Média: roupas, louças',
  heavy: 'Pesada: livros',
}

export function categoryLabel(category: string): string {
  return furnitureCategoryLabels[category as FurnitureCategory] ?? category
}

export function formatCurrency(value: number, currency = 'EUR'): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(value)
}

/** Building a formatter costs far more than using it, and the analysis writes hundreds of numbers at each step of a drag. */
const formatters = new Map<string, Intl.NumberFormat>()

function format(value: number, minimumFractionDigits: number, maximumFractionDigits: number): string {
  const key = `${minimumFractionDigits}-${maximumFractionDigits}`
  let formatter = formatters.get(key)
  if (!formatter)
    formatters.set(key, formatter = new Intl.NumberFormat('pt-BR', { minimumFractionDigits, maximumFractionDigits }))

  return formatter.format(value)
}

/** Always with this many decimals. */
export function formatNumber(value: number, fractionDigits = 0): string {
  return format(value, fractionDigits, fractionDigits)
}

/** With the decimals it has, up to `most`. */
export function formatDecimal(value: number, most = 3): string {
  return format(value, 0, most)
}

/** A length in mm, with a decimal only when it has one (gaps make sizes like 448,5). */
export function formatMm(value: number): string {
  return formatDecimal(value, 1)
}

export function formatDims(...dims: Array<number | null | undefined>): string {
  const known = dims.filter((d): d is number => d != null)

  return known.length ? `${known.map(formatMm).join(' × ')} mm` : '—'
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))
}

export function uid(): string {
  // randomUUID only exists in secure contexts (not on plain http LAN addresses)...
  if (typeof crypto.randomUUID === 'function')
    return crypto.randomUUID()

  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
