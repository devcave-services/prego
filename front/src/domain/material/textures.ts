import type { MaterialTexture, TexturePreset } from '@/types'

export interface PresetInfo {
  value: TexturePreset
  label: string
  group: 'Madeira' | 'Painel' | 'Pedra' | 'Outros' | 'Piso'
  /** Real width the photo covers. */
  width_mm: number
  /** Its average colour, for flat drawings and while the photo loads. */
  color: string
}

/** The photographed surfaces in `public/textures` (see its CREDITS.md). Wood grain runs along the photo's width. */
export const TEXTURE_PRESETS: PresetInfo[] = [
  { value: 'oak', label: 'Carvalho', group: 'Madeira', width_mm: 1830, color: '#a17e57' },
  { value: 'light_oak', label: 'Carvalho claro', group: 'Madeira', width_mm: 1000, color: '#dcbf9e' },
  { value: 'teak', label: 'Freijó / teca', group: 'Madeira', width_mm: 1000, color: '#af8257' },
  { value: 'walnut', label: 'Nogueira', group: 'Madeira', width_mm: 800, color: '#907962' },
  { value: 'grey_walnut', label: 'Nogueira cinza', group: 'Madeira', width_mm: 1000, color: '#726e69' },
  { value: 'striped_walnut', label: 'Nogueira rajada', group: 'Madeira', width_mm: 1000, color: '#ba9a7e' },
  { value: 'cherry', label: 'Cerejeira', group: 'Madeira', width_mm: 1000, color: '#e0b084' },
  { value: 'maple', label: 'Marfim', group: 'Madeira', width_mm: 1000, color: '#e3d4b9' },
  { value: 'fendi', label: 'Fendi', group: 'Madeira', width_mm: 1000, color: '#ac957f' },
  { value: 'pine', label: 'Pinus envernizado', group: 'Madeira', width_mm: 1000, color: '#683907' },
  { value: 'plywood', label: 'Compensado', group: 'Painel', width_mm: 500, color: '#ceac81' },
  { value: 'osb', label: 'OSB', group: 'Painel', width_mm: 1250, color: '#bb9771' },
  { value: 'white_marble', label: 'Mármore branco', group: 'Pedra', width_mm: 1200, color: '#e2e2e2' },
  { value: 'black_marble', label: 'Mármore preto', group: 'Pedra', width_mm: 1200, color: '#3d3f3e' },
  { value: 'travertine', label: 'Travertino', group: 'Pedra', width_mm: 1200, color: '#dfcbac' },
  { value: 'concrete', label: 'Cimento queimado', group: 'Pedra', width_mm: 2500, color: '#97938d' },
  { value: 'brushed_metal', label: 'Metal escovado', group: 'Outros', width_mm: 400, color: '#929598' },
  { value: 'linen', label: 'Linho', group: 'Outros', width_mm: 300, color: '#9e9994' },
  { value: 'laminate_floor', label: 'Piso laminado', group: 'Piso', width_mm: 1700, color: '#9b8063' },
  { value: 'herringbone', label: 'Espinha de peixe', group: 'Piso', width_mm: 1500, color: '#93704d' },
]

const byValue = new Map(TEXTURE_PRESETS.map(preset => [preset.value, preset]))

export function presetOf(value: TexturePreset | null | undefined): PresetInfo | null {
  return (value && byValue.get(value)) || null
}

export function blankTexture(): MaterialTexture {
  return { preset: null, image: null, width_mm: null, rotated: false, tint: false, gloss: null }
}

/** Whether there's an image to draw (a texture may also only set the shine of a plain colour). */
export function isTextured(texture: MaterialTexture | null | undefined): texture is MaterialTexture {
  return Boolean(texture?.image || texture?.preset)
}

/** Real width one repetition covers. */
export function textureWidth(texture: MaterialTexture): number {
  return texture.width_mm ?? (texture.image ? null : presetOf(texture.preset)?.width_mm) ?? 1000
}
