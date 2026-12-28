import type { Shape } from '@/lib/shapes'
import type { BuiltModule } from '@/types'
import { toRaw } from 'vue'
import { moduleShape } from '@/lib/shapes'
import { useMaterialsStore } from '@/stores'

const shapes = new WeakMap<BuiltModule, Shape | null>()

/** Draws modules from their parts, once for each version of them. */
export function useModuleShape(): (module: BuiltModule) => Shape | null {
  const materials = useMaterialsStore()

  return (module) => {
    const key = toRaw(module)
    let shape = shapes.get(key)
    if (shape === undefined) {
      shape = moduleShape(module, materials.byId)
      shapes.set(key, shape)
    }

    return shape
  }
}
