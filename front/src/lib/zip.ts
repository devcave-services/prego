export type Bytes = Uint8Array<ArrayBuffer>

/** All that is kept in memory at once, unpacked. */
export const MAX_BYTES = 400 * 1024 * 1024

/** The files in a ZIP, by path. */
export async function unzip(bytes: Bytes): Promise<Array<[string, Bytes]>> {
  const { unzipSync } = await import('three/addons/libs/fflate.module.js')
  let total = 0
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(bytes, {
      // A small ZIP can unpack into something enormous...
      filter: (entry: { name: string, originalSize: number }) => {
        if (entry.name.endsWith('/') || entry.name.startsWith('__MACOSX/'))
          return false
        total += entry.originalSize
        if (total > MAX_BYTES)
          throw new Error('grande')
        return true
      },
    })
  }
  catch {
    throw new Error(total > MAX_BYTES ? 'O ZIP tem mais de 400 MB descompactado.' : 'Não foi possível abrir o ZIP.')
  }

  return Object.entries(entries).map(([path, content]) => [path, new Uint8Array(content)])
}

/** Packs files, by path. Pictures and models are stored as they are, since squeezing them again takes long and saves little. */
export async function zip(files: Map<string, Bytes>): Promise<Bytes> {
  const { zipSync } = await import('three/addons/libs/fflate.module.js')
  const entries = [...files].map(([path, content]) => [path, [content, { level: path.endsWith('.json') ? 6 : 0 }]] as const)

  return new Uint8Array(zipSync(Object.fromEntries(entries) as Parameters<typeof zipSync>[0]))
}
