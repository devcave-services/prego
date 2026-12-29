<script setup lang="ts">
import type { FurniturePart, Material } from '@/types'
import { computed } from 'vue'
import PropertyField from '@/components/editor/PropertyField.vue'
import MaterialPicker from '@/modules/furniture/components/MaterialPicker.vue'

/** What these parts are made of, one picker per material: choosing another swaps it in all of them. */
const props = defineProps<{
  parts: FurniturePart[]
  materials: Material[]
  currency: string
}>()

const emit = defineEmits<{ swap: [from: number, to: number] }>()

const used = computed(() => {
  const counts = new Map<number, number>()
  props.parts.forEach(p => counts.set(p.material_id, (counts.get(p.material_id) ?? 0) + 1))

  return [...counts].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count)
})
</script>

<template>
  <PropertyField v-for="{ id, count } in used" :key="id" :label="count === 1 ? '1 peça' : `${count} peças`" data-testid="used-material">
    <MaterialPicker
      :model-value="id"
      :materials="materials"
      :currency="currency"
      title="Trocar o material"
      description="A espessura ou a seção muda junto, e as peças vizinhas acompanham para nada ficar solto nem por cima."
      @update:model-value="value => value !== null && emit('swap', id, value)"
    />
  </PropertyField>
  <p class="text-muted-foreground text-[11px] leading-snug">
    Ao trocar, as peças ficam com a espessura ou a seção do material novo e as vizinhas acompanham. As folgas e as medidas
    de fora continuam as mesmas; só portas e frentes mais grossas avançam.
  </p>
</template>
