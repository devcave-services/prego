import type { MaterialCandidate, MaterialImportEvent, MaterialImportInput } from '@/types'
import type { ApiClient } from './ApiClient'

/** Finds materials in links, text and files. The API saves nothing: it only proposes. */
export class MaterialImportClient {
  private readonly http: ApiClient

  constructor(http: ApiClient) {
    this.http = http
  }

  async* read(input: MaterialImportInput, signal?: AbortSignal): AsyncGenerator<MaterialImportEvent> {
    const form = new FormData()
    if (input.url.trim())
      form.append('url', input.url.trim())
    if (input.text.trim())
      form.append('text', input.text)
    for (const file of input.files)
      form.append('files[]', file, file.name)

    for await (const { event, data } of this.http.stream('/material-imports', form, signal)) {
      const parsed = toImportEvent(event, data)
      if (parsed)
        yield parsed
    }
  }
}

/** Maps one Server-Sent Event to a `MaterialImportEvent`; the closing marker and unknown events give null. */
export function toImportEvent(event: string, data: string): MaterialImportEvent | null {
  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(data) as Record<string, unknown>
  }
  catch {
    return null
  }

  switch (event) {
    case 'step':
      return { type: 'step', id: String(payload.id), label: String(payload.label) }
    case 'step_done':
      return { type: 'step_done', id: String(payload.id), ok: payload.ok === true }
    case 'materials':
      return { type: 'materials', materials: payload.materials as MaterialCandidate[] }
    case 'warning':
      return { type: 'warning', message: String(payload.message), blocked: payload.blocked === true }
    case 'done':
      return { type: 'done' }
    case 'error':
      return { type: 'error', message: String(payload.message ?? 'A importação parou com um erro.') }
    default:
      return null
  }
}
