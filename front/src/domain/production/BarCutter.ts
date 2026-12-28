import type { CutPiece } from './SheetNester'

export interface BarCut {
  piece: CutPiece
  /** Distance from the start of the bar. */
  start: number
  length: number
}

export interface BarLayout {
  index: number
  length: number
  cuts: BarCut[]
  /** Sum of the cut lengths. */
  used: number
  /** What is left at the end of the bar after the last cut and its kerf. */
  remaining: number
  utilization: number
}

export interface BarCutResult {
  bars: BarLayout[]
  /** Cuts longer than a whole bar. */
  unplaced: CutPiece[]
}

/**
 * Cuts tubes and profiles from stock bars, longest cut first, each into the
 * first bar that still has room for it plus the saw kerf (first-fit decreasing).
 */
export class BarCutter {
  readonly barLength: number
  readonly kerf: number

  constructor(barLength: number, kerf: number) {
    this.barLength = barLength
    this.kerf = kerf
  }

  cut(pieces: CutPiece[]): BarCutResult {
    const bars: Array<{ cuts: BarCut[], free: number }> = []
    const unplaced: CutPiece[] = []

    for (const piece of [...pieces].sort((a, b) => b.length - a.length)) {
      if (piece.length > this.barLength) {
        unplaced.push(piece)
        continue
      }

      let bar = bars.find(b => b.free >= piece.length)
      if (!bar) {
        bar = { cuts: [], free: this.barLength }
        bars.push(bar)
      }

      bar.cuts.push({ piece, start: this.barLength - bar.free, length: piece.length })
      bar.free -= piece.length + this.kerf
    }

    return {
      bars: bars.map(({ cuts, free }, index) => {
        const used = cuts.reduce((sum, c) => sum + c.length, 0)
        return { index, length: this.barLength, cuts, used, remaining: Math.max(0, free), utilization: used / this.barLength }
      }),
      unplaced,
    }
  }
}
