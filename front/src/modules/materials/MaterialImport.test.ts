import type { Material, MaterialCandidate, MaterialImportEvent, MaterialInput } from '@/types'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api'
import { merged, MaterialImport, missing, toInput } from './MaterialImport'

const candidate = (changes: Partial<MaterialCandidate> = {}): MaterialCandidate => ({
  name: 'MDF Freijó 18mm',
  kind: 'sheet',
  family: 'mdf',
  hardware_kind: null,
  unit: 'sheet',
  length_mm: 2750,
  width_mm: 1850,
  thickness_mm: 18,
  diameter_mm: null,
  pack_quantity: null,
  section: null,
  section_height_mm: null,
  unit_price: 459.9,
  stock_quantity: null,
  color: '#b08457',
  texture: 'teak',
  notes: null,
  ...changes,
})

const registered = { ...toInput(candidate({ name: 'MDF FREIJO 18mm', unit_price: 400, texture: null })), id: 7, stock_quantity: 3, created_at: '', updated_at: '' } as Material

function importer(events: MaterialImportEvent[], create = vi.fn(async (_: MaterialInput) => {}), update = vi.fn(async (_: number, __: MaterialInput) => {})) {
  const client = {
    async* read() {
      yield * events
    },
  }

  return { run: new MaterialImport(client, { materials: () => [registered], create, update }), create, update }
}

const nothing = { url: 'x', text: '', files: [] }

describe('MaterialImport', () => {
  it('updates the price of what is already registered and creates the rest', async () => {
    const { run, create, update } = importer([
      { type: 'materials', materials: [candidate(), candidate(), candidate({ name: 'OSB 11mm' })] },
      { type: 'done' },
    ])
    await run.read(nothing)

    expect(run.rows.value.map(row => row.existing?.id ?? null)).toEqual([7, null])
    expect(await run.save()).toBe(2)
    expect(update).toHaveBeenCalledWith(7, expect.objectContaining({ name: 'MDF FREIJO 18mm', unit_price: '459.90', stock_quantity: 3 }))
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ name: 'OSB 11mm', texture: expect.objectContaining({ preset: 'teak' }) }))
  })

  it('leaves out what is unselected or incomplete, and keeps the reason of a refused one', async () => {
    const create = vi.fn(async (input: MaterialInput) => {
      if (input.name === 'Ruim')
        throw new ApiError(500, 'Falhou')
    })
    const { run } = importer([
      { type: 'materials', materials: [candidate({ name: 'A' }), candidate({ name: 'B', unit_price: null }), candidate({ name: 'Ruim' }), candidate({ name: 'C' })] },
      { type: 'done' },
    ], create)
    await run.read(nothing)
    run.rows.value[0]!.selected = false

    expect(missing(run.rows.value[1]!.candidate)).toEqual(['preço'])
    expect(await run.save()).toBe(1)
    expect(run.rows.value.map(row => row.state)).toEqual(['pending', 'pending', 'failed', 'saved'])
    expect(run.rows.value[2]!.error).toContain('Falhou')
  })

  it('tells when the site blocks readers and when the answer is cut short', async () => {
    const { run } = importer([
      { type: 'step', id: 's0', label: 'Abrindo loja' },
      { type: 'warning', message: 'Não permite', blocked: true },
    ])
    await run.read(nothing)

    expect(run.blocked.value).toBe(true)
    expect(run.error.value).toContain('conexão')
    expect(run.steps.value[0]!.state).toBe('failed')
  })

  it('asks for what it can\'t work out by the name', () => {
    expect(missing(candidate({ family: null }))).toEqual(['do que é feito'])
    expect(missing(candidate({ kind: 'hardware', family: null, thickness_mm: null }))).toEqual(['que ferragem é'])
    expect(missing(candidate({ kind: 'hardware', hardware_kind: 'screw' }))).toEqual([])
    expect(missing(candidate({ kind: 'tube' }))).toEqual(['seção'])
  })

  it('takes how many come in the box along with its price', () => {
    const screws = candidate({ name: 'Parafuso 4 × 40', kind: 'hardware', family: null, hardware_kind: 'screw', diameter_mm: 4, length_mm: 40, pack_quantity: 100, unit_price: 25 })
    expect(toInput(screws)).toMatchObject({ hardware_kind: 'screw', pack_quantity: 100, unit_price: '25.00' })

    const known = { ...toInput(screws), id: 8, pack_quantity: 1 } as Material
    expect(merged(known, screws).pack_quantity).toBe(100)
    expect(merged(known, { ...screws, unit_price: null }).pack_quantity).toBe(1)
  })

  it('keeps what the user set up when merging', () => {
    const result = merged({ ...registered, notes: 'meu', color: '#111111' }, candidate({ unit_price: null, notes: 'loja' }))

    expect(result).toMatchObject({ unit_price: '400.00', notes: 'meu', color: '#111111' })
  })
})
