<script setup lang="ts">
import { useId } from 'vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/** The frame of every form for a shared record. */
defineProps<{
  title: string
  canSave: boolean
}>()

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ save: [] }>()

const id = useId()
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[92svh] overflow-y-auto sm:max-w-3xl" data-testid="shared-editor">
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription>Muda para todas as empresas que não têm uma versão própria.</DialogDescription>
      </DialogHeader>
      <form :id="id" class="grid min-w-0 gap-5" @submit.prevent="canSave && emit('save')">
        <slot />
      </form>
      <DialogFooter>
        <Button variant="outline" @click="open = false">
          Cancelar
        </Button>
        <Button type="submit" :form="id" :disabled="!canSave" data-testid="shared-save">
          Salvar
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
