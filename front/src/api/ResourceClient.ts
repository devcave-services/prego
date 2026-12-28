import type { ApiClient, QueryParams } from './ApiClient'

/** The five REST actions of an API resource (`/materials`, `/materials/{id}`…). `Removed` is what a removal answers. */
export class ResourceClient<T extends { id: number }, Input, Removed = void> {
  private readonly http: ApiClient
  readonly path: string

  constructor(http: ApiClient, path: string) {
    this.http = http
    this.path = path
  }

  list(query?: QueryParams): Promise<T[]> {
    return this.http.get<T[]>(this.path, query)
  }

  get(id: number): Promise<T> {
    return this.http.get<T>(`${this.path}/${id}`)
  }

  create(input: Input): Promise<T> {
    return this.http.post<T>(this.path, input)
  }

  update(id: number, input: Input): Promise<T> {
    return this.http.put<T>(`${this.path}/${id}`, input)
  }

  remove(id: number): Promise<Removed> {
    return this.http.delete<Removed>(`${this.path}/${id}`)
  }
}
