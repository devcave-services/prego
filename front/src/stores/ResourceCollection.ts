import type { ComputedRef, Ref, ShallowRef } from 'vue'
import type { ResourceClient } from '@/api'
import { computed, ref, shallowRef } from 'vue'
import { ApiError } from '@/api'

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

interface Model {
  id: number
}

/**
 * The client-side copy of one API resource: loads the list once, and keeps it in
 * sync with what the API answers to every create, update and delete.
 */
export class ResourceCollection<T extends Model, Input, Removed = void> {
  readonly items: Ref<T[]> = ref([]) as Ref<T[]>
  readonly status: Ref<LoadStatus> = ref('idle')
  readonly error: ShallowRef<ApiError | null> = shallowRef(null)
  readonly byId: ComputedRef<Map<number, T>> = computed(() => new Map(this.items.value.map(item => [item.id, item])))

  protected readonly client: ResourceClient<T, Input, Removed>
  private readonly order: ((a: T, b: T) => number) | undefined
  private pending: Promise<void> | null = null

  constructor(client: ResourceClient<T, Input, Removed>, order?: (a: T, b: T) => number) {
    this.client = client
    this.order = order
  }

  find(id: number): T | undefined {
    return this.byId.value.get(id)
  }

  /** Fetches the list the first time (or again with `force`); concurrent calls share one request. */
  load(force = false): Promise<void> {
    if (this.status.value === 'ready' && !force)
      return Promise.resolve()

    this.pending ??= this.fetch().finally(() => {
      this.pending = null
    })

    return this.pending
  }

  async create(input: Input): Promise<T> {
    const created = await this.client.create(input)
    this.items.value = this.sorted([...this.items.value, created])

    return created
  }

  async update(id: number, input: Input): Promise<T> {
    const updated = await this.client.update(id, input)
    this.replace(id, updated)

    return updated
  }

  async remove(id: number): Promise<void> {
    await this.client.remove(id)
    this.replace(id, null)
  }

  /** Has the list fetched again the next time a page loads it, without emptying it meanwhile. */
  expire(): void {
    if (this.status.value === 'ready')
      this.status.value = 'idle'
  }

  /** Forgets everything (on logout), so the next user starts from a fresh load. */
  clear(): void {
    this.items.value = []
    this.status.value = 'idle'
    this.error.value = null
  }

  /** The members a Pinia setup store exposes; methods are bound so they survive destructuring. */
  expose() {
    return {
      items: this.items,
      status: this.status,
      error: this.error,
      byId: this.byId,
      find: this.find.bind(this),
      load: this.load.bind(this),
      create: this.create.bind(this),
      update: this.update.bind(this),
      remove: this.remove.bind(this),
      expire: this.expire.bind(this),
      clear: this.clear.bind(this),
    }
  }

  /** Puts another record where one was, or nothing. */
  protected replace(id: number, by: T | null): void {
    this.items.value = this.sorted(this.items.value.flatMap(item => item.id === id ? (by ? [by] : []) : [item]))
  }

  private async fetch(): Promise<void> {
    this.status.value = 'loading'
    this.error.value = null

    try {
      this.items.value = this.sorted(await this.client.list())
      this.status.value = 'ready'
    }
    catch (error) {
      this.error.value = ApiError.from(error)
      this.status.value = 'error'
      throw this.error.value
    }
  }

  private sorted(items: T[]): T[] {
    return this.order ? [...items].sort(this.order) : items
  }
}

/** Deep copy of plain JSON data; unlike structuredClone it accepts Vue proxies. */
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value))
}
