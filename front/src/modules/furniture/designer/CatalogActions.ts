import type { Ref } from 'vue'
import type { DesignAnalysis } from './DesignAnalysis'
import type { DesignSelection } from './DesignSelection'
import type { PaletteActions } from './PaletteActions'
import type { FurnitureDocument } from '@/domain/furniture'
import type { ModuleDetails } from '@/domain/modules'
import type { PartTemplateEntry, PartTemplateInput } from '@/types'
import { ref } from 'vue'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api'
import { moduleFrom, SECTION_MOUNTING, sectionOf } from '@/domain/modules'
import { blankPiece, placementFor, slotFor } from '@/domain/pieces'
import { useFurnitureModulesStore, useMaterialsStore, usePartTemplatesStore } from '@/stores'

const NUMBER = /\s+\d+$/

/** Keeps parts of the furniture in the catalogue, as a module or as a piece of the palette. */
export class CatalogActions {
  readonly moduleOpen = ref(false)
  readonly moduleDetails = ref<ModuleDetails>({ name: '', description: null, section: 'base', rooms: [] })
  /** Parts to save as a module; null for the whole furniture. */
  readonly moduleUids = ref<string[] | null>(null)
  readonly pieceOpen = ref(false)
  /** Null while it's a new one. */
  readonly editedPiece = ref<PartTemplateEntry | null>(null)
  readonly pieceDraft = ref<PartTemplateInput>(blankPiece())
  readonly managerOpen = ref(false)
  readonly saving = ref(false)

  private readonly doc: Ref<FurnitureDocument>
  private readonly selection: DesignSelection
  private readonly analysis: DesignAnalysis
  private readonly palette: PaletteActions
  private readonly modules = useFurnitureModulesStore()
  private readonly pieces = usePartTemplatesStore()
  private readonly materials = useMaterialsStore()

  constructor(doc: Ref<FurnitureDocument>, selection: DesignSelection, analysis: DesignAnalysis, palette: PaletteActions) {
    this.doc = doc
    this.selection = selection
    this.analysis = analysis
    this.palette = palette
  }

  openManager(): void {
    this.managerOpen.value = true
  }

  askModule(uids: string[] | null): void {
    const input = this.doc.value.toModule(uids ?? undefined)
    if (!input.parts.length)
      return

    this.moduleUids.value = uids
    this.moduleDetails.value = { name: uids ? '' : input.name, description: uids ? null : input.description, section: sectionOf(input), rooms: [] }
    this.moduleOpen.value = true
  }

  async saveModule(details: ModuleDetails): Promise<void> {
    const uids = this.moduleUids.value
    const input = this.doc.value.toModule(uids ?? undefined)
    const mounting = uids ? SECTION_MOUNTING[details.section] : input.mounting

    await this.keep('Não foi possível salvar o módulo.', async () => {
      const saved = await this.modules.create(moduleFrom({ ...input, mounting }, details))
      this.moduleOpen.value = false
      toast.success(`Módulo "${saved.name}" criado.`, { description: 'Ele já aparece na aba Módulos, para usar em qualquer móvel.' })
    })
  }

  editPiece(piece: PartTemplateEntry): void {
    const { id: _i, tenant_id: _t, key: _k, position: _p, origin: _o, created_at: _c, updated_at: _u, ...input } = piece
    this.askPiece(input, piece)
  }

  newPiece(): void {
    this.askPiece(blankPiece())
  }

  /** Opens the form filled from the selected part (sizes, material, role and its hinge or slide). */
  pieceFromSelected(): void {
    const part = this.selection.part.value
    if (!part)
      return

    const mechanism = this.doc.value.mechanismOf(part.uid) ?? this.analysis.mechanisms.value.find(m => m.part_uids.includes(part.uid))
    this.askPiece({
      ...blankPiece(),
      name: part.name.replace(NUMBER, ''),
      role: part.role,
      placement: placementFor(part),
      material_slot: slotFor(this.materials.find(part.material_id)),
      material_id: part.material_id,
      width_mm: part.width_mm,
      height_mm: part.height_mm,
      depth_mm: part.depth_mm,
      behavior: mechanism?.kind ?? 'none',
      hinge_edge: mechanism?.kind === 'hinge' ? mechanism.edge : null,
      limit: mechanism?.limit ?? null,
      clearance_mm: mechanism?.clearance_mm ?? null,
    })
  }

  async savePiece(input: PartTemplateInput, addNow: boolean): Promise<void> {
    const edited = this.editedPiece.value
    let saved: PartTemplateEntry | undefined
    await this.keep('Não foi possível salvar a peça.', async () => {
      saved = edited ? await this.pieces.update(edited.id, input) : await this.pieces.create(input)
      this.pieceOpen.value = false
      toast.success(edited ? `"${saved.name}" atualizada.` : `"${saved.name}" está na aba Peças.`)
    })

    if (saved && addNow)
      await this.palette.addPiece(saved)
  }

  /** A changed one goes back to the original; one of the tenant's goes away. */
  async removePiece(piece: PartTemplateEntry): Promise<void> {
    await this.keep('Não foi possível remover a peça.', async () => {
      await this.pieces.remove(piece.id)
      toast.success(piece.origin === 'customized' ? `"${piece.name}" voltou a ser a original.` : `"${piece.name}" excluída.`)
    })
  }

  private askPiece(draft: PartTemplateInput, edited: PartTemplateEntry | null = null): void {
    this.pieceDraft.value = draft
    this.editedPiece.value = edited
    this.pieceOpen.value = true
  }

  private async keep(failure: string, action: () => Promise<void>): Promise<void> {
    this.saving.value = true
    try {
      await action()
    }
    catch (error) {
      toast.error(failure, { description: ApiError.from(error).describe() })
    }
    finally {
      this.saving.value = false
    }
  }
}
