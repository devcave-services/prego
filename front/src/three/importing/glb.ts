/** Reading and writing the GLB container: a header, a JSON chunk and one binary chunk. */

const MAGIC = 0x46546C67
const JSON_CHUNK = 0x4E4F534A
const BIN_CHUNK = 0x004E4942
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }

type Json = Record<string, any>
type Bytes = Uint8Array<ArrayBuffer>

/** Finds the file a glTF names; null when it's missing. */
export type FileResolver = (uri: string) => Promise<Bytes | null>

export function isGlb(bytes: Uint8Array): boolean {
  return bytes.length > 20 && new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true) === MAGIC
}

export function readGlb(bytes: Bytes): { json: Json, bin: Bytes } {
  if (!isGlb(bytes))
    throw new Error('O arquivo não é um GLB válido.')

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const jsonLength = view.getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))) as Json
  const at = 20 + jsonLength
  const bin = at + 8 <= bytes.length ? bytes.subarray(at + 8, at + 8 + view.getUint32(at, true)) : new Uint8Array()

  return { json, bin }
}

export function writeGlb(json: Json, bin: Uint8Array): Bytes {
  const text = pad(new TextEncoder().encode(JSON.stringify(json)), 0x20)
  const data = pad(bin, 0)
  const out = new Uint8Array(20 + text.length + (data.length ? 8 + data.length : 0))
  const view = new DataView(out.buffer)
  view.setUint32(0, MAGIC, true)
  view.setUint32(4, 2, true)
  view.setUint32(8, out.length, true)
  view.setUint32(12, text.length, true)
  view.setUint32(16, JSON_CHUNK, true)
  out.set(text, 20)
  if (data.length) {
    view.setUint32(20 + text.length, data.length, true)
    view.setUint32(24 + text.length, BIN_CHUNK, true)
    out.set(data, 28 + text.length)
  }

  return out
}

/** Puts a glTF and the files it names in a single GLB, without touching meshes or images. `missing` lists images not found. */
export async function packGltf(source: Json, resolve: FileResolver): Promise<{ glb: Bytes, missing: string[] }> {
  const json = structuredClone(source)
  const pieces: Uint8Array[] = []
  const missing: string[] = []
  let length = 0
  const append = (bytes: Uint8Array) => {
    const at = length
    const padded = pad(bytes, 0)
    pieces.push(padded)
    length += padded.length
    return at
  }
  const fetchUri = (uri: string) => uri.startsWith('data:') ? Promise.resolve(fromDataUri(uri)) : resolve(decodeUri(uri))

  const offsets: number[] = []
  for (const buffer of json.buffers ?? []) {
    const bytes = buffer.uri ? await fetchUri(buffer.uri) : null
    if (!bytes)
      throw new Error(`Falta o arquivo "${buffer.uri ?? '.bin'}" do modelo. Envie-o junto, ou o ZIP inteiro.`)
    offsets.push(append(bytes))
  }
  json.bufferViews ??= []
  for (const view of json.bufferViews as Json[]) {
    // Compressed meshes point at a buffer from inside an extension too...
    for (const holder of [view, ...Object.values((view.extensions ?? {}) as Record<string, Json>)]) {
      if (typeof holder.buffer !== 'number')
        continue
      holder.byteOffset = (holder.byteOffset ?? 0) + offsets[holder.buffer]!
      holder.buffer = 0
    }
  }

  for (const image of json.images ?? []) {
    if (!image.uri)
      continue
    const uri = image.uri as string
    const bytes = await fetchUri(uri)
    if (!bytes)
      missing.push(decodeUri(uri))
    image.mimeType ??= uri.startsWith('data:') ? uri.slice(5, uri.search(/[;,]/)) : MIME[uri.split('.').pop()!.toLowerCase()] ?? 'image/png'
    image.bufferView = json.bufferViews.length
    const data = bytes ?? WHITE_PIXEL
    if (!bytes)
      image.mimeType = 'image/png'
    json.bufferViews.push({ buffer: 0, byteOffset: append(data), byteLength: data.length })
    delete image.uri
  }
  if (!json.bufferViews.length)
    delete json.bufferViews
  json.buffers = length ? [{ byteLength: length }] : undefined

  const bin = new Uint8Array(length)
  let at = 0
  for (const piece of pieces) {
    bin.set(piece, at)
    at += piece.length
  }

  return { glb: writeGlb(json, bin), missing }
}

/** Turns the whole model by a quaternion, leaving its meshes alone. */
export function rotateGlb(bytes: Bytes, rotation: [number, number, number, number]): Bytes {
  const { json, bin } = readGlb(bytes)
  json.nodes ??= []
  for (const scene of json.scenes ?? []) {
    if (!scene.nodes?.length)
      continue
    json.nodes.push({ name: 'giro', rotation, children: scene.nodes })
    scene.nodes = [json.nodes.length - 1]
  }

  return writeGlb(json, bin)
}

function pad(bytes: Uint8Array, filler: number): Uint8Array {
  const extra = (4 - (bytes.length % 4)) % 4
  if (!extra)
    return bytes
  const out = new Uint8Array(bytes.length + extra).fill(filler, bytes.length)
  out.set(bytes)

  return out
}

function decodeUri(uri: string): string {
  try {
    return decodeURIComponent(uri)
  }
  catch {
    return uri
  }
}

function fromDataUri(uri: string): Bytes {
  const comma = uri.indexOf(',')
  const body = uri.slice(comma + 1)
  const text = uri.slice(0, comma).endsWith(';base64') ? atob(body) : decodeURIComponent(body)

  return Uint8Array.from(text, char => char.charCodeAt(0))
}

export const WHITE_PIXEL = fromDataUri('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=')
