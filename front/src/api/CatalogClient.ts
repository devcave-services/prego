import type { Restored } from '@/types'
import { ResourceClient } from './ResourceClient'

/**
 * A resource whose records are either shared by every tenant or the tenant's
 * own. Updating a shared one answers with the version made for the tenant, and
 * removing that version answers with the shared one back in its place.
 */
export class CatalogClient<T extends { id: number }, Input> extends ResourceClient<T, Input, Restored<T>> {}
