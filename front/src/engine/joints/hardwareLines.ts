import type { FastenerLine } from '../types'
import { fmt } from '../context'

// Every item of hardware the analysis asks for: its name in the lists, and the kind and size it's bought by.

export function screwLine(diameter: number, length: number, quantity: number): FastenerLine {
  return { kind: 'screw', spec: `Parafuso ${fmt(diameter, 1)} × ${fmt(length)}`, size: { diameter, length }, quantity }
}

export function selfDrillingLine(diameter: number, length: number, quantity: number): FastenerLine {
  return { ...screwLine(diameter, length, quantity), spec: `Parafuso autobrocante ${fmt(diameter, 1)} × ${fmt(length)}` }
}

export function boltLine(diameter: number, length: number, quantity: number): FastenerLine {
  return { kind: 'bolt', spec: `Parafuso sextavado M${fmt(diameter)} × ${fmt(length)}`, size: { diameter, length }, quantity }
}

export function nutLine(diameter: number, quantity: number): FastenerLine {
  return { kind: 'nut', spec: `Porca + 2 arruelas M${fmt(diameter)}`, size: { diameter }, quantity }
}

export function rivetLine(diameter: number, length: number, quantity: number): FastenerLine {
  return { kind: 'rivet', spec: `Rebite de repuxo ${fmt(diameter, 1)} × ${fmt(length)}`, size: { diameter, length }, quantity }
}

export function nailLine(length: number, quantity: number): FastenerLine {
  return { kind: 'nail', spec: `Prego/grampo ${fmt(length)} mm`, size: { length }, quantity }
}

export function dowelLine(diameter: number, length: number, quantity: number): FastenerLine {
  return { kind: 'dowel', spec: `Cavilha ${fmt(diameter)} × ${fmt(length)}`, size: { diameter, length }, quantity }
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
  return { kind: 'slide', spec: length ? `Corrediça telescópica ${fmt(length)} mm` : 'Corrediça sob medida', size: { length }, quantity: 2 }
}

export function gasStrutLine(force: number, quantity: number): FastenerLine {
  return { kind: 'stay', spec: `Pistão a gás ${fmt(force)} N`, size: {}, quantity }
}

export function foldingStayLine(quantity: number): FastenerLine {
  return { kind: 'stay', spec: 'Compasso limitador', size: {}, quantity }
}

/** `side` is the length of each arm of the bracket. */
export function bracketLine(side: number, quantity: number, steel = false): FastenerLine {
  return { kind: 'bracket', spec: `Cantoneira ${steel ? 'de aço ' : ''}${fmt(side)} × ${fmt(side)} mm`, size: { length: side }, quantity }
}

/** The brackets that tie furniture to the wall, each with its plug and screw. */
export function wallBracketLine(spec: string, side: number, quantity: number): FastenerLine {
  return { kind: 'bracket', spec, size: { length: side }, quantity }
}

export function wallAnchorLine(length: number, quantity: number): FastenerLine {
  return { kind: 'wall_anchor', spec: `Bucha S8 + parafuso ${fmt(5, 1)} × ${fmt(length)}`, size: { diameter: 8 }, quantity }
}
