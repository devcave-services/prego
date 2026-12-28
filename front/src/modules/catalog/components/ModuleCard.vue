<script setup lang="ts">
import type { BuiltModule } from '@/types'
import { Armchair, Copy, EllipsisVertical, Eye, EyeOff, PackageOpen, Pencil, RotateCcw, SlidersHorizontal, Tag, Trash2, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import ShapeIcon from '@/components/ShapeIcon.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useModuleShape } from '@/composables/useModuleShape'
import { formatDims, originLabels } from '@/lib/format'
import { useMaterialsStore } from '@/stores'
import { moduleThumbnail } from '@/three/thumbnail'

/** A module of the catalog. The shared ones are drawings; the tenant's are pictures in its materials. */
const props = defineProps<{
  module: BuiltModule
  /** Off the designer's palette. */
  hidden: boolean
}>()

const emit = defineEmits<{
  customize: []
  use: []
  details: []
  duplicate: []
  toggle: []
  remove: []
}>()

const materials = useMaterialsStore()
const shapeOf = useModuleShape()

const isEmpty = computed(() => !props.module.parts.length)
const isShared = computed(() => props.module.origin === 'shared')
const thumbnail = computed(() => (isShared.value || isEmpty.value || props.module.unavailable ? null : moduleThumbnail(props.module, materials.byId)))
const shape = computed(() => (thumbnail.value || isEmpty.value ? null : shapeOf(props.module)))
const designerPath = computed(() => `/modulos/${props.module.key}`)

/** A recipe opens on its sizes and options; fixed parts, in the designer. */
const opening = computed(() => (props.module.recipe
  ? { is: 'button', type: 'button', label: `Personalizar ${props.module.name}` }
  : { is: 'RouterLink', to: designerPath.value, label: `Abrir ${props.module.name} no designer` }))

function open() {
  if (props.module.recipe)
    emit('customize')
}
</script>

<template>
  <Card class="group relative gap-0 overflow-hidden p-0 transition-transform hover:-translate-y-0.5" :data-testid="`module-${module.key}`">
    <component
      :is="opening.is"
      :type="opening.type"
      :to="opening.to"
      class="focus-visible:ring-ring/50 flex h-full w-full flex-col rounded-xl text-left outline-none focus-visible:ring-2"
      :aria-label="opening.label"
      @click="open"
    >
      <div class="m-2 mb-0 grid aspect-4/3 w-[calc(100%-1rem)] place-items-center overflow-hidden rounded-lg" :class="[thumbnail ? 'bg-muted p-2' : 'bg-muted p-4', hidden && 'opacity-35']">
        <img v-if="thumbnail" :src="thumbnail" alt="" class="size-full object-contain">
        <ShapeIcon v-else-if="shape" :shape="shape" class="size-full" />
        <div v-else class="text-muted-foreground grid justify-items-center gap-1 text-xs">
          <PackageOpen class="size-6" /> Sem peças ainda
        </div>
      </div>
      <div class="w-full space-y-1 p-3" :class="{ 'opacity-60': hidden }">
        <h3 class="text-sm leading-tight font-semibold">
          {{ module.name }}
        </h3>
        <p v-if="module.description" class="text-muted-foreground line-clamp-2 text-xs">
          {{ module.description }}
        </p>
        <p v-if="!isEmpty" class="text-muted-foreground text-xs tabular-nums">
          {{ formatDims(module.width_mm, module.height_mm, module.depth_mm) }}
        </p>
        <p v-if="module.unavailable" class="flex gap-1 text-xs leading-snug text-amber-700 dark:text-amber-400">
          <TriangleAlert class="mt-0.5 size-3 shrink-0" /> {{ module.unavailable }}
        </p>
      </div>
    </component>

    <div class="pointer-events-none absolute top-4 left-4 flex flex-wrap gap-1">
      <Badge v-if="!isShared" :data-testid="`origin-${module.origin}`">
        {{ originLabels[module.origin] }}
      </Badge>
      <Badge v-if="hidden" variant="secondary">
        <EyeOff /> Escondido
      </Badge>
    </div>

    <DropdownMenu>
      <DropdownMenuTrigger as-child>
        <Button variant="secondary" size="icon-sm" class="absolute top-4 right-4 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100" :aria-label="`Ações de ${module.name}`" data-testid="module-actions">
          <EllipsisVertical />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="w-60">
        <DropdownMenuItem v-if="module.recipe" data-testid="customize-module" @select="emit('customize')">
          <SlidersHorizontal /> Medidas e opções…
        </DropdownMenuItem>
        <DropdownMenuItem v-if="!module.unavailable" as-child>
          <RouterLink :to="designerPath">
            <Pencil /> Editar peças no designer
          </RouterLink>
        </DropdownMenuItem>
        <DropdownMenuItem data-testid="edit-details" @select="emit('details')">
          <Tag /> Nome, seção e cômodos…
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem :disabled="isEmpty || module.unavailable !== null" data-testid="use-module" @select="emit('use')">
          <Armchair /> Usar em novo móvel
        </DropdownMenuItem>
        <DropdownMenuItem data-testid="duplicate-module" @select="emit('duplicate')">
          <Copy /> Duplicar
        </DropdownMenuItem>
        <DropdownMenuItem data-testid="toggle-module" @select="emit('toggle')">
          <Eye v-if="hidden" /><EyeOff v-else /> {{ hidden ? 'Mostrar no designer' : 'Esconder do designer' }}
        </DropdownMenuItem>
        <template v-if="!isShared">
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" data-testid="remove-module" @select="emit('remove')">
            <RotateCcw v-if="module.origin === 'customized'" /><Trash2 v-else />
            {{ module.origin === 'customized' ? 'Restaurar original…' : 'Excluir…' }}
          </DropdownMenuItem>
        </template>
      </DropdownMenuContent>
    </DropdownMenu>
  </Card>
</template>
