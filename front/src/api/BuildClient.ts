import type { ApiClient } from './ApiClient'
import type { Assembly, Build, BuildOrder } from '@/types'

/** An order with only what matters to it: a module, a piece or a recipe, in some size. */
export type BuildRequest = Partial<BuildOrder> & Pick<BuildOrder, 'width_mm' | 'height_mm' | 'depth_mm'>

interface Waiting {
  order: BuildOrder
  resolve: (build: Build) => void
  reject: (error: unknown) => void
}

const EMPTY_ORDER: Omit<BuildOrder, 'width_mm' | 'height_mm' | 'depth_mm'> = {
  module_id: null,
  piece_id: null,
  recipe: null,
  params: {},
  material_id: null,
  back_material_id: null,
  tube_material_id: null,
  clearance_mm: null,
  host_uid: null,
  sketch: false,
}

/** How many orders the API takes in one request. */
const MOST_ORDERS = 60

/**
 * Has the API turn modules and pieces into parts, in the tenant's materials.
 * Nothing is saved. Orders made at the same moment go in one request.
 */
export class BuildClient {
  private readonly http: ApiClient
  private waiting: Waiting[] = []

  constructor(http: ApiClient) {
    this.http = http
  }

  /** What came out of each order, in the same sequence. */
  create(orders: BuildRequest[]): Promise<Build[]> {
    if (!this.waiting.length)
      setTimeout(() => this.send())

    return Promise.all(orders.map(order => new Promise<Build>((resolve, reject) => {
      this.waiting.push({ order: { ...EMPTY_ORDER, ...order }, resolve, reject })
    })))
  }

  private send(): void {
    const all = this.waiting
    this.waiting = []
    for (let i = 0; i < all.length; i += MOST_ORDERS)
      void this.post(all.slice(i, i + MOST_ORDERS))
  }

  private async post(batch: Waiting[]): Promise<void> {
    try {
      const builds = await this.http.post<Build[]>('/builds', { orders: batch.map(({ order }) => order) })
      batch.forEach(({ resolve }, i) => resolve(builds[i]!))
    }
    catch (error) {
      batch.forEach(({ reject }) => reject(error))
    }
  }
}

export function isBuilt(build: Build): build is Assembly {
  return 'parts' in build
}
