<script setup lang="ts">
import type { RoomTypeInput } from '@/types'
import { ref, useId, watch } from 'vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ROOM_ICONS } from '@/lib/roomIcons'

/** Name and picture of a kind of room. */
const props = defineProps<{
  title: string
  description?: string
  initial: RoomTypeInput
  busy: boolean
}>()

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ save: [input: RoomTypeInput] }>()

const id = useId()
const input = ref<RoomTypeInput>({ ...props.initial })

watch(open, (isOpen) => {
  if (isOpen)
    input.value = { ...props.initial }
})

function submit() {
  const name = input.value.name.trim()
  if (name && !props.busy)
    emit('save', { ...input.value, name })
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-md" data-testid="room-type-dialog">
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription v-if="description">
          {{ description }}
        </DialogDescription>
      </DialogHeader>
      <form :id="`${id}-form`" class="grid gap-4" @submit.prevent="submit">
        <div class="grid gap-1.5">
          <Label :for="`${id}-name`">Nome</Label>
          <Input :id="`${id}-name`" v-model="input.name" maxlength="60" required placeholder="Ex.: Lavanderia" data-testid="room-type-name" />
        </div>
        <div class="grid gap-1.5">
          <Label>Ícone</Label>
          <div class="grid grid-cols-8 gap-1" role="radiogroup" aria-label="Ícone">
            <button
              v-for="(icon, name) in ROOM_ICONS"
              :key="name"
              type="button"
              role="radio"
              :aria-checked="input.icon === name"
              :aria-label="name"
              class="text-muted-foreground hover:bg-muted focus-visible:ring-ring/50 aria-checked:border-primary/40 aria-checked:bg-selected aria-checked:text-primary grid aspect-square place-items-center rounded-md border border-transparent outline-none focus-visible:ring-2"
              @click="input.icon = name"
            >
              <component :is="icon" class="size-4" />
            </button>
          </div>
        </div>
      </form>
      <DialogFooter>
        <Button variant="outline" @click="open = false">
          Cancelar
        </Button>
        <Button type="submit" :form="`${id}-form`" :disabled="busy || !input.name.trim()" data-testid="room-type-save">
          Salvar
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
