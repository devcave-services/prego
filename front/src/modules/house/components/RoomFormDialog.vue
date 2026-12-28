<script setup lang="ts">
import type { Room } from '@/types'
import { reactive, watch } from 'vue'
import OptionPicker from '@/components/editor/OptionPicker.vue'
import NumberField from '@/components/NumberField.vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ROOM_PURPOSE_OPTIONS } from '@/lib/options'

type NewRoom = Omit<Room, 'uid'>

/** Creates a room; editing happens in the inspector once it exists. */
const props = defineProps<{
  /** Suggested position (next to the existing rooms). */
  suggestedX: number
}>()

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ save: [room: NewRoom] }>()

const form = reactive<NewRoom>(blank())

watch(open, (isOpen) => {
  if (isOpen)
    Object.assign(form, blank())
})

function setNumber(field: 'x_mm' | 'z_mm' | 'width_mm' | 'depth_mm' | 'height_mm', value: number | null, min = 0) {
  form[field] = Math.max(min, value ?? 0)
}

function submit() {
  if (!form.name.trim() || form.width_mm < 500 || form.depth_mm < 500)
    return

  emit('save', { ...form, name: form.name.trim(), openings: [] })
  open.value = false
}

function blank(): NewRoom {
  return { name: '', purpose: 'other', x_mm: props.suggestedX, z_mm: 0, width_mm: 3000, depth_mm: 3000, height_mm: 2700, floor_color: '#d4c4a8', floor_texture: 'laminate_floor', openings: [] }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Novo cômodo</DialogTitle>
        <DialogDescription>Cômodos são retângulos na planta. A posição é o canto de cima à esquerda; portas e janelas entram depois, no painel do cômodo.</DialogDescription>
      </DialogHeader>
      <form id="room-form" class="grid gap-4" @submit.prevent="submit">
        <div class="grid gap-1.5">
          <Label for="room-name">Nome</Label>
          <Input id="room-name" v-model="form.name" maxlength="120" placeholder="Sala de estar" data-testid="room-name" />
        </div>
        <div class="grid gap-1.5">
          <Label>Uso</Label>
          <OptionPicker :model-value="form.purpose" :options="ROOM_PURPOSE_OPTIONS" title="Uso do cômodo" description="Define quanta luz o cômodo pede." data-testid="room-form-purpose" @update:model-value="value => value && (form.purpose = value)" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <NumberField :model-value="form.x_mm" label="Posição X" suffix="mm" @update:model-value="v => setNumber('x_mm', v, -100000)" />
          <NumberField :model-value="form.z_mm" label="Posição Z" suffix="mm" @update:model-value="v => setNumber('z_mm', v, -100000)" />
        </div>
        <div class="grid grid-cols-3 gap-3">
          <NumberField :model-value="form.width_mm" label="Largura" suffix="mm" :min="500" @update:model-value="v => setNumber('width_mm', v, 500)" />
          <NumberField :model-value="form.depth_mm" label="Profundidade" suffix="mm" :min="500" @update:model-value="v => setNumber('depth_mm', v, 500)" />
          <NumberField :model-value="form.height_mm" label="Pé-direito" suffix="mm" :min="2000" @update:model-value="v => setNumber('height_mm', v, 2000)" />
        </div>
        <div class="grid gap-1.5">
          <Label for="room-color">Cor do piso</Label>
          <div class="flex items-center gap-2">
            <input id="room-color" v-model="form.floor_color" type="color" class="border-input h-8 w-10 cursor-pointer rounded-lg border bg-transparent p-0.5">
            <Input v-model="form.floor_color" class="font-mono" />
          </div>
        </div>
      </form>
      <DialogFooter>
        <Button variant="outline" @click="open = false">
          Cancelar
        </Button>
        <Button type="submit" form="room-form" :disabled="!form.name.trim()" data-testid="room-save">
          Criar cômodo
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
