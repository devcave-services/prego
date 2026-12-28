import type { ApiClient } from './ApiClient'

/** Images used as material textures. */
export class TextureClient {
  private readonly http: ApiClient

  constructor(http: ApiClient) {
    this.http = http
  }

  /** Sends an image; resolves with the name a material refers to it by. */
  async upload(image: Blob, name = 'textura.webp'): Promise<string> {
    const form = new FormData()
    form.append('image', image, name)

    return (await this.http.post<{ image: string }>('/textures', form)).image
  }

  url(image: string): string {
    return this.http.url(`/textures/${encodeURIComponent(image)}`)
  }
}
