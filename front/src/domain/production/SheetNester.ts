/** A piece to cut from a sheet or bar, in millimetres. */
export interface CutPiece {
  /** Unique per piece; a part split into several pieces gets one per piece. */
  id: string
  partUid: string
  name: string
  /** Longest side (along the sheet's length when not rotated, or along the bar). */
  length: number
  /** Second side (0 for bar cuts). */
  width: number
  thickness: number
  /** Set when an oversize part is made of several pieces joined together. */
  split?: { index: number, of: number }
  /** The part is bigger than the stock and the oversize policy only warns about it. */
  oversize?: boolean
}

export interface PlacedPiece {
  piece: CutPiece
  /** Position of the piece's corner on the sheet, from the sheet's own corner (trim included). */
  x: number
  y: number
  /** Size as laid on the sheet: along the sheet's length (X) and width (Y). */
  length: number
  width: number
  rotated: boolean
}

export interface SheetLayout {
  index: number
  length: number
  width: number
  /** Trimmed border on every edge (0 when a piece needs the whole sheet). */
  trim: number
  pieces: PlacedPiece[]
  usedArea: number
  /** Area of the pieces over the whole sheet, 0–1. */
  utilization: number
  /** Biggest free rectangle left, longest side first; null when nothing useful is left. */
  largestOffcut: { length: number, width: number } | null
}

export interface NestOptions {
  /** Saw blade width, lost between neighbouring pieces. */
  kerf: number
  /** Factory edge trimmed off each side of the sheet before cutting. */
  trim: number
  /** Pieces may turn 90°. Off for materials whose grain must run along the piece. */
  allowRotation: boolean
}

export interface NestResult {
  sheets: SheetLayout[]
  /** Pieces larger than a whole sheet. */
  unplaced: CutPiece[]
}

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

interface Placement extends Rect {
  rotated: boolean
  score: [number, number]
}

/** How a free rectangle is scored for a piece (lower is better). */
type Rule = (free: Rect, w: number, h: number) => [number, number]

const RULES: Record<'shortSide' | 'longSide' | 'area' | 'bottomLeft', Rule> = {
  shortSide: (f, w, h) => [Math.min(f.w - w, f.h - h), Math.max(f.w - w, f.h - h)],
  longSide: (f, w, h) => [Math.max(f.w - w, f.h - h), Math.min(f.w - w, f.h - h)],
  area: (f, w, h) => [f.w * f.h - w * h, Math.min(f.w - w, f.h - h)],
  bottomLeft: (f, _w, h) => [f.y + h, f.x],
}

type Order = (a: CutPiece, b: CutPiece) => number

const ORDERS: Record<'area' | 'longest' | 'shortest' | 'perimeter', Order> = {
  area: (a, b) => b.length * b.width - a.length * a.width || b.length - a.length,
  longest: (a, b) => b.length - a.length || b.width - a.width,
  shortest: (a, b) => b.width - a.width || b.length - a.length,
  perimeter: (a, b) => b.length + b.width - a.length - a.width,
}

/** Above this many pieces, only the classic rule and order run (the plan is recomputed on every edit). */
const QUICK_ABOVE = 80

const EPSILON = 1e-6
const MIN_OFFCUT_MM = 50

/**
 * One sheet being filled with the MaxRects algorithm: it keeps every maximal
 * free rectangle and puts each piece in the one the rule scores best.
 */
class MaxRectsBin {
  readonly pieces: PlacedPiece[] = []
  private free: Rect[]

  constructor(width: number, height: number) {
    this.free = [{ x: 0, y: 0, w: width, h: height }]
  }

  find(w: number, h: number, allowRotation: boolean, rule: Rule): Placement | null {
    let best: Placement | null = null

    for (const f of this.free) {
      for (const [pw, ph, rotated] of allowRotation && w !== h ? [[w, h, false], [h, w, true]] as const : [[w, h, false]] as const) {
        if (pw > f.w + EPSILON || ph > f.h + EPSILON)
          continue

        const score = rule(f, pw, ph)

        if (!best || better(score, best.score) || (same(score, best.score) && (f.y < best.y || (f.y === best.y && f.x < best.x))))
          best = { x: f.x, y: f.y, w: pw, h: ph, rotated, score }
      }
    }

    return best
  }

  place(used: Rect) {
    const next: Rect[] = []

    for (const f of this.free) {
      if (!intersects(f, used)) {
        next.push(f)
        continue
      }

      if (used.x > f.x + EPSILON)
        next.push({ x: f.x, y: f.y, w: used.x - f.x, h: f.h })
      if (used.x + used.w < f.x + f.w - EPSILON)
        next.push({ x: used.x + used.w, y: f.y, w: f.x + f.w - used.x - used.w, h: f.h })
      if (used.y > f.y + EPSILON)
        next.push({ x: f.x, y: f.y, w: f.w, h: used.y - f.y })
      if (used.y + used.h < f.y + f.h - EPSILON)
        next.push({ x: f.x, y: used.y + used.h, w: f.w, h: f.y + f.h - used.y - used.h })
    }

    this.free = next.filter((r, i) => !next.some((o, j) => j !== i && contains(o, r) && (!contains(r, o) || j < i)))
  }

  largestFree(): Rect | null {
    return this.free.reduce<Rect | null>((best, r) => (!best || r.w * r.h > best.w * best.h ? r : best), null)
  }
}

interface Run {
  bins: Array<{ bin: MaxRectsBin, trim: number }>
  unplaced: CutPiece[]
}

