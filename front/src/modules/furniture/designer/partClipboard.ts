import type { FurnitureDocument, PartsClip } from '@/domain/furniture'
import type { FurniturePart } from '@/types'
import { computed, shallowRef } from 'vue'

/** How far each paste lands from the previous one, so copies never hide behind each other. */
const STEP_MM = 50

/** Copied parts. They outlive the designer, so parts can be pasted in another furniture. */
class PartClipboard {
  private readonly clip = shallowRef<PartsClip | null>(null)
  private pastes = 0
  readonly count = computed(() => this.clip.value?.parts.length ?? 0)

  copy(doc: FurnitureDocument, uids: Iterable<string>): number {
    const clip = doc.copyParts(uids)
    if (!clip.parts.length)
      return 0

    this.clip.value = clip
    this.pastes = 0

    return clip.parts.length
  }

  paste(doc: FurnitureDocument): FurniturePart[] {
    if (!this.clip.value)
      return []

    this.pastes += 1

    return doc.pasteParts(this.clip.value, this.pastes * STEP_MM)
  }
}

export const partClipboard = new PartClipboard()
