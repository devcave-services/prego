<script setup lang="ts">
import type { FreeWall } from '@/types'
import { BrickWall, Trash2 } from '@lucide/vue'
import { computed } from 'vue'
import NumberField from '@/components/NumberField.vue'
import { Button } from '@/components/ui/button'
import { LooseWall } from '@/domain/house'
import { useHouseSession } from '@/modules/house/editor/HouseSession'

/** The selected loose wall (one that closes no room): its length and height. */
const props = defineProps<{ wall: FreeWall }>()

const house = useHouseSession()
const update = (patch: Partial<Omit<FreeWall, 'uid'>>) => house.doc.value.updateWall(props.wall.uid, patch)

const MIN_LENGTH_MM = 100
const length = computed(() => Math.round(new LooseWall(props.wall).length))

/** The wall grows or shrinks at its second end, keeping its direction. */
function setLength(length: number) {
  const { x1_mm, z1_mm, x2_mm, z2_mm } = props.wall
  const scale = length / new LooseWall(props.wall).length
  update({ x2_mm: Math.round(x1_mm + (x2_mm - x1_mm) * scale), z2_mm: Math.round(z1_mm + (z2_mm - z1_mm) * scale) })
}
</script>

<template>
  <div>
    <div class="flex items-start gap-2 border-b px-3 py-3">
      <BrickWall class="text-muted-foreground mt-1 size-4 shrink-0" />
      <div class="min-w-0 flex-1">
        <h3 class="font-medium" data-testid="wall-title">
          Parede solta
        </h3>
        <p class="text-muted-foreground text-xs">
          Não fecha nenhum cômodo
        </p>
      </div>
      <Button size="icon-sm" variant="ghost" class="text-destructive hover:text-destructive" aria-label="Remover parede" title="Remover (Del)" data-testid="wall-remove" @click="house.removeSelected()">
        <Trash2 />
      </Button>
    </div>
    <div class="grid grid-cols-2 gap-2 px-3 py-3">
      <NumberField :model-value="length" label="Comprimento" suffix="mm" :step="50" :min="MIN_LENGTH_MM" data-testid="wall-length" @update:model-value="setLength" />
      <NumberField :model-value="wall.height_mm" label="Altura" suffix="mm" :step="50" :min="100" :max="6000" data-testid="wall-height" @update:model-value="value => update({ height_mm: value })" />
      <p class="text-muted-foreground col-span-2 text-[11px] leading-snug">
        Para virar um cômodo, desenhe paredes inteiras até fechar um retângulo. Portas e janelas só entram nas paredes de um cômodo.
      </p>
    </div>
  </div>
</template>
