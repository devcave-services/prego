export interface Message {
  name: string
  email: string
  topic: string
  language: string
  message: string
  website: string
}

/** The application's address. The site's server writes it into the page; in development it's the local API. */
function address(): string {
  const given = document.querySelector<HTMLMetaElement>('meta[name="app"]')?.content ?? ''

  return given.startsWith('http') ? given : 'http://127.0.0.1:8000'
}

export async function sendMessage(message: Message): Promise<{ state: 'sent' | 'writing' | 'failed' | 'tooMany', wrong: string[] }> {
  try {
    const response = await fetch(`${address()}/api/contact-messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(20_000),
    })
    if (response.ok)
      return { state: 'sent', wrong: [] }
    if (response.status === 422) {
      const wrong = Object.keys((await response.json()).errors ?? {})

      return { state: wrong.some(field => ['name', 'email', 'message'].includes(field)) ? 'writing' : 'failed', wrong }
    }

    return { state: response.status === 429 ? 'tooMany' : 'failed', wrong: [] }
  }
  catch {
    return { state: 'failed', wrong: [] }
  }
}
