import type { ApiClient } from './ApiClient'
import type { LibraryFiles, LibraryModel } from '@/types'

/** The free 3D models of Poly Haven, listed through the API. */
export class ModelLibraryClient {
  private readonly http: ApiClient

  constructor(http: ApiClient) {
    this.http = http
  }

  list(): Promise<LibraryModel[]> {
    return this.http.get<LibraryModel[]>('/model-library')
  }

  files(id: string): Promise<LibraryFiles> {
    return this.http.get<LibraryFiles>(`/model-library/${encodeURIComponent(id)}`)
  }
}
