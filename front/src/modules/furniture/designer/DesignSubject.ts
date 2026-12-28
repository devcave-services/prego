import type { BuiltModule, FurnitureInput, FurnitureModuleInput } from '@/types'
import { FurnitureDocument } from '@/domain/furniture'
import { furnitureFromModule, moduleFrom, moduleInput } from '@/domain/modules'
import { useFurnitureModulesStore, useFurnitureStore } from '@/stores'

/** What saving answers: words for the user, and the address when the record got one. */
export interface SaveResult {
  message: string
  description?: string
  path?: string
}

/** What the designer is open on, and how that is kept. */
export interface DesignSubject {
  /** In the messages: "móvel", "módulo". */
  readonly noun: string
  readonly list: { label: string, path: string }
  readonly isModule: boolean
  readonly isNew: boolean
  /** Of the module being edited, which can't go into itself. */
  readonly moduleKey?: string
  save: (draft: FurnitureInput) => Promise<SaveResult>
}

export class FurnitureSubject implements DesignSubject {
  readonly noun = 'móvel'
  readonly list = { label: 'Móveis', path: '/moveis' }
  readonly isModule = false
  /** Null until it's saved for the first time. */
  readonly id: number | null
  private readonly store = useFurnitureStore()

  constructor(id: number | null) {
    this.id = id
  }

  get isNew(): boolean {
    return this.id === null
  }

  async save(draft: FurnitureInput): Promise<SaveResult> {
    const input = new FurnitureDocument(draft).toInput()
    if (this.id !== null) {
      await this.store.update(this.id, input)
      return { message: 'Móvel salvo.' }
    }

    const created = await this.store.create(input)
    this.store.draft = null

    return { message: `${created.name} criado.`, path: `/moveis/${created.id}` }
  }
}

export class ModuleSubject implements DesignSubject {
  readonly noun = 'módulo'
  readonly list = { label: 'Módulos', path: '/modulos' }
  readonly isModule = true
  readonly isNew = false
  /** Changes when a shared module is saved: the tenant gets a version of its own. */
  private module: BuiltModule
  /** What the recipe made; the API gives the parts other uids each time it's asked. */
  private readonly made: string
  private readonly store = useFurnitureModulesStore()
  readonly moduleKey: string

  constructor(module: BuiltModule) {
    this.module = module
    this.moduleKey = module.key
    this.made = contentOf(furnitureFromModule(module))
  }

  async save(draft: FurnitureInput): Promise<SaveResult> {
    const before = this.module
    const adjusts = before.recipe !== null && contentOf(draft) === this.made
    this.module = await this.store.update(before.id, adjusts ? this.adjustable(draft) : this.fixed(draft))

    const notes = [
      before.origin === 'shared' && 'A versão da sua empresa fica no lugar da original, que dá para restaurar em Módulos.',
      before.recipe && !adjusts && 'Como as peças mudaram, ele não se ajusta mais sozinho a outras medidas.',
    ].filter(Boolean)

    return { message: 'Módulo salvo.', description: notes.join(' ') || undefined }
  }

  private fixed(draft: FurnitureInput): FurnitureModuleInput {
    const { section, rooms } = this.module
    const input = new FurnitureDocument(draft).toInput()

    return moduleFrom(input, { name: input.name, description: input.description, section, rooms })
  }

  /** While its parts are the ones the recipe makes, the module can still be made in other sizes. */
  private adjustable(draft: FurnitureInput): FurnitureModuleInput {
    const { name, description, mounting, load_profile, accessories, fastening, decorations } = this.fixed(draft)

    return { ...moduleInput(this.module), name, description, mounting, load_profile, accessories, fastening, decorations }
  }
}

function contentOf(furniture: FurnitureInput): string {
  const { parts, mechanisms, joint_overrides } = new FurnitureDocument(furniture).toInput()

  return JSON.stringify([parts, mechanisms, joint_overrides])
}
