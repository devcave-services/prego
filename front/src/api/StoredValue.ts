/** A short text that outlives the page, such as the Bearer token. */
export interface StoredValue {
  get: () => string | null
  set: (value: string) => void
  clear: () => void
}

export class LocalStorageValue implements StoredValue {
  private readonly key: string

  constructor(key: string) {
    this.key = key
  }

  get(): string | null {
    return localStorage.getItem(this.key)
  }

  set(value: string): void {
    localStorage.setItem(this.key, value)
  }

  clear(): void {
    localStorage.removeItem(this.key)
  }
}

/** Each browser tab keeps its own; a new tab starts with the last one set in any of them. */
export class TabValue implements StoredValue {
  private readonly key: string

  constructor(key: string) {
    this.key = key
  }

  get(): string | null {
    return sessionStorage.getItem(this.key) ?? localStorage.getItem(this.key)
  }

  set(value: string): void {
    sessionStorage.setItem(this.key, value)
    localStorage.setItem(this.key, value)
  }

  clear(): void {
    sessionStorage.removeItem(this.key)
    localStorage.removeItem(this.key)
  }
}
