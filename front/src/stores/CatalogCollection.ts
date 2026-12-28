import type { Origin, Restored } from '@/types'
import { ResourceCollection } from './ResourceCollection'

interface CatalogRecord {
  id: number
  key: string
  origin: Origin
}

/** The shared records of the catalog along with the tenant's own, where each version stands in for what it changed. */
export class CatalogCollection<T extends CatalogRecord, Input> extends ResourceCollection<T, Input, Restored<T>> {
  /** Removes a record of the tenant; the shared one it had changed, if any, comes back. */
  override async remove(id: number): Promise<void> {
    const { restored } = await this.client.remove(id)
    this.replace(id, restored)
  }

  /** By key, which a record keeps when the tenant changes it. */
  named(key: string): T | undefined {
    return this.items.value.find(item => item.key === key)
  }

  override expose() {
    return { ...super.expose(), named: this.named.bind(this) }
  }
}
