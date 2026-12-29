import type { Ref } from 'vue'
import type { ResourceClient } from '@/api'
import { ref, shallowRef } from 'vue'
import { useAttempt } from '@/composables/useAttempt'
import { ResourceCollection } from '@/stores/ResourceCollection'

/** The catalog goes by the order an administrator gave it. */
export function byPosition(a: { position: number, name: string }, b: { position: number, name: string }): number {
  return a.position - b.position || a.name.localeCompare(b.name, 'pt-BR')
}

/**
 * One kind of record every company sees, in the hands of an administrator, and
 * the form that changes one. Whatever the app already has of the catalog is
 * brought up to date after each change.
 */
export class SharedRecords<T extends { id: number }, Input> extends ResourceCollection<T, Input> {
  readonly open = ref(false)
  /** The record in the form; null while it's a new one. */
  readonly editing = shallowRef<T | null>(null)
  readonly draft: Ref<Input>

  private readonly request = useAttempt()
  readonly busy = this.request.busy
  private readonly blank: (records: T[]) => Input
  private readonly refresh: () => unknown

  constructor(client: ResourceClient<T, Input>, blank: (records: T[]) => Input, refresh: () => unknown, order?: (a: T, b: T) => number) {
    super(client, order)
    this.blank = blank
    this.refresh = refresh
    this.draft = ref(blank([])) as Ref<Input>
  }

  /** Opens the form on a record, or on a new one. */
  edit(record: T | null, input: Input = this.blank(this.items.value)): void {
    this.editing.value = record
    this.draft.value = input
    this.open.value = true
  }

  async save(input: Input = this.draft.value): Promise<void> {
    const record = this.editing.value
    await this.request.attempt('Não foi possível salvar.', async () => {
      await (record ? this.update(record.id, input) : this.create(input))
      await this.refresh()
      this.open.value = false

      return 'Salvo para todas as empresas.'
    })
  }

  async discard(record: T): Promise<void> {
    await this.request.attempt('Não foi possível excluir.', async () => {
      await this.remove(record.id)
      await this.refresh()

      return 'Excluído para todas as empresas.'
    })
  }
}
