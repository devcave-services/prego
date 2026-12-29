<script setup lang="ts">
import type { Material, MaterialKind } from '@/types'
import { Check, ChevronsUpDown, Search, Sparkles } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import ColorSwatch from '@/components/ColorSwatch.vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { MaterialSpec } from '@/domain/material'
import { formatCurrency, materialKindLabels, materialUnitLabels } from '@/lib/format'
import { MATERIAL_KIND_OPTIONS, optionOf } from '@/lib/options'
import { matches } from '@/lib/text'

/**
 * Picks a material from cards grouped by kind (sheets, boards, tubes,
 * profiles…), with size, family and price, searchable when the list is long.
 */
const props = withDefaults(defineProps<{
  materials: Material[]
  title?: string
  description?: string
  /** Offers a first card that clears the choice (model becomes null). */
  emptyLabel?: string
  emptyHint?: string
  currency?: string
  disabled?: boolean
}>(), {
  title: 'Escolher material',
  currency: 'EUR',
})

const model = defineModel<number | null>({ required: true })
const open = ref(false)
const query = ref('')

const ORDER: MaterialKind[] = ['sheet', 'lumber', 'tube', 'profile', 'hardware', 'finish', 'other']

const current = computed(() => props.materials.find(m => m.id === model.value))
const visible = computed(() => props.materials.filter(m => matches(`${m.name} ${MaterialSpec.of(m).props.label} ${materialKindLabels[m.kind]}`, query.value)))
const groups = computed(() => ORDER
  .map(kind => ({ kind, icon: optionOf(MATERIAL_KIND_OPTIONS, kind)!.icon, items: visible.value.filter(m => m.kind === kind) }))
  .filter(g => g.items.length))

watch(open, (isOpen) => {
  if (isOpen)
    query.value = ''
})

function pick(id: number | null) {
  model.value = id
  open.value = false
}

function detail(material: Material): string {
  const spec = MaterialSpec.of(material)
  return [spec.sizeLabel, spec.isCuttable ? spec.props.label : null].filter(Boolean).join(' · ')
}

defineExpose({ open: () => (open.value = true) })
</script>

<template>
  <Button variant="outline" class="h-auto min-h-9 w-full justify-between px-2.5 py-1.5 font-normal" :disabled="disabled" data-testid="material-picker" @click="open = true">
    <span class="flex min-w-0 items-center gap-2">
      <ColorSwatch v-if="current" :color="current.color" :texture="current.texture" />
      <Sparkles v-else class="text-muted-foreground size-4 shrink-0" />
      <span class="min-w-0 text-left">
        <span class="block truncate text-sm">{{ current?.name ?? emptyLabel ?? 'Escolher material…' }}</span>
        <span v-if="current" class="text-muted-foreground block truncate text-[11px]">{{ detail(current) }}</span>
      </span>
    </span>
    <ChevronsUpDown class="text-muted-foreground size-3.5 shrink-0" />
  </Button>

  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription>
          {{ description ?? 'Os materiais cadastrados em Materiais. Tubos e perfis viram peças com a seção da barra.' }}
        </DialogDescription>
      </DialogHeader>

      <div v-if="materials.length > 6" class="relative">
        <Search class="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input v-model="query" placeholder="Buscar por nome, tipo ou família…" class="pl-8" autofocus />
      </div>

      <div class="-mx-1 grid max-h-[60vh] gap-4 overflow-y-auto px-1 pb-1">
        <button
          v-if="emptyLabel && !query"
          type="button"
          class="hover:bg-muted/70 flex items-center gap-3 rounded-lg border border-dashed px-3 py-2 text-left"
          :class="model === null ? 'border-primary bg-selected' : ''"
          @click="pick(null)"
        >
          <Sparkles class="text-muted-foreground size-5 shrink-0" />
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-medium">{{ emptyLabel }}</span>
            <span v-if="emptyHint" class="text-muted-foreground block text-xs">{{ emptyHint }}</span>
          </span>
          <Check v-if="model === null" class="text-primary size-4" />
        </button>

        <section v-for="group in groups" :key="group.kind" class="grid gap-2">
          <h3 class="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            <component :is="group.icon" class="size-3.5" />
            {{ materialKindLabels[group.kind] }}
          </h3>
          <div class="grid gap-2 sm:grid-cols-2">
            <button
              v-for="m in group.items"
              :key="m.id"
              type="button"
              :data-testid="`material-${m.id}`"
              class="hover:bg-muted/70 focus-visible:ring-ring/50 flex items-start gap-2.5 rounded-lg border p-2.5 text-left outline-none focus-visible:ring-2"
              :class="m.id === model ? 'border-primary bg-selected' : ''"
              @click="pick(m.id)"
            >
              <ColorSwatch :color="m.color" :texture="m.texture" size="md" class="mt-0.5" />
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium">{{ m.name }}</span>
                <span class="text-muted-foreground block truncate text-xs">{{ detail(m) }}</span>
                <span class="text-muted-foreground block text-xs tabular-nums">
                  {{ formatCurrency(Number(m.unit_price), currency) }} / {{ materialUnitLabels[m.unit] }}
                  <span :class="m.stock_quantity ? '' : 'text-amber-600 dark:text-amber-400'">· {{ m.stock_quantity }} em estoque</span>
                </span>
              </span>
              <Check v-if="m.id === model" class="text-primary size-4 shrink-0" />
            </button>
          </div>
        </section>

        <p v-if="!groups.length" class="text-muted-foreground py-6 text-center text-sm">
          {{ query ? 'Nada encontrado.' : 'Nenhum material cadastrado.' }}
        </p>
      </div>
    </DialogContent>
  </Dialog>
</template>
