import type { ValidationErrorBody } from '@/types'
import type { ServerSentEvent } from './eventStream'
import type { StoredValue } from './StoredValue'
import { ApiError } from './ApiError'
import { readEventStream } from './eventStream'

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'
export type QueryParams = Record<string, string | number | boolean | null | undefined>

/** Who the requests are from: a Bearer token, and the tenant they are about. */
export interface ApiSession {
  token: StoredValue
  tenant: StoredValue
}

/**
 * Sends JSON requests to the API with the stored Bearer token, turns error
 * responses into `ApiError`s and reports expired tokens (401) to a handler.
 */
export class ApiClient {
  private readonly baseUrl: string
  readonly session: ApiSession
  private unauthorizedHandler: (() => void) | null = null

  constructor(baseUrl: string, session: ApiSession) {
    this.baseUrl = baseUrl.replace(/\/$/, '')
    this.session = session
  }

  /** Full address of `path`, for what the browser loads by itself (images). */
  url(path: string): string {
    return `${this.baseUrl}${path}`
  }

  /** Called when an authenticated request comes back 401 (expired or revoked token). */
  onUnauthorized(handler: () => void): void {
    this.unauthorizedHandler = handler
  }

  get<T>(path: string, query?: QueryParams): Promise<T> {
    return this.request<T>('GET', withQuery(path, query))
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('POST', path, body)
  }

  put<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('PUT', path, body)
  }

  delete<T = void>(path: string): Promise<T> {
    return this.request<T>('DELETE', path)
  }

  /** One of the files the API keeps (a picture, a 3D model), as it is. */
  async file(path: string): Promise<Uint8Array<ArrayBuffer>> {
    const response = await this.send('GET', path, undefined, null)
    if (!response.ok)
      throw this.fail(response, null, null)

    return new Uint8Array(await response.arrayBuffer())
  }

  async request<T>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
    const token = this.session.token.get()
    const response = await this.send(method, path, body, token)

    if (response.status === 204)
      return undefined as T

    const payload = await response.json().catch(() => null)

    if (!response.ok)
      throw this.fail(response, payload, token)

    return payload as T
  }

  /**
   * POSTs `body` and yields the Server-Sent Events of the answer as they arrive.
   * Aborting `signal` stops the request (and the generator) at any point.
   */
  async* stream(path: string, body: unknown, signal?: AbortSignal): AsyncGenerator<ServerSentEvent> {
    const token = this.session.token.get()
    const response = await this.send('POST', path, body, token, signal)

    if (!response.ok)
      throw this.fail(response, await response.json().catch(() => null), token)
    if (!response.body)
      throw new ApiError(response.status, 'A API não enviou resposta.')

    yield * readEventStream(response.body)
  }

  private fail(response: Response, payload: unknown, token: string | null): ApiError {
    if (response.status === 401 && token)
      this.unauthorizedHandler?.()

    return toApiError(response, payload)
  }

  private async send(method: HttpMethod, path: string, body: unknown, token: string | null, signal?: AbortSignal): Promise<Response> {
    const tenant = this.session.tenant.get()

    try {
      return await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: {
          'Accept': 'application/json',
          // The browser writes a form's own header, with its boundary...
          ...(body === undefined || body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(tenant ? { 'X-Tenant': tenant } : {}),
        },
        body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
        signal,
      })
    }
    catch (error) {
      if (signal?.aborted)
        throw error

      throw new ApiError(0, 'Não foi possível conectar à API. Verifique se ela está rodando.')
    }
  }
}

function withQuery(path: string, query: QueryParams | undefined): string {
  const entries = Object.entries(query ?? {}).filter(([, value]) => value !== null && value !== undefined && value !== '')
  if (!entries.length)
    return path

  return `${path}?${new URLSearchParams(entries.map(([key, value]) => [key, String(value)]))}`
}

function toApiError(response: Response, payload: unknown): ApiError {
  if (response.status === 429)
    return new ApiError(429, 'Muitas tentativas. Aguarde um minuto e tente novamente.')

  if (response.status === 404)
    return new ApiError(404, 'Registro não encontrado.')

  const error = payload as Partial<ValidationErrorBody> | null

  return new ApiError(response.status, error?.message ?? response.statusText, error?.errors)
}
