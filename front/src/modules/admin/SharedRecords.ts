import type { ResourceClient } from '@/api'
import { ref } from 'vue'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api'
import { ResourceCollection } from '@/stores/ResourceCollection'

interface SharedRecord {
  id: number
}

/**
 * One kind of record every company sees, in the hands of an administrator.
 * Whatever the app already has of the catalog is brought up to date after each change.
 */
export class SharedRecords<T extends SharedRecord, Input> extends ResourceCollection<T, Input> {
  readonly busy = ref(false)
  private readonly refresh: () => unknown

  constructor(client: ResourceClient<T, Input>, refresh: () => unknown, order?: (a: T, b: T) => number) {
    super(client, order)
    this.refresh = refresh
  }

  /** Creates it, or changes `record`. Answers whether it was saved. */
  save(record: T | null, input: Input): Promise<boolean> {
    return this.attempt('Não foi possível salvar.', 'Salvo para todas as empresas.', () => (record ? this.update(record.id, input) : this.create(input)))
  }

  discard(record: T): Promise<boolean> {
    return this.attempt('Não foi possível excluir.', 'Excluído para todas as empresas.', () => this.remove(record.id))
  }

  private async attempt(failure: string, done: string, action: () => Promise<unknown>): Promise<boolean> {
    this.busy.value = true
    try {
      await action()
      await this.refresh()
      toast.success(done)
      return true
    }
    catch (error) {
      toast.error(failure, { description: ApiError.from(error).describe() })
      return false
    }
    finally {
      this.busy.value = false
    }
  }
}
