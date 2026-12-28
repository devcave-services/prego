<script setup lang="ts">
import type { Analysis } from '@/engine'
import type { HardwareUpdate } from '@/engine/hardware'
import type { Estimate } from '@/lib/estimate'
import type { FurnitureInput, Material } from '@/types'
import { computed } from 'vue'
import ProductionDialog from '@/components/production/ProductionDialog.vue'
import { BillOfMaterials } from '@/domain/production'
import { boundingBox } from '@/lib/parts'

/** BOM and cut plan of the furniture being designed, as it is in the current draft. */
const props = defineProps<{
  furniture: FurnitureInput
  estimate: Estimate
  analysis: Analysis
  materials: Material[]
  currency: string
}>()

const emit = defineEmits<{
  selectPart: [uid: string]
  applyHardware: [updates: HardwareUpdate[]]
}>()

const open = defineModel<boolean>('open', { required: true })

const bom = computed(() => BillOfMaterials.build({
  furniture: props.furniture,
  materials: props.materials,
  estimate: props.estimate,
  fasteners: props.analysis.fasteners,
}))
</script>

<template>
  <ProductionDialog
    v-model:open="open"
    :bom="bom"
    :name="furniture.name"
    :size="boundingBox(furniture.parts)"
    :currency="currency"
    @select-part="uid => emit('selectPart', uid)"
    @apply-hardware="updates => emit('applyHardware', updates)"
  />
</template>
