import type { ApiClient } from './ApiClient'
import type { SceneModel, SceneModelInput } from '@/types'
import { ResourceClient } from './ResourceClient'

/** The user's imported 3D models. The file goes once, on creation; after that only the name changes. */
export class SceneModelClient extends ResourceClient<SceneModel, SceneModelInput> {
  private readonly api: ApiClient

  constructor(http: ApiClient) {
    super(http, '/scene-models')
    this.api = http
  }

  override create({ file, ...fields }: SceneModelInput): Promise<SceneModel> {
    const form = new FormData()
    for (const [key, value] of Object.entries(fields)) {
      if (value !== null && value !== undefined)
        form.append(key, String(value))
    }
    if (file)
      form.append('file', file, 'modelo.glb')

    return this.api.post<SceneModel>(this.path, form)
  }

  override update(id: number, { name }: SceneModelInput): Promise<SceneModel> {
    return this.api.put<SceneModel>(`${this.path}/${id}`, { name })
  }

  fileUrl(file: string): string {
    return this.api.url(pathOf(file))
  }

  download(file: string): Promise<Uint8Array<ArrayBuffer>> {
    return this.api.file(pathOf(file))
  }
}

const pathOf = (file: string) => `/model-files/${encodeURIComponent(file)}`