/**
 * Lays the pieces of one material on as few stock sheets as it can. Each
 * attempt sorts the pieces (biggest first, by area, side or perimeter) and fills
 * the sheets in order, a new one only when no open sheet has room, with one of
 * the MaxRects placement rules; the attempt with the fewest sheets wins, and
 * among those the one that leaves the last sheet emptiest (the biggest
 * offcut). The saw kerf is kept between pieces and the trim along the edges.
 */
export class SheetNester {
  readonly stock: { length: number, width: number }
  readonly options: NestOptions

  constructor(stock: { length: number, width: number }, options: NestOptions) {
    this.stock = stock
    this.options = options
  }

  nest(pieces: CutPiece[]): NestResult {
    const quick = pieces.length > QUICK_ABOVE
    const orders = quick ? [ORDERS.area] : Object.values(ORDERS)
    const rules = quick ? [RULES.shortSide, RULES.bottomLeft] : Object.values(RULES)
    let best: Run | null = null

    for (const order of orders) {
      const sorted = [...pieces].sort(order)
      for (const rule of rules) {
        const run = this.run(sorted, rule)
        if (!best || beats(run, best))
          best = run
      }
    }

    return this.result(best ?? { bins: [], unplaced: [] })
  }

  private run(ordered: CutPiece[], rule: Rule): Run {
    const { kerf, trim, allowRotation } = this.options
    const usable = { length: this.stock.length - 2 * trim, width: this.stock.width - 2 * trim }
    const bins: Run['bins'] = []
    const unplaced: CutPiece[] = []

    for (const piece of ordered) {
      // The kerf is added to every piece and to the sheet, so a piece touching the far edge loses none.
      const w = piece.length + kerf
      const h = piece.width + kerf
      let target: { bin: MaxRectsBin, trim: number, at: Placement } | null = null

      for (const entry of bins) {
        const at = entry.bin.find(w, h, allowRotation, rule)
        if (at) {
          target = { ...entry, at }
          break
        }
      }

      if (!target) {
        const fitsTrimmed = fits(piece, usable, allowRotation)
        // A piece that only fits the untrimmed sheet gets one to itself, with whatever trim is left.
        const sheetTrim = fitsTrimmed ? trim : 0
        if (!fitsTrimmed && !fits(piece, this.stock, allowRotation)) {
          unplaced.push(piece)
          continue
        }

        const bin = new MaxRectsBin(this.stock.length - 2 * sheetTrim + kerf, this.stock.width - 2 * sheetTrim + kerf)
        const entry = { bin, trim: sheetTrim }
        bins.push(entry)
        target = { ...entry, at: bin.find(w, h, allowRotation, rule)! }
      }

      const { bin, trim: sheetTrim, at } = target
      bin.place(at)
      bin.pieces.push({
        piece,
        x: sheetTrim + at.x,
        y: sheetTrim + at.y,
        length: at.w - kerf,
        width: at.h - kerf,
        rotated: at.rotated,
      })
    }

    return { bins, unplaced }
  }

  private result({ bins, unplaced }: Run): NestResult {
    const { kerf } = this.options
    const sheetArea = this.stock.length * this.stock.width

    return {
      sheets: bins.map(({ bin, trim: sheetTrim }, index) => {
        const usedArea = bin.pieces.reduce((sum, p) => sum + p.length * p.width, 0)
        const free = bin.largestFree()
        const offcut = free && [free.w - kerf, free.h - kerf].sort((a, b) => b - a)

        return {
          index,
          length: this.stock.length,
          width: this.stock.width,
          trim: sheetTrim,
          pieces: bin.pieces,
          usedArea,
          utilization: usedArea / sheetArea,
          largestOffcut: offcut && offcut[1]! >= MIN_OFFCUT_MM ? { length: round(offcut[0]!), width: round(offcut[1]!) } : null,
        }
      }),
      unplaced,
    }
  }
}

/** Fewer pieces left out, then fewer sheets, then the emptiest last sheet, then fewer turned pieces. */
function beats(a: Run, b: Run): boolean {
  if (a.unplaced.length !== b.unplaced.length)
    return a.unplaced.length < b.unplaced.length
  if (a.bins.length !== b.bins.length)
    return a.bins.length < b.bins.length

  const lastArea = (run: Run) => run.bins.at(-1)?.bin.pieces.reduce((sum, p) => sum + p.length * p.width, 0) ?? 0
  if (Math.abs(lastArea(a) - lastArea(b)) > EPSILON)
    return lastArea(a) < lastArea(b)

  const turned = (run: Run) => run.bins.reduce((sum, { bin }) => sum + bin.pieces.filter(p => p.rotated).length, 0)
  return turned(a) < turned(b)
}

function fits(piece: CutPiece, area: { length: number, width: number }, allowRotation: boolean): boolean {
  return (piece.length <= area.length + EPSILON && piece.width <= area.width + EPSILON)
    || (allowRotation && piece.length <= area.width + EPSILON && piece.width <= area.length + EPSILON)
}

function better(a: [number, number], b: [number, number]): boolean {
  return a[0] < b[0] - EPSILON || (Math.abs(a[0] - b[0]) <= EPSILON && a[1] < b[1] - EPSILON)
}

function same(a: [number, number], b: [number, number]): boolean {
  return Math.abs(a[0] - b[0]) <= EPSILON && Math.abs(a[1] - b[1]) <= EPSILON
}

function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w - EPSILON && b.x < a.x + a.w - EPSILON && a.y < b.y + b.h - EPSILON && b.y < a.y + a.h - EPSILON
}

function contains(outer: Rect, inner: Rect): boolean {
  return inner.x >= outer.x - EPSILON && inner.y >= outer.y - EPSILON
    && inner.x + inner.w <= outer.x + outer.w + EPSILON && inner.y + inner.h <= outer.y + outer.h + EPSILON
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}
