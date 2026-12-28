<script setup lang="ts">
import type { Furniture, FurnitureCategory, Material } from '@/types'
import { Plus, Search } from '@lucide/vue'
import { computed, ref } from 'vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatDims, furnitureCategoryLabels, mountingLabels } from '@/lib/format'
import { furnitureThumbnail } from '@/three/thumbnail'

/** The user's furniture, by category, ready to be dropped in the selected room. */
const props = defineProps<{
  furniture: Furniture[]
  materials: Map<number, Material>
  /** Where "insert" puts the furniture, for the button's label. */
  targetRoom: string | null
}>()

const emit = defineEmits<{ insert: [furniture: Furniture] }>()

const query = ref('')

function categoryOf(item: Furniture): string {
  return furnitureCategoryLabels[item.category as FurnitureCategory] ?? item.category
}

const groups = computed(() => {
  const q = query.value.trim().toLowerCase()
  const matching = props.furniture.filter(f => !q || f.name.toLowerCase().includes(q) || categoryOf(f).toLowerCase().includes(q))
  const byCategory = new Map<string, Furniture[]>()
  for (const item of matching) {
    const label = categoryOf(item)
    byCategory.set(label, [...(byCategory.get(label) ?? []), item])
  }

  return [...byCategory.entries()].sort(([a], [b]) => a.localeCompare(b))
})

const thumbnails = computed(() => new Map(props.furniture.map(f => [f.id, furnitureThumbnail(f, props.materials)])))
</script>

<template>
  <div class="grid gap-3 p-2">
    <div v-if="furniture.length > 5" class="relative">
      <Search class="text-muted-foreground pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2" />
      <Input v-model="query" placeholder="Buscar móvel" class="h-8 pl-7 text-sm" />
    </div>
    <p class="text-muted-foreground px-1 text-[11px]">
      Entra {{ targetRoom ? `em ${targetRoom}` : 'no primeiro cômodo' }}; móveis de parede já vão para a altura de uso.
    </p>
    <section v-for="[category, items] in groups" :key="category" class="grid gap-1">
      <h4 class="text-muted-foreground px-1 text-[11px] font-semibold">
        {{ category }}
      </h4>
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        class="hover:bg-muted group flex items-center gap-2 rounded-lg border p-1.5 text-left"
        :data-testid="`catalog-${item.id}`"
        :title="`Inserir ${item.name}`"
        @click="emit('insert', item)"
      >
        <img :src="thumbnails.get(item.id)" :alt="item.name" class="bg-muted size-11 shrink-0 rounded-md object-contain">
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm">{{ item.name }}</span>
          <span class="text-muted-foreground block truncate text-xs tabular-nums">{{ formatDims(item.width_mm, item.height_mm, item.depth_mm) }}</span>
          <span class="text-muted-foreground block truncate text-[11px]">{{ mountingLabels[item.mounting ?? 'floor'] }}</span>
        </span>
        <Button size="icon-xs" variant="outline" as="span" class="opacity-60 group-hover:opacity-100" aria-hidden="true">
          <Plus />
        </Button>
      </button>
    </section>
    <p v-if="!furniture.length" class="text-muted-foreground p-3 text-center text-xs">
      Cadastre móveis em <RouterLink to="/moveis" class="underline">Móveis</RouterLink> para inseri-los na planta.
    </p>
    <p v-else-if="!groups.length" class="text-muted-foreground p-3 text-center text-xs">
      Nenhum móvel com "{{ query }}".
    </p>
  </div>
</template>
