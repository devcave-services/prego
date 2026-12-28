<script setup lang="ts">
import type { Material, Origin, PartTemplateInput } from '@/types'
import { computed, ref, useId, watch } from 'vue'
import PieceFields from '@/components/catalog/PieceFields.vue'
import ColorSwatch from '@/components/ColorSwatch.vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { blankPiece, slotFor } from '@/domain/pieces'

/** Creates a piece of the palette or changes one; a shared one gets a version of the tenant's. */
const props = defineProps<{
  initial: PartTemplateInput
  /** Whose version is being changed; null for a new piece. */
  origin: Origin | null
  /** What it can be made of. */
  materials: Material[]
  busy: boolean
}>()

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ save: [input: PartTemplateInput, addNow: boolean] }>()

const AUTO = 'auto'
const formId = useId()
const piece = ref<PartTemplateInput>(blankPiece())
const nameError = ref('')

watch(open, (isOpen) => {
  if (!isOpen)
    return
  piece.value = { ...props.initial, rooms: [...props.initial.rooms] }
  nameError.value = ''
})
watch(() => piece.value.name, () => {
  nameError.value = ''
})

const title = computed(() => (props.origin === null ? 'Nova peça' : `Editar ${props.initial.name}`))
const description = computed(() => (props.origin === 'shared'
  ? 'Só muda para a sua empresa. Depois dá para restaurar a original.'
  : 'Medidas em branco se ajustam ao móvel; a espessura em branco vem do material.'))

function setMaterial(value: unknown) {
  const material = props.materials.find(m => m.id === Number(value))
  // Without a material of its own, it takes the slot of the shared piece again...
  piece.value = { ...piece.value, material_id: material?.id ?? null, material_slot: material ? slotFor(material) : props.initial.material_slot }
}

function submit(addNow: boolean) {
  const name = piece.value.name.trim()
  if (!name) {
    nameError.value = 'Dê um nome à peça.'
    return
  }
  if (!props.busy)
    emit('save', { ...piece.value, name, description: piece.value.description?.trim() || null }, addNow)
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[92svh] overflow-y-auto sm:max-w-lg" data-testid="piece-dialog">
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription>{{ description }}</DialogDescription>
      </DialogHeader>
      <form :id="formId" @submit.prevent="submit(false)">
        <PieceFields v-model="piece" :name-error="nameError">
          <template #material>
            <Label class="text-muted-foreground text-xs">Material</Label>
            <Select :model-value="piece.material_id === null ? AUTO : String(piece.material_id)" @update:model-value="setMaterial">
              <SelectTrigger class="w-full" data-testid="piece-material">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem :value="AUTO">
                  O da peça selecionada, ou o usual
                </SelectItem>
                <SelectItem v-for="m in materials" :key="m.id" :value="String(m.id)">
                  <ColorSwatch :color="m.color" :texture="m.texture" /> {{ m.name }}
                </SelectItem>
              </SelectContent>
            </Select>
          </template>
        </PieceFields>
      </form>
      <DialogFooter>
        <Button variant="ghost" class="sm:mr-auto" @click="open = false">
          Cancelar
        </Button>
        <Button type="submit" variant="outline" :form="formId" :disabled="busy" data-testid="piece-save">
          Salvar
        </Button>
        <Button :disabled="busy" data-testid="piece-save-add" @click="submit(true)">
          Salvar e adicionar
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
