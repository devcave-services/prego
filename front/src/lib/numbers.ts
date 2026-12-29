/** To a tenth of a millimetre: as fine as anything is measured. */
export function round(value: number): number {
  return Math.round(value * 10) / 10
}

/** `max` wins when the limits cross. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}
