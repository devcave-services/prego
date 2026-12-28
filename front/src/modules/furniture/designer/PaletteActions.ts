import type { ComputedRef, Ref } from 'vue'
import type { DesignSelection } from './DesignSelection'
import type { BuildRequest } from '@/api'
import type { FurnitureDocument } from '@/domain/furniture'
import type { InsertableModule } from '@/domain/modules'
import type { BuiltModule, FurniturePart, PartTemplateEntry } from '@/types'
import { computed } from 'vue'
import { toast } from 'vue-sonner'
import { api, ApiError, isBuilt } from '@/api'
import { MaterialSpec } from '@/domain/material'
import { insertModule, sharedModule } from '@/domain/modules'
import { FurnitureSpace, PiecePlacer, PlacementError } from '@/domain/pieces'
import { formatNumber } from '@/lib/format'
import { clone, useMaterialsStore } from '@/stores'

/** Adds pieces and modules of the palette to the furniture. */
export class PaletteActions {
  /** The selected parts when they form a cabinet: what goes inside one then goes in it, not across the whole furniture. */
  readonly host: ComputedRef<FurniturePart[]>

  private readonly doc: Ref<FurnitureDocument>
  private readonly selection: DesignSelection
  private readonly materials = useMaterialsStore()
  private readonly placer = new PiecePlacer(orders => api.builds.create(orders))
  /** Each one is placed after what the click before it added. */
  private queue: Promise<void> = Promise.resolve()

  constructor(doc: Ref<FurnitureDocument>, selection: DesignSelection) {
    this.doc = doc
    this.selection = selection
    this.host = computed(() => {
      const chosen = selection.parts.parts.value
      return chosen.length < doc.value.parts.length && new FurnitureSpace(chosen).isCarcass ? chosen : []
    })
  }

  addPiece(piece: PartTemplateEntry): Promise<void> {
    return this.enqueue('Não foi possível adicionar a peça.', () => this.placePiece(piece))
  }

  /** Puts a module next to what is already there, and leaves all of it selected. */
  addModule(module: BuiltModule): Promise<void> {
    return this.enqueue('Não foi possível adicionar o módulo.', async () => {
      const added = insertModule(this.doc.value, clone(await this.inSelectedMaterial(module)))
      this.selection.selectAll(added.map(p => p.uid))
    })
  }

  private async placePiece(piece: PartTemplateEntry): Promise<void> {
    const host = goesInside(piece) ? this.host.value : []
    const placed = await this.placer.place(piece, host.length ? host : this.doc.value.parts, this.selectedMaterial(host))
    const module = sharedModule(host)
    const added = placed.parts.map(part => ({ ...part, module }))
    this.doc.value.addParts(added, placed.mechanisms, { y: placed.lifted, z: placed.shifted }, placed.overrides)

    if (placed.shifted)
      toast.info(`Peças movidas ${formatNumber(placed.shifted)} mm para a frente, para caber atrás.`)
    if (placed.lifted)
      toast.info(`Móvel erguido ${formatNumber(placed.lifted)} mm para a peça caber embaixo.`)
    // The cabinet stays selected, so the next piece goes in it too...
    if (host.length)
      this.selection.selectAll([...host, ...added].map(p => p.uid))
    else
      this.selection.select(added[0]?.uid ?? null)
  }

  /** What the selected part is made of, for the new ones to match. */
  private selectedMaterial(host: FurniturePart[]): Partial<BuildRequest> {
    const part = this.selection.part.value ?? host.find(p => p.role === 'structure')
    const material = part && this.materials.find(part.material_id)
    const spec = MaterialSpec.of(material)
    if (!material)
      return {}
    if (spec.isBar)
      return { tube_material_id: material.id }

    return spec.suitsCarcass ? { material_id: material.id } : {}
  }

  /** The module as the tenant has it, or made again in the material of the selected part. */
  private async inSelectedMaterial(module: BuiltModule): Promise<InsertableModule> {
    const choice = this.selectedMaterial(this.host.value)
    if (module.unavailable)
      throw new PlacementError(module.unavailable)
    if (!module.recipe || !Object.keys(choice).length)
      return module

    const { id: module_id, width_mm, height_mm, depth_mm } = module
    const [build] = await api.builds.create([{ module_id, width_mm, height_mm, depth_mm, ...choice }])
    if (!build || !isBuilt(build))
      throw new PlacementError(build?.error)

    return { ...module, ...build }
  }

  private enqueue(failure: string, add: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(async () => {
      try {
        await add()
      }
      catch (error) {
        if (error instanceof PlacementError)
          toast.error(error.message)
        else
          toast.error(failure, { description: ApiError.from(error).describe() })
      }
    })

    return this.queue
  }
}

/** Tops, plinths and legs go along the whole furniture; the rest fits a cabinet of it. */
function goesInside({ placement }: PartTemplateEntry): boolean {
  return ['front', 'shelf', 'gap', 'bay', 'divider', 'back'].includes(placement)
}
