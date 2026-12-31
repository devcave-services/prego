<script setup lang="ts">
import { Copy, EllipsisVertical, FileDown, Trash2, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import type { Furniture } from '@/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useMoney } from '@/composables/useMoney'
import { estimateFurniture } from '@/lib/estimate'
import { categoryLabel, formatDims } from '@/lib/format'
import { useMaterialsStore, useSettingsStore } from '@/stores'
import { furnitureThumbnail } from '@/three/thumbnail'

const props = defineProps<{
  furniture: Furniture
}>()

const emit = defineEmits<{
  duplicate: []
  export: []
  remove: []
}>()

const materials = useMaterialsStore()
const settingsStore = useSettingsStore()
const { money } = useMoney()

const estimate = computed(() => estimateFurniture(props.furniture, materials.items, settingsStore.settings))
const warnings = computed(() => estimate.value.alerts.filter(a => a.level !== 'info').length)
const thumbnail = computed(() => furnitureThumbnail(props.furniture, materials.byId))
</script>

<template>
  <Card class="group relative gap-0 overflow-hidden p-0 transition-transform hover:-translate-y-0.5">
    <RouterLink :to="`/moveis/${furniture.id}`" class="focus-visible:ring-ring/50 block rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-inset">
      <div class="bg-muted relative m-2 mb-0 aspect-4/3 overflow-hidden rounded-lg p-2">
        <img :src="thumbnail" :alt="furniture.name" class="size-full object-contain transition-transform group-hover:scale-105">
        <Badge v-if="warnings" variant="destructive" class="absolute top-2.5 left-2.5">
          <TriangleAlert /> {{ warnings }} {{ warnings === 1 ? 'alerta' : 'alertas' }}
        </Badge>
      </div>
      <CardContent class="space-y-1 p-4">
        <div class="flex items-start justify-between gap-2">
          <h3 class="font-semibold leading-tight">
            {{ furniture.name }}
          </h3>
          <Badge variant="secondary">
            {{ categoryLabel(furniture.category) }}
          </Badge>
        </div>
        <p class="text-muted-foreground text-xs tabular-nums">
          {{ formatDims(furniture.width_mm, furniture.height_mm, furniture.depth_mm) }} · {{ furniture.parts.length }} peças
        </p>
        <p class="pt-1 text-base font-bold tabular-nums">
          {{ money(estimate.total) }}
        </p>
      </CardContent>
    </RouterLink>

    <DropdownMenu>
      <DropdownMenuTrigger as-child>
        <Button variant="secondary" size="icon-sm" class="absolute top-4.5 right-4.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100" aria-label="Ações">
          <EllipsisVertical />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem @select="emit('duplicate')">
          <Copy /> Duplicar
        </DropdownMenuItem>
        <DropdownMenuItem data-testid="export-furniture" @select="emit('export')">
          <FileDown /> Exportar
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" @select="emit('remove')">
          <Trash2 /> Excluir
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </Card>
</template>
