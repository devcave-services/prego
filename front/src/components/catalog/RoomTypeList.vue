<script setup lang="ts" generic="T extends RoomType & { origin?: Origin }">
import type { Origin, RoomType, RoomTypeInput } from '@/types'
import { Pencil, Plus, RotateCcw, Trash2 } from '@lucide/vue'
import { computed, ref, shallowRef } from 'vue'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api'
import RoomTypeDialog from '@/components/catalog/RoomTypeDialog.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { originLabels } from '@/lib/format'
import { roomIcon } from '@/lib/roomIcons'

/** The kinds of room, to add, change and remove: a tenant's side of them or, without an `origin`, the shared ones. */
const props = defineProps<{
  types: T[]
  create: (input: RoomTypeInput) => Promise<unknown>
  update: (id: number, input: RoomTypeInput) => Promise<unknown>
  remove: (id: number) => Promise<unknown>
}>()

const STEP = 10

const busy = ref(false)
const editOpen = ref(false)
/** Null while it's a new one. */
const editing = shallowRef<T | null>(null)
const removeOpen = ref(false)
const removing = shallowRef<T | null>(null)

const initial = computed<RoomTypeInput>(() => {
  const { name, icon, position } = editing.value ?? { name: '', icon: 'house', position: Math.max(0, ...props.types.map(t => t.position)) + STEP }
  return { name, icon, position }
})
const restores = computed(() => removing.value?.origin === 'customized')

function edit(type: T | null) {
  editing.value = type
  editOpen.value = true
}

function askRemoval(type: T) {
  removing.value = type
  removeOpen.value = true
}

async function attempt(action: () => Promise<unknown>, done: string) {
  busy.value = true
  try {
    await action()
    editOpen.value = false
    toast.success(done)
  }
  catch (error) {
    toast.error('Não foi possível mudar os cômodos.', { description: ApiError.from(error).describe() })
  }
  finally {
    busy.value = false
  }
}

function save(input: RoomTypeInput) {
  const type = editing.value
  void attempt(() => (type ? props.update(type.id, input) : props.create(input)), type ? `"${input.name}" atualizado.` : `"${input.name}" criado.`)
}

function remove() {
  const type = removing.value
  if (type)
    void attempt(() => props.remove(type.id), restores.value ? 'O original voltou.' : `"${type.name}" excluído.`)
}
</script>

<template>
  <div class="grid gap-3" data-testid="room-types">
    <ul class="divide-y">
      <li v-for="type in types" :key="type.key" class="flex items-center gap-3 py-1.5" :data-testid="`room-type-${type.key}`">
        <component :is="roomIcon(type.icon)" class="text-muted-foreground size-4 shrink-0" />
        <span class="min-w-0 flex-1 truncate text-sm">{{ type.name }}</span>
        <Badge v-if="type.origin && type.origin !== 'shared'" variant="secondary">
          {{ originLabels[type.origin] }}
        </Badge>
        <Button variant="ghost" size="icon-sm" :aria-label="`Editar ${type.name}`" @click="edit(type)">
          <Pencil />
        </Button>
        <Button v-if="type.origin === 'customized'" variant="ghost" size="icon-sm" title="Restaurar original" :aria-label="`Restaurar ${type.name}`" @click="askRemoval(type)">
          <RotateCcw />
        </Button>
        <Button v-else-if="type.origin !== 'shared'" variant="ghost" size="icon-sm" :aria-label="`Excluir ${type.name}`" @click="askRemoval(type)">
          <Trash2 />
        </Button>
      </li>
    </ul>
    <Button variant="outline" size="sm" class="justify-self-start" data-testid="new-room-type" @click="edit(null)">
      <Plus /> Novo cômodo
    </Button>

    <RoomTypeDialog
      v-model:open="editOpen"
      :title="editing ? `Editar ${editing.name}` : 'Novo cômodo'"
      :description="editing?.origin === 'shared' ? 'Só muda para a sua empresa. Depois dá para restaurar o original.' : undefined"
      :initial="initial"
      :busy="busy"
      @save="save"
    />
    <ConfirmDialog
      v-model:open="removeOpen"
      :title="restores ? `Restaurar o original de ${removing?.name}?` : `Excluir ${removing?.name}?`"
      :description="restores ? 'O nome e o ícone que a sua empresa escolheu se perdem.' : 'Só é possível quando nenhum módulo ou peça é deste cômodo.'"
      :confirm-label="restores ? 'Restaurar' : 'Excluir'"
      destructive
      @confirm="remove"
    />
  </div>
</template>
