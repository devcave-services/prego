<script setup lang="ts">
import type { ModuleDetails } from '@/domain/modules'
import type { BuiltModule, FurnitureModuleInput } from '@/types'
import { Armchair, Bookmark } from '@lucide/vue'
import { ref, toRef, watch } from 'vue'
import ModuleConfigurator from '@/components/catalog/ModuleConfigurator.vue'
import ModuleDetailsFields from '@/components/catalog/ModuleDetailsFields.vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useModuleBuild } from '@/composables/useModuleBuild'

/** A module with a recipe, made to other sizes and materials: to keep it that way, or to start a furniture from it. */
const props = defineProps<{
  module: BuiltModule | null
  busy: boolean
}>()

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  save: [module: FurnitureModuleInput]
  use: [module: BuiltModule]
}>()

const build = useModuleBuild(toRef(props, 'module'), open)
const { result } = build
const details = ref<ModuleDetails>({ name: '', description: null, section: 'base', rooms: [] })

watch([open, () => props.module], () => {
  if (!open.value || !props.module)
    return
  const { name, description, section, rooms } = props.module
  details.value = { name, description, section, rooms: [...rooms] }
}, { immediate: true })

function save() {
  const input = build.input()
  const name = details.value.name.trim()
  if (input && name && !props.busy)
    emit('save', { ...input, ...details.value, name })
}

function use() {
  if (result.value)
    emit('use', { ...result.value, name: details.value.name.trim() || result.value.name })
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[92svh] overflow-y-auto sm:max-w-3xl" data-testid="customize-dialog">
      <DialogHeader>
        <DialogTitle>Personalizar {{ module?.name }}</DialogTitle>
        <DialogDescription>
          {{ module?.origin === 'shared'
            ? 'A versão da sua empresa fica no lugar da original, que você pode restaurar quando quiser.'
            : 'As peças são recalculadas para as medidas e os materiais escolhidos.' }}
        </DialogDescription>
      </DialogHeader>

      <form id="customize-form" class="grid gap-6 md:grid-cols-2" @submit.prevent="save">
        <ModuleConfigurator :build="build" />
        <ModuleDetailsFields v-model="details" class="content-start" />
      </form>

      <DialogFooter>
        <Button variant="ghost" class="sm:mr-auto" @click="open = false">
          Cancelar
        </Button>
        <Button variant="outline" :disabled="!result" data-testid="customize-use" @click="use">
          <Armchair /> Usar em novo móvel
        </Button>
        <Button type="submit" form="customize-form" :disabled="!result || busy || !details.name.trim()" data-testid="customize-save">
          <Bookmark /> Salvar módulo
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
