<script setup lang="ts">
import type { ModuleDetails } from '@/domain/modules'
import type { ModuleSection } from '@/types'
import { useId } from 'vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import RoomPicker from '@/components/catalog/RoomPicker.vue'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { MODULE_SECTION_OPTIONS, optionOf } from '@/lib/options'

/** Name, description, section and rooms of a module, shared by every dialog that saves one. */
const details = defineModel<ModuleDetails>({ required: true })

const id = useId()

function patch(changes: Partial<ModuleDetails>) {
  details.value = { ...details.value, ...changes }
}
</script>

<template>
  <div class="grid gap-4">
    <div class="grid gap-1.5">
      <Label :for="`${id}-name`">Nome</Label>
      <Input
        :id="`${id}-name`"
        :model-value="details.name"
        maxlength="120"
        required
        placeholder="Ex.: Inferior da pia"
        data-testid="module-name"
        @update:model-value="value => patch({ name: String(value) })"
      />
    </div>

    <div class="grid gap-1.5">
      <Label :for="`${id}-description`">Descrição <span class="text-muted-foreground font-normal">(opcional)</span></Label>
      <Textarea
        :id="`${id}-description`"
        rows="2"
        maxlength="2000"
        :model-value="details.description ?? ''"
        @update:model-value="value => patch({ description: String(value) || null })"
      />
    </div>

    <div class="grid gap-1.5">
      <Label>Seção</Label>
      <IconToggleGroup
        :model-value="details.section"
        :options="MODULE_SECTION_OPTIONS"
        labels="below"
        label="Seção"
        @update:model-value="value => value && patch({ section: value as ModuleSection })"
      />
      <p class="text-muted-foreground text-xs">
        {{ optionOf(MODULE_SECTION_OPTIONS, details.section)?.hint }}
      </p>
    </div>

    <div class="grid gap-1.5">
      <Label>Cômodos</Label>
      <RoomPicker :model-value="details.rooms" @update:model-value="rooms => patch({ rooms })" />
    </div>
  </div>
</template>
