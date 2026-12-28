<script setup lang="ts">
import type { PartTemplateEntry } from '@/types'
import { Box, Pencil, Plus, RotateCcw, Search, Trash2 } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import ShapeIcon from '@/components/ShapeIcon.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { usePieceShapes } from '@/composables/usePieceShapes'
import { placementLabels } from '@/domain/pieces'
import { formatNumber, originLabels, pieceCategoryLabels } from '@/lib/format'
import { matches } from '@/lib/text'
import { usePartTemplatesStore } from '@/stores'

/** Every piece of the palette, the tenant's first: to change, restore or delete them. */
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  create: []
  edit: [piece: PartTemplateEntry]
  remove: [piece: PartTemplateEntry]
}>()

const pieces = usePartTemplatesStore()
const shapes = usePieceShapes(() => (open.value ? pieces.items : []))
const query = ref('')
/** The one waiting for a second click to be removed. */
const confirming = ref<number | null>(null)

const listed = computed(() => [...pieces.items]
  .filter(piece => matches(`${piece.name} ${piece.description ?? ''}`, query.value))
  .sort((a, b) => Number(a.origin === 'shared') - Number(b.origin === 'shared')))

watch(open, () => {
  query.value = ''
  confirming.value = null
})

function sizes({ width_mm, height_mm, depth_mm }: PartTemplateEntry): string {
  const typed = [width_mm, height_mm, depth_mm]
  return typed.every(v => v === null) ? 'medidas automáticas' : `${typed.map(v => (v === null ? 'auto' : formatNumber(v))).join(' × ')} mm`
}

function remove(piece: PartTemplateEntry) {
  confirming.value = null
  emit('remove', piece)
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-xl" data-testid="pieces-manager">
      <DialogHeader>
        <DialogTitle>Peças</DialogTitle>
        <DialogDescription>
          As suas e as que vêm prontas. Mudar uma pronta cria a versão da sua empresa; restaurar traz a original de volta.
        </DialogDescription>
      </DialogHeader>
      <div class="relative">
        <Search class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input v-model="query" placeholder="Buscar peça…" aria-label="Buscar peça" class="pl-8" />
      </div>
      <ul class="-mx-1 max-h-[55svh] space-y-1 overflow-y-auto px-1">
        <li v-for="piece in listed" :key="piece.id" class="hover:bg-muted/60 flex items-center gap-3 rounded-md border px-3 py-2" :data-testid="`managed-${piece.key}`">
          <ShapeIcon v-if="shapes.get(piece.id)" :shape="shapes.get(piece.id)!" class="size-9 shrink-0" />
          <Box v-else class="text-muted-foreground size-9 shrink-0 p-2" />
          <div class="min-w-0 flex-1">
            <p class="flex items-center gap-1.5 text-sm font-medium">
              <span class="truncate">{{ piece.name }}</span>
              <Badge v-if="piece.origin !== 'shared'" variant="secondary">
                {{ originLabels[piece.origin] }}
              </Badge>
            </p>
            <p class="text-muted-foreground truncate text-xs">
              {{ pieceCategoryLabels[piece.category] }} · {{ placementLabels[piece.placement].label }} · {{ sizes(piece) }}
            </p>
          </div>
          <template v-if="confirming === piece.id">
            <Button size="xs" variant="destructive" data-testid="confirm-remove" @click="remove(piece)">
              {{ piece.origin === 'customized' ? 'Restaurar original' : 'Excluir' }}
            </Button>
            <Button size="xs" variant="ghost" @click="confirming = null">
              Cancelar
            </Button>
          </template>
          <template v-else>
            <Button size="icon-sm" variant="ghost" :aria-label="`Editar ${piece.name}`" @click="emit('edit', piece)">
              <Pencil />
            </Button>
            <Button v-if="piece.origin === 'customized'" size="icon-sm" variant="ghost" :aria-label="`Restaurar ${piece.name}`" title="Restaurar original" @click="confirming = piece.id">
              <RotateCcw />
            </Button>
            <Button v-else-if="piece.origin === 'own'" size="icon-sm" variant="ghost" :aria-label="`Excluir ${piece.name}`" @click="confirming = piece.id">
              <Trash2 />
            </Button>
          </template>
        </li>
      </ul>
      <p v-if="!listed.length" class="text-muted-foreground p-4 text-center text-sm">
        Nenhuma peça encontrada.
      </p>
      <DialogFooter>
        <Button variant="outline" @click="open = false">
          Fechar
        </Button>
        <Button @click="emit('create')">
          <Plus /> Nova peça
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
