import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { faceAxes, grainAxis, mapBox } from './uv'

describe('texture mapping', () => {
  const door: [number, number, number] = [400, 1800, 15]

  it('runs the grain along the longest side, or across it when rotated', () => {
    expect(grainAxis(door, false)).toBe(1)
    expect(grainAxis(door, true)).toBe(0)
    expect(faceAxes(2, 1, door)).toEqual([1, 0])
    // The top end of the door doesn't have its grain axis: the longer side of the face stands in...
    expect(faceAxes(1, 1, door)).toEqual([0, 2])
  })

  it('keeps the pattern at its real size', () => {
    const box = new THREE.BoxGeometry(1, 1, 1)
    mapBox(box, { size: door, width: 900, rotated: false, seed: 'a' })
    const uv = box.getAttribute('uv')
    const normal = box.getAttribute('normal')
    const front = Array.from({ length: uv.count }, (_, i) => i).filter(i => normal.getZ(i) > 0.5)
    const span = (get: (i: number) => number) => Math.max(...front.map(get)) - Math.min(...front.map(get))

    expect(span(i => uv.getX(i))).toBeCloseTo(1800 / 900)
    expect(span(i => uv.getY(i))).toBeCloseTo(400 / 900)
  })

  it('shows a different piece of the pattern on each part', () => {
    const first = new THREE.BoxGeometry(1, 1, 1)
    const second = new THREE.BoxGeometry(1, 1, 1)
    mapBox(first, { size: door, width: 900, rotated: false, seed: 'a' })
    mapBox(second, { size: door, width: 900, rotated: false, seed: 'b' })

    expect(first.getAttribute('uv').getX(0)).not.toBeCloseTo(second.getAttribute('uv').getX(0))
  })
})
