import { describe, expect, it } from 'vitest'
import { isGlb, packGltf, readGlb, rotateGlb, writeGlb } from './glb'
import { ModelBundle } from './ModelBundle'
import { guessUnit } from './ModelImporter'

const bytes = (...values: number[]) => new Uint8Array(values)

describe('packing a glTF', () => {
  const gltf = {
    asset: { version: '2.0' },
    buffers: [{ uri: 'a.bin', byteLength: 3 }, { uri: 'data:application/octet-stream;base64,CQk=', byteLength: 2 }],
    bufferViews: [
      { buffer: 0, byteOffset: 1, byteLength: 2 },
      { buffer: 1, byteLength: 2, extensions: { EXT_meshopt_compression: { buffer: 1, byteOffset: 0, byteLength: 2 } } },
    ],
    images: [{ uri: 'textures/cor%20azul.jpg' }, { uri: 'sumiu.png' }],
  }
  const files: Record<string, Uint8Array<ArrayBuffer>> = { 'a.bin': bytes(1, 2, 3), 'textures/cor azul.jpg': bytes(7, 7, 7, 7, 7) }

  it('puts buffers and images in one file, pointing at the right bytes', async () => {
    const { glb, missing } = await packGltf(gltf, async uri => files[uri] ?? null)
    expect(isGlb(glb)).toBe(true)
    const { json, bin } = readGlb(glb)
    const view = (i: number) => [...bin.subarray(json.bufferViews[i].byteOffset, json.bufferViews[i].byteOffset + json.bufferViews[i].byteLength)]
    expect(json.buffers).toHaveLength(1)
    expect(view(0)).toEqual([2, 3])
    expect(view(1)).toEqual([9, 9])
    expect(json.bufferViews[1].extensions.EXT_meshopt_compression).toMatchObject({ buffer: 0, byteOffset: 4 })
    expect(json.images[0]).toEqual({ mimeType: 'image/jpeg', bufferView: 2 })
    expect(view(2)).toEqual([7, 7, 7, 7, 7])
    expect(missing).toEqual(['sumiu.png'])
    expect(json.images[1].mimeType).toBe('image/png')
  })

  it('says which file is missing', async () => {
    await expect(packGltf(gltf, async () => null)).rejects.toThrow('a.bin')
  })
})

it('turns a model by wrapping its root nodes', () => {
  const glb = writeGlb({ scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }] }, bytes(1, 2, 3))
  const { json, bin } = readGlb(rotateGlb(glb, [0, 1, 0, 0]))
  expect(json.scenes[0].nodes).toEqual([1])
  expect(json.nodes[1]).toMatchObject({ rotation: [0, 1, 0, 0], children: [0] })
  expect([...bin.subarray(0, 3)]).toEqual([1, 2, 3])
})

it('offers only the best format of a kit', async () => {
  const file = (name: string) => new File([bytes(1)], name)
  const bundle = await ModelBundle.from(['b.obj', 'b.mtl', 'b.glb', 'a.glb', 'a.fbx', 'cor.png'].map(file))
  expect(bundle.models).toEqual(['a.glb', 'b.glb'])
})

it('guesses the unit from the size', () => {
  expect(guessUnit(0.9)).toBe(1000)
  expect(guessUnit(90)).toBe(10)
  expect(guessUnit(900)).toBe(1)
  expect(guessUnit(0.02)).toBe(1000)
})
