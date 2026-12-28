<script setup lang="ts">
import { House, Plus } from '@lucide/vue'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api'
import EmptyState from '@/components/EmptyState.vue'
import LoadGate from '@/components/LoadGate.vue'
import PageHeader from '@/components/PageHeader.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import HousePreview from '@/modules/house/components/HousePreview.vue'
import { useLoader } from '@/composables/useLoader'
import { formatDate, formatNumber } from '@/lib/format'
import { useHousesStore } from '@/stores'

const router = useRouter()
const houses = useHousesStore()
const loader = useLoader(houses.load)

async function createHouse() {
  try {
    const created = await houses.create({ name: `Planta ${houses.items.length + 1}`, description: null, rooms: [], walls: [], lights: [], placements: [], objects: [] })
    router.push(`/montagem/${created.id}`)
  }
  catch (error) {
    toast.error('Não foi possível criar a planta.', { description: ApiError.from(error).describe() })
  }
}

function area(rooms: { width_mm: number, depth_mm: number }[]): number {
  return rooms.reduce((sum, r) => sum + (r.width_mm * r.depth_mm) / 1_000_000, 0)
}
</script>

<template>
  <div class="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
    <PageHeader title="Montagem da casa" :icon="House" tone="tertiary" description="Escolha uma planta para posicionar os móveis.">
      <template #actions>
        <Button @click="createHouse">
          <Plus /> Nova planta
        </Button>
      </template>
    </PageHeader>

    <LoadGate :loader="loader">
    <div v-if="houses.items.length" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <RouterLink v-for="house in houses.items" :key="house.id" :to="`/montagem/${house.id}`" class="group focus-visible:ring-ring/50 rounded-xl outline-none focus-visible:ring-3">
        <Card class="h-full gap-0 p-0 transition-transform group-hover:-translate-y-0.5">
          <div class="bg-muted m-2 mb-0 grid aspect-3/2 place-items-center overflow-hidden rounded-lg p-5">
            <HousePreview v-if="house.rooms.length" :rooms="house.rooms" class="size-full transition-transform group-hover:scale-105" />
            <House v-else class="text-muted-foreground size-8" />
          </div>
          <CardContent class="space-y-1 p-4">
            <h2 class="truncate text-base leading-tight font-semibold">
              {{ house.name }}
            </h2>
            <p class="text-muted-foreground text-xs">
              {{ house.rooms.length }} cômodos · {{ formatNumber(area(house.rooms), 1) }} m² · {{ house.placements.length }} móveis
            </p>
            <p class="text-muted-foreground text-xs">
              Atualizada em {{ formatDate(house.updated_at) }}
            </p>
          </CardContent>
        </Card>
      </RouterLink>
    </div>
    <EmptyState v-else>
      Nenhuma planta ainda. Desenhe os cômodos e veja os móveis no lugar.
      <template #actions>
        <Button @click="createHouse">
          <Plus /> Nova planta
        </Button>
      </template>
    </EmptyState>
    </LoadGate>
  </div>
</template>
