import type { ComputedRef } from 'vue'
import type { Shape } from '@/lib/shapes'
import type { PartTemplateEntry } from '@/types'
import { computed, shallowReactive, watch } from 'vue'
import { api } from '@/api'
import { PiecePlacer, sketchPiece } from '@/domain/pieces'

/** Drawings made so far; null for the pieces that can't be drawn. Shared by every list of pieces. */
const drawings = shallowReactive(new Map<string, Shape | null>())
const placer = new PiecePlacer(orders => api.builds.create(orders))

/** The icon of each piece, by id. The API builds what is in them, so they come a moment after the list. */
export function usePieceShapes(pieces: () => PartTemplateEntry[]): ComputedRef<Map<number, Shape | null | undefined>> {
  const keyOf = (piece: PartTemplateEntry) => `${piece.id}@${piece.updated_at}`

  watch(pieces, (list) => {
    for (const piece of list) {
      const key = keyOf(piece)
      if (drawings.has(key))
        continue

      drawings.set(key, null)
      sketchPiece(piece, placer)
        .then(shape => drawings.set(key, shape))
        // Without the API there are no icons, only names; the next list tries again...
        .catch(() => drawings.delete(key))
    }
  }, { immediate: true })

  return computed(() => new Map(pieces().map(piece => [piece.id, drawings.get(keyOf(piece))])))
}
