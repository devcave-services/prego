/** An error from the API (or from reaching it: `status` 0 means the request never got an answer). */
export class ApiError extends Error {
  readonly status: number
  /** Field errors of a 422 response, keyed by dotted path (`parts.0.material_id`). */
  readonly errors: Record<string, string[]>

  constructor(status: number, message: string, errors: Record<string, string[]> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.errors = errors
  }

  get isValidation(): boolean {
    return this.status === 422
  }

  get isNotFound(): boolean {
    return this.status === 404
  }

  get isUnreachable(): boolean {
    return this.status === 0
  }

  /** The first message of every invalid field, for a toast or a form summary. */
  get fieldMessages(): string[] {
    return Object.values(this.errors).map(messages => messages[0]!).filter(Boolean)
  }

  /** A short description for a toast: the message, or the first field error when there is one. */
  describe(): string {
    return this.fieldMessages[0] ?? this.message
  }

  static from(error: unknown): ApiError {
    if (error instanceof ApiError)
      return error

    return new ApiError(0, error instanceof Error ? error.message : String(error))
  }
}
