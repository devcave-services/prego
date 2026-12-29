<script setup lang="ts">
import type { Furniture, FurnitureCategory } from '@/types'
import { Plus } from '@lucide/vue'
import { computed, ref } from 'vue'
import SearchField from '@/components/SearchField.vue'
import { Button } from '@/components/ui/button'
import { formatDims, furnitureCategoryLabels, mountingLabels } from '@/lib/format'
import { matches } from '@/lib/text'
import { useHouseSession } from '@/modules/house/editor/HouseSession'
import { useFurnitureStore, useMaterialsStore } from '@/stores'
import { furnitureThumbnail } from '@/three/thumbnail'

/** The user's furniture, by category, ready to be dropped in the selected room. */
const { placements, selection: { targetRoom } } = useHouseSession()
const catalog = useFurnitureStore()
const materials = useMaterialsStore()

const query = ref('')

function categoryOf(item: Furniture): string {
  return furnitureCategoryLabels[item.category as FurnitureCategory] ?? item.category
}

const groups = computed(() => {
  const byCategory = new Map<string, Furniture[]>()
  for (const item of catalog.items) {
    const label = categoryOf(item)
    if (matches(`${item.name} ${label}`, query.value))
      byCategory.set(label, [...(byCategory.get(label) ?? []), item])
  }

  return [...byCategory.entries()].sort(([a], [b]) => a.localeCompare(b))
})

const thumbnails = computed(() => new Map(catalog.items.map(f => [f.id, furnitureThumbnail(f, materials.byId)])))
</script>

<template>
  <div class="grid gap-3 p-2">
    <SearchField v-if="catalog.items.length > 5" v-model="query" compact placeholder="Buscar móvel" aria-label="Buscar móvel" />
    <p class="text-muted-foreground px-1 text-[11px]">
      Entra {{ targetRoom ? `em ${targetRoom.name}` : 'no primeiro cômodo' }}; móveis de parede já vão para a altura de uso.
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
        @click="placements.insert(item)"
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
    <p v-if="!catalog.items.length" class="text-muted-foreground p-3 text-center text-xs">
      Cadastre móveis em <RouterLink to="/moveis" class="underline">Móveis</RouterLink> para inseri-los na planta.
    </p>
    <p v-else-if="!groups.length" class="text-muted-foreground p-3 text-center text-xs">
      Nenhum móvel com "{{ query }}".
    </p>
  </div>
</template>
