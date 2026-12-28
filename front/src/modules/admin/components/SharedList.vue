<script setup lang="ts" generic="T extends { id: number }">
import { Copy, Pencil, Plus, Search, Trash2 } from '@lucide/vue'
import { computed, ref, shallowRef } from 'vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { matches } from '@/lib/text'

/** The shared records of one kind, with what an administrator does to each. The drawing of one goes in the `icon` slot. */
const props = defineProps<{
  records: T[]
  titleOf: (record: T) => string
  detailOf: (record: T) => string
  addLabel: string
  busy: boolean
}>()

const emit = defineEmits<{
  add: []
  edit: [record: T]
  copy: [record: T]
  remove: [record: T]
}>()

defineSlots<{ icon?: (props: { record: T }) => unknown }>()

const query = ref('')
const removeOpen = ref(false)
const removing = shallowRef<T | null>(null)
const listed = computed(() => props.records.filter(record => matches(`${props.titleOf(record)} ${props.detailOf(record)}`, query.value)))

function askRemoval(record: T) {
  removing.value = record
  removeOpen.value = true
}
</script>

<template>
  <div class="grid gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <div class="relative min-w-52 flex-1">
        <Search class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input v-model="query" placeholder="Buscar…" aria-label="Buscar" class="pl-8" data-testid="shared-search" />
      </div>
      <Button data-testid="shared-add" @click="emit('add')">
        <Plus /> {{ addLabel }}
      </Button>
    </div>

    <ul class="bg-card divide-y overflow-hidden rounded-lg border">
      <li v-for="record in listed" :key="record.id" class="hover:bg-muted/40 flex items-center gap-3 px-3 py-2" data-testid="shared-record">
        <slot name="icon" :record="record" />
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium">
            {{ titleOf(record) }}
          </p>
          <p class="text-muted-foreground truncate text-xs">
            {{ detailOf(record) }}
          </p>
        </div>
        <Button variant="ghost" size="icon-sm" :disabled="busy" :aria-label="`Editar ${titleOf(record)}`" @click="emit('edit', record)">
          <Pencil />
        </Button>
        <Button variant="ghost" size="icon-sm" :disabled="busy" :aria-label="`Duplicar ${titleOf(record)}`" @click="emit('copy', record)">
          <Copy />
        </Button>
        <Button variant="ghost" size="icon-sm" :disabled="busy" :aria-label="`Excluir ${titleOf(record)}`" @click="askRemoval(record)">
          <Trash2 />
        </Button>
      </li>
      <li v-if="!listed.length" class="text-muted-foreground p-6 text-center text-sm">
        Nada encontrado.
      </li>
    </ul>

    <ConfirmDialog
      v-model:open="removeOpen"
      :title="removing ? `Excluir ${titleOf(removing)}?` : ''"
      description="Some para todas as empresas. Quem já fez uma versão própria continua com ela."
      confirm-label="Excluir"
      destructive
      @confirm="removing && emit('remove', removing)"
    />
  </div>
</template>
