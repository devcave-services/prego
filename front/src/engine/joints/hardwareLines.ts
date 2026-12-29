import type { FastenerLine } from '../types'
import { formatNumber } from '@/lib/format'
// Every item of hardware the analysis asks for: its name in the lists, and the kind and size it's bought by.

export function screwLine(diameter: number, length: number, quantity: number): FastenerLine {
  return { kind: 'screw', spec: `Parafuso ${formatNumber(diameter, 1)} × ${formatNumber(length)}`, size: { diameter, length }, quantity }
}

export function selfDrillingLine(diameter: number, length: number, quantity: number): FastenerLine {
  return { ...screwLine(diameter, length, quantity), spec: `Parafuso autobrocante ${formatNumber(diameter, 1)} × ${formatNumber(length)}` }
}

export function boltLine(diameter: number, length: number, quantity: number): FastenerLine {
  return { kind: 'bolt', spec: `Parafuso sextavado M${formatNumber(diameter)} × ${formatNumber(length)}`, size: { diameter, length }, quantity }
}

export function nutLine(diameter: number, quantity: number): FastenerLine {
  return { kind: 'nut', spec: `Porca + 2 arruelas M${formatNumber(diameter)}`, size: { diameter }, quantity }
}

export function rivetLine(diameter: number, length: number, quantity: number): FastenerLine {
  return { kind: 'rivet', spec: `Rebite de repuxo ${formatNumber(diameter, 1)} × ${formatNumber(length)}`, size: { diameter, length }, quantity }
}

export function nailLine(length: number, quantity: number): FastenerLine {
  return { kind: 'nail', spec: `Prego/grampo ${formatNumber(length)} mm`, size: { length }, quantity }
}

export function dowelLine(diameter: number, length: number, quantity: number): FastenerLine {
  return { kind: 'dowel', spec: `Cavilha ${formatNumber(diameter)} × ${formatNumber(length)}`, size: { diameter, length }, quantity }
}

export function minifixLine(quantity: number): FastenerLine {
  return { kind: 'minifix', spec: 'Minifix 15 mm (tambor + pino)', size: { diameter: 15 }, quantity }
}

export function weldLine(quantity: number): FastenerLine {
  return { kind: 'weld', spec: 'Cordão de solda (MIG/eletrodo)', size: {}, quantity }
}

export function pinLine(quantity: number): FastenerLine {
  return { kind: 'pin', spec: 'Pino suporte 5 mm', size: { diameter: 5 }, quantity }
}

export function hingeLine(quantity: number): FastenerLine {
  return { kind: 'hinge', spec: 'Dobradiça caneco 35 mm', size: { diameter: 35 }, quantity }
}

/** One slide for each side of the drawer. */
export function slideLine(length: number | undefined): FastenerLine {
  return { kind: 'slide', spec: length ? `Corrediça telescópica ${formatNumber(length)} mm` : 'Corrediça sob medida', size: { length }, quantity: 2 }
}

export function gasStrutLine(force: number, quantity: number): FastenerLine {
  return { kind: 'stay', spec: `Pistão a gás ${formatNumber(force)} N`, size: {}, quantity }
}

export function foldingStayLine(quantity: number): FastenerLine {
  return { kind: 'stay', spec: 'Compasso limitador', size: {}, quantity }
}

/** `side` is the length of each arm of the bracket. */
export function bracketLine(side: number, quantity: number, steel = false): FastenerLine {
  return { kind: 'bracket', spec: `Cantoneira ${steel ? 'de aço ' : ''}${formatNumber(side)} × ${formatNumber(side)} mm`, size: { length: side }, quantity }
}

/** What fixes the brackets: bolts and nuts on metal, short screws on wood. `metalParts` is how many of the two are metal. */
export function bracketFixings(metalParts: number, brackets: number): FastenerLine[] {
  if (metalParts === 2)
    return [boltLine(6, 20, brackets * 2), nutLine(6, brackets * 2)]

  return metalParts ? [boltLine(6, 20, brackets), nutLine(6, brackets), screwLine(4, 20, brackets)] : [screwLine(3.5, 16, brackets * 2)]
}

/** The dowel a panel this thick takes. */
export function dowelDiameter(thinnest: number): number {
  return thinnest >= 15 ? 8 : 6
}

/** 70% of the screw, to the half millimetre drills are sold in. */
export function pilotHole(screwDiameter: number): string {
  return `Ø ${formatNumber(Math.round(screwDiameter * 0.7 * 2) / 2, 1)} mm`
}

/** Total quantity of each different item. */
export function sumLines(lines: FastenerLine[]): FastenerLine[] {
  const total = new Map<string, FastenerLine>()
  for (const line of lines) {
    const key = `${line.kind}|${line.spec}`
    total.set(key, { ...line, quantity: line.quantity + (total.get(key)?.quantity ?? 0) })
  }

  return [...total.values()]
}

/** The brackets that tie furniture to the wall, each with its plug and screw. */
export function wallBracketLine(spec: string, side: number, quantity: number): FastenerLine {
  return { kind: 'bracket', spec, size: { length: side }, quantity }
}

export function wallAnchorLine(length: number, quantity: number): FastenerLine {
  return { kind: 'wall_anchor', spec: `Bucha S8 + parafuso ${formatNumber(5, 1)} × ${formatNumber(length)}`, size: { diameter: 8 }, quantity }
}
