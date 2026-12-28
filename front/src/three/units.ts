/** Scene unit = 1 metre; the domain works in millimetres. */
export function mm(value: number): number {
  return value / 1000
}

export function toMm(value: number, step = 1): number {
  return Math.round((value * 1000) / step) * step
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180
}
