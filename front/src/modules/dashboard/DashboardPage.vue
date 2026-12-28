<script setup lang="ts">
import { Armchair, ArrowRight, Boxes, House, Loader2, PackagePlus, Plus, Sparkles, Wallet } from '@lucide/vue'
import type { Component } from 'vue'
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api'
import type { Tone } from '@/components/IconTile.vue'
import IconTile from '@/components/IconTile.vue'
import { NailIcon } from '@/components/icons/nail'
import LoadGate from '@/components/LoadGate.vue'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { estimateFurniture } from '@/lib/estimate'
import { categoryLabel, formatCurrency, formatDate } from '@/lib/format'
import { useLoader } from '@/composables/useLoader'
import { useAuthStore } from '@/stores/auth'
import { addSampleData, useFurnitureStore, useHousesStore, useMaterialsStore, useSceneModelsStore, useSettingsStore } from '@/stores'
import { furnitureThumbnail } from '@/three/thumbnail'

const auth = useAuthStore()
const materials = useMaterialsStore()
const furniture = useFurnitureStore()
const houses = useHousesStore()
const settingsStore = useSettingsStore()
const loader = useLoader(materials.load, furniture.load, houses.load, useSceneModelsStore().load)
const empty = computed(() => !materials.items.length && !furniture.items.length && !houses.items.length)
const addingSamples = ref(false)

async function addSamples() {
  addingSamples.value = true
  try {
    await addSampleData()
    toast.success('Dados de exemplo adicionados.')
  }
  catch (error) {
    toast.error('Não foi possível adicionar os exemplos.', { description: ApiError.from(error).describe() })
  }
  finally {
    addingSamples.value = false
  }
}

const currency = computed(() => settingsStore.settings.currency)
const lowStock = computed(() => materials.items.filter(m => m.stock_quantity <= 2).length)

const firstName = computed(() => auth.user?.name.trim().split(/\s+/)[0] ?? '')

const stats = computed<Array<{ label: string, value: string, hint: string, icon: Component, tone: Tone, to: string }>>(() => [
  { label: 'Materiais', value: String(materials.items.length), hint: `${lowStock.value} com estoque baixo`, icon: Boxes, tone: 'secondary', to: '/materiais' },
  { label: 'Valor em estoque', value: formatCurrency(materials.stockValue, currency.value), hint: 'preço × quantidade', icon: Wallet, tone: 'secondary', to: '/materiais' },
  { label: 'Móveis', value: String(furniture.items.length), hint: 'projetados', icon: Armchair, tone: 'primary', to: '/moveis' },
  { label: 'Plantas', value: String(houses.items.length), hint: `${houses.items.reduce((s, h) => s + h.placements.length, 0)} móveis posicionados`, icon: House, tone: 'tertiary', to: '/montagem' },
])

const recent = computed(() =>
  furniture.recent.slice(0, 5).map(item => ({
    item,
    total: estimateFurniture(item, materials.items, settingsStore.settings).total,
    thumbnail: furnitureThumbnail(item, materials.byId),
  })),
)
</script>

<template>
  <div class="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
    <section class="bg-primary relative overflow-hidden rounded-xl p-6 text-cream sm:p-8">
      <NailIcon class="absolute -top-10 -right-6 size-72 opacity-20 max-sm:hidden" stroke-width="1.25" />
      <div class="relative space-y-5">
        <div class="space-y-1">
          <h1 class="text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl">
            Olá, {{ firstName }}!
          </h1>
          <p class="text-base">
            O que vamos montar hoje?
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button size="lg" class="bg-cream text-brand-dark dark:hover:bg-white hover:bg-white" as-child>
            <RouterLink to="/moveis">
              <Sparkles /> Gerar um móvel
            </RouterLink>
          </Button>
          <Button size="lg" class="border-cream/45 bg-transparent shadow-none hover:bg-white/12 dark:hover:bg-white/12" as-child>
            <RouterLink to="/montagem">
              <House /> Montar a casa
            </RouterLink>
          </Button>
          <Button size="lg" class="border-cream/45 bg-transparent shadow-none hover:bg-white/12 dark:hover:bg-white/12" as-child>
            <RouterLink to="/materiais">
              <Plus /> Cadastrar material
            </RouterLink>
          </Button>
        </div>
      </div>
    </section>

    <LoadGate :loader="loader">
      <Card v-if="empty">
        <CardHeader>
          <CardTitle>Sua oficina está vazia</CardTitle>
          <CardDescription>
            Cadastre seus materiais, ou comece com um conjunto de exemplo: chapas de MDF, pinus, metalon e vidro,
            alguns móveis (inclusive uma mesa de metalon soldado), peças para a paleta e uma planta com portas e janelas.
          </CardDescription>
        </CardHeader>
        <CardContent class="flex flex-wrap gap-2">
          <Button :disabled="addingSamples" data-testid="add-samples" @click="addSamples">
            <Loader2 v-if="addingSamples" class="animate-spin" />
            <PackagePlus v-else /> Adicionar dados de exemplo
          </Button>
          <Button variant="outline" as-child>
            <RouterLink to="/materiais">
              <Plus /> Cadastrar material
            </RouterLink>
          </Button>
        </CardContent>
      </Card>

      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <RouterLink v-for="stat in stats" :key="stat.label" :to="stat.to" class="group focus-visible:ring-ring/50 rounded-xl outline-none focus-visible:ring-3">
          <Card class="h-full transition-transform group-hover:-translate-y-0.5">
            <CardContent class="flex items-center gap-4">
              <IconTile :icon="stat.icon" :tone="stat.tone" size="lg" class="transition-transform group-hover:-rotate-6" />
              <div class="min-w-0">
                <p class="text-muted-foreground text-sm">
                  {{ stat.label }}
                </p>
                <p class="truncate text-2xl leading-tight font-bold tracking-tight tabular-nums">
                  {{ stat.value }}
                </p>
                <p class="text-muted-foreground text-xs">
                  {{ stat.hint }}
                </p>
              </div>
            </CardContent>
          </Card>
        </RouterLink>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Móveis recentes</CardTitle>
          <CardDescription>Últimos móveis editados e seu custo estimado.</CardDescription>
          <CardAction v-if="recent.length">
            <Button variant="ghost" size="sm" as-child>
              <RouterLink to="/moveis">
                Ver todos <ArrowRight />
              </RouterLink>
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          <div v-if="recent.length" class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <RouterLink
              v-for="{ item, total, thumbnail } in recent"
              :key="item.id"
              :to="`/moveis/${item.id}`"
              class="group hover:bg-muted focus-visible:ring-ring/50 rounded-lg p-2 transition-colors outline-none focus-visible:ring-3"
            >
              <div class="bg-muted aspect-4/3 overflow-hidden rounded-lg p-2">
                <img :src="thumbnail" :alt="item.name" class="size-full object-contain transition-transform group-hover:scale-105">
              </div>
              <div class="space-y-0.5 px-1.5 pt-2.5 pb-1">
                <p class="truncate font-medium">
                  {{ item.name }}
                </p>
                <p class="text-muted-foreground truncate text-xs">
                  {{ categoryLabel(item.category) }} · {{ item.parts.length }} peças
                </p>
                <p class="text-sm font-bold tabular-nums">
                  {{ formatCurrency(total, currency) }}
                </p>
                <p class="text-muted-foreground truncate text-xs">
                  {{ formatDate(item.updated_at) }}
                </p>
              </div>
            </RouterLink>
          </div>
          <p v-else class="text-muted-foreground text-sm">
            Nenhum móvel ainda.
          </p>
        </CardContent>
      </Card>
    </LoadGate>
  </div>
</template>
