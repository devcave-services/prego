<script setup lang="ts">
import type { ModuleDetails } from '@/domain/modules'
import { ref, useId, watch } from 'vue'
import ModuleDetailsFields from '@/components/catalog/ModuleDetailsFields.vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/** Asks for a module's details: to save parts as one, to start an empty one or to change one. */
const props = withDefaults(defineProps<{
  title: string
  description?: string
  initial: ModuleDetails
  submitLabel?: string
  /** Saving: nothing can be sent twice. */
  busy?: boolean
}>(), { submitLabel: 'Salvar módulo' })

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ save: [details: ModuleDetails] }>()

const formId = useId()
const details = ref<ModuleDetails>({ ...props.initial })

watch(open, (isOpen) => {
  if (isOpen)
    details.value = { ...props.initial, rooms: [...props.initial.rooms] }
}, { immediate: true })

function submit() {
  const name = details.value.name.trim()
  if (name && !props.busy)
    emit('save', { ...details.value, name })
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-lg" data-testid="module-dialog">
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription v-if="description">
          {{ description }}
        </DialogDescription>
      </DialogHeader>
      <form :id="formId" @submit.prevent="submit">
        <ModuleDetailsFields v-model="details" />
      </form>
      <DialogFooter>
        <Button variant="outline" @click="open = false">
          Cancelar
        </Button>
        <Button type="submit" :form="formId" :disabled="busy || !details.name.trim()" data-testid="module-save">
          {{ submitLabel }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
