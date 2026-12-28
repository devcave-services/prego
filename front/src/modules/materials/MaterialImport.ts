import type { MaterialImportClient } from '@/api'
import type { RequiredField } from '@/domain/material'
import type { Material, MaterialCandidate, MaterialImportInput, MaterialInput } from '@/types'
import { computed, ref } from 'vue'
import { ApiError } from '@/api'
import { blankTexture, missingFields } from '@/domain/material'
import { normalize } from '@/lib/text'
import { inputOf } from '@/modules/materials/MaterialDraft'

export interface ImportStep {
  id: string
  label: string
  state: 'running' | 'ok' | 'failed'
}

/** One material under review. */
export interface ImportRow {
  id: number
  candidate: MaterialCandidate
  selected: boolean
  /** The registered material it looks to be; saving updates it unless `asNew`. */
  existing: Material | null
  asNew: boolean
  state: 'pending' | 'saving' | 'saved' | 'failed'
  error: string | null
}

/** What the import needs from the app. */
export interface MaterialImportHost {
  materials: () => Material[]
  create: (input: MaterialInput) => Promise<unknown>
  update: (id: number, input: MaterialInput) => Promise<unknown>
}

const FIELD_NAMES: Record<RequiredField, string> = {
  family: 'do que é feito',
  hardware_kind: 'que ferragem é',
  section: 'seção',
  length_mm: 'comprimento',
  width_mm: 'largura',
  thickness_mm: 'espessura',
}

/** For what the source didn't show. */
export const NO_COLOR = '#cbd5e1'

/**
 * One import: reads the sources through the API, collects what it finds as
 * rows the user reviews, and saves the chosen ones as materials.
 */
export class MaterialImport {
  readonly steps = ref<ImportStep[]>([])
  readonly rows = ref<ImportRow[]>([])
  readonly warnings = ref<string[]>([])
  /** A site refused to be read: the user can bring its content instead. */
  readonly blocked = ref(false)
  readonly error = ref<string | null>(null)
  readonly reading = ref(false)
  readonly saving = ref(false)
  /** A reading ended (found something or not). */
  readonly finished = ref(false)

  readonly chosen = computed(() => this.rows.value.filter(row => row.selected && row.state !== 'saved'))
  readonly savable = computed(() => this.chosen.value.filter(row => !missing(row.candidate).length))

  private readonly client: Pick<MaterialImportClient, 'read'>
  private readonly host: MaterialImportHost
  private controller: AbortController | null = null
  private nextId = 1

  constructor(client: Pick<MaterialImportClient, 'read'>, host: MaterialImportHost) {
    this.client = client
    this.host = host
  }

  /** Reads more sources; what was already found stays. */
  async read(input: MaterialImportInput): Promise<void> {
    if (this.reading.value)
      return

    const controller = new AbortController()
    this.controller = controller
    this.steps.value = []
    this.warnings.value = []
    this.blocked.value = false
    this.error.value = null
    this.finished.value = false
    this.reading.value = true
    let ended = false

    try {
      for await (const event of this.client.read(input, controller.signal)) {
        switch (event.type) {
          case 'step':
            this.steps.value.push({ id: event.id, label: event.label, state: 'running' })
            break
          case 'step_done': {
            const step = this.steps.value.find(s => s.id === event.id)
            if (step)
              step.state = event.ok ? 'ok' : 'failed'
            break
          }
          case 'materials':
            event.materials.forEach(candidate => this.add(candidate))
            break
          case 'warning':
            this.warnings.value.push(event.message)
            this.blocked.value ||= event.blocked
            break
          case 'error':
            this.error.value = event.message
            break
          case 'done':
            ended = true
        }
      }
      if (!ended && !this.error.value)
        this.error.value = 'A conexão caiu antes do fim: pode faltar material na lista.'
    }
    catch (error) {
      if (!controller.signal.aborted)
        this.error.value = ApiError.from(error).describe()
    }
    finally {
      // A reading stopped halfway leaves nothing spinning...
      this.steps.value.forEach(step => step.state === 'running' && (step.state = 'failed'))
      this.reading.value = false
      this.finished.value = true
      this.controller = null
    }
  }

  stop(): void {
    this.controller?.abort()
  }

  reset(): void {
    this.stop()
    this.steps.value = []
    this.rows.value = []
    this.warnings.value = []
    this.blocked.value = false
    this.error.value = null
    this.finished.value = false
  }

  /** Saves the chosen rows one by one; a refused row keeps its reason and the others go on. Resolves with how many were saved. */
  async save(): Promise<number> {
    let saved = 0
    this.saving.value = true
    for (const row of this.savable.value) {
      row.state = 'saving'
      row.error = null
      try {
        const existing = row.asNew ? null : row.existing
        if (existing)
          await this.host.update(existing.id, merged(existing, row.candidate))
        else
          await this.host.create(toInput(row.candidate))
        row.state = 'saved'
        saved++
      }
      catch (error) {
        row.state = 'failed'
        row.error = ApiError.from(error).describe()
      }
    }
    this.saving.value = false

    return saved
  }

  private add(candidate: MaterialCandidate) {
    // Overlapping pieces of a long source may give the same thing twice...
    const key = JSON.stringify(candidate)
    if (this.rows.value.some(row => JSON.stringify(row.candidate) === key))
      return

    const existing = this.host.materials().find(m => m.kind === candidate.kind && normalize(m.name) === normalize(candidate.name)) ?? null
    this.rows.value.push({ id: this.nextId++, candidate, selected: true, existing, asNew: false, state: 'pending', error: null })
  }
}

/** What a material can't be saved without and the source didn't say. */
export function missing(candidate: MaterialCandidate): string[] {
  const absent: string[] = []
  if (!candidate.name.trim())
    absent.push('nome')
  if (candidate.unit_price == null)
    absent.push('preço')

  return [...absent, ...missingFields(candidate).map(field => FIELD_NAMES[field])]
}

export function toInput(candidate: MaterialCandidate): MaterialInput {
  const { texture, unit_price, stock_quantity, pack_quantity, color, ...rest } = candidate

  return {
    ...rest,
    name: candidate.name.trim(),
    pack_quantity: pack_quantity ?? 1,
    capacity_kg: null,
    unit_price: (unit_price ?? 0).toFixed(2),
    stock_quantity: stock_quantity ?? 0,
    color: color ?? NO_COLOR,
    texture: texture ? { ...blankTexture(), preset: texture } : null,
    edge_band_mm: null,
    edge_band_material_id: null,
  }
}

/** A registered material with the news from the source: price and what was blank. What the user set up stays. */
export function merged(existing: Material, candidate: MaterialCandidate): MaterialInput {
  const current = inputOf(existing)
  const news = candidate.unit_price == null
    ? {}
    : { unit_price: candidate.unit_price.toFixed(2), unit: candidate.unit, pack_quantity: candidate.pack_quantity ?? current.pack_quantity }

  return {
    ...current,
    ...news,
    stock_quantity: candidate.stock_quantity ?? current.stock_quantity,
    length_mm: current.length_mm ?? candidate.length_mm,
    width_mm: current.width_mm ?? candidate.width_mm,
    thickness_mm: current.thickness_mm ?? candidate.thickness_mm,
    diameter_mm: current.diameter_mm ?? candidate.diameter_mm,
    family: current.family ?? candidate.family,
    hardware_kind: current.hardware_kind ?? candidate.hardware_kind,
    notes: current.notes ?? candidate.notes,
  }
}
