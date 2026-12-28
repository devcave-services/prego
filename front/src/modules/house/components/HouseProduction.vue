<script setup lang="ts">
import type { FloorPlan } from '@/domain/house'
import type { BatchItem } from '@/domain/production'
import type { Furniture, Material, Settings } from '@/types'
import { computed, ref } from 'vue'
import ProductionDialog from '@/components/production/ProductionDialog.vue'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ProductionBatch } from '@/domain/production'

/**
 * BOM and cut plan of the furniture placed in a house: everything together, or
 * only what is ticked in the list. Mounted while open, starting from `initial`.
 */
const props = defineProps<{
  name: string
  plan: FloorPlan
  furniture: Map<number, Furniture>
  materials: Material[]
  settings: Settings
  /** Placements ticked at first; null for all. */
  initial: string[] | null
}>()

const open = defineModel<boolean>('open', { required: true })

interface Row extends BatchItem { room: string }

const rows = computed<Row[]>(() => props.plan.placed.flatMap((item) => {
  const furniture = props.furniture.get(item.placement.furniture_id)
  return furniture ? [{ uid: item.uid, furniture, room: props.plan.roomOf(item)?.name ?? 'Fora dos cômodos' }] : []
}))
const groups = computed(() => [...new Set(rows.value.map(row => row.room))].map(room => ({ room, items: rows.value.filter(row => row.room === room) })))

const chosen = ref(new Set(props.initial ?? rows.value.map(row => row.uid)))
const batch = computed(() => new ProductionBatch(rows.value.filter(row => chosen.value.has(row.uid)), props.materials, props.settings))

function choose(items: Row[], on: boolean) {
  const next = new Set(chosen.value)
  items.forEach(({ uid }) => on ? next.add(uid) : next.delete(uid))
  chosen.value = next
}

const allOf = (items: Row[]) => items.every(({ uid }) => chosen.value.has(uid))
const someOf = (items: Row[]) => items.some(({ uid }) => chosen.value.has(uid))
</script>

<template>
  <ProductionDialog v-model:open="open" :bom="batch.bom" :name="name" :furniture="batch.furniture" :currency="settings.currency">
    <template #aside>
      <aside class="flex w-60 shrink-0 flex-col border-r" data-testid="production-furniture">
        <div class="flex items-center justify-between gap-2 border-b px-3 py-2">
          <p class="text-xs font-medium tabular-nums">
            {{ chosen.size }} de {{ rows.length }} móveis
          </p>
          <div class="flex">
            <Button size="xs" variant="ghost" :disabled="allOf(rows)" data-testid="production-all" @click="choose(rows, true)">
              Todos
            </Button>
            <Button size="xs" variant="ghost" :disabled="!someOf(rows)" data-testid="production-none" @click="choose(rows, false)">
              Nenhum
            </Button>
          </div>
        </div>
        <ScrollArea class="min-h-0 flex-1">
          <div class="grid gap-3 p-3">
            <div v-for="group in groups" :key="group.room" class="grid gap-1">
              <label class="flex cursor-pointer items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  class="accent-primary size-3.5"
                  :checked="allOf(group.items)"
                  :indeterminate="someOf(group.items) && !allOf(group.items)"
                  @change="choose(group.items, !allOf(group.items))"
                >
                <span class="truncate">{{ group.room }}</span>
              </label>
              <label v-for="row in group.items" :key="row.uid" class="hover:bg-muted flex cursor-pointer items-center gap-2 rounded-md py-1 pl-4 text-xs">
                <input
                  type="checkbox"
                  class="accent-primary size-3.5"
                  :checked="chosen.has(row.uid)"
                  :data-testid="`production-item-${row.uid}`"
                  @change="choose([row], !chosen.has(row.uid))"
                >
                <span class="truncate">{{ row.furniture.name }}</span>
              </label>
            </div>
          </div>
        </ScrollArea>
      </aside>
    </template>
  </ProductionDialog>
</template>
