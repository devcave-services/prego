<script setup lang="ts">
import type { ModuleDetails } from '@/domain/modules'
import type { BuiltModule, LoadProfile, Mounting, Recipe, SharedModuleInput } from '@/types'
import { ref, shallowRef } from 'vue'
import { api } from '@/api'
import ModuleDetailsFields from '@/components/catalog/ModuleDetailsFields.vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import LoadGate from '@/components/LoadGate.vue'
import NumberField from '@/components/NumberField.vue'
import ShapeIcon from '@/components/ShapeIcon.vue'
import { Label } from '@/components/ui/label'
import { useLoader } from '@/composables/useLoader'
import { useModuleShape } from '@/composables/useModuleShape'
import { SECTION_MOUNTING } from '@/domain/modules'
import { formatDims, moduleSectionLabels } from '@/lib/format'
import { LOAD_PROFILE_OPTIONS, MOUNTING_OPTIONS } from '@/lib/options'
import { SharedRecords } from '@/modules/admin/SharedRecords'
import { useFurnitureModulesStore, useMaterialsStore } from '@/stores'
import EditorDialog from './EditorDialog.vue'
import RecipeEditor from './RecipeEditor.vue'
import SharedList from './SharedList.vue'

/** The ready-made modules, each one a recipe that every company builds in its own materials. */
const records = new SharedRecords<BuiltModule, SharedModuleInput>(api.shared.furnitureModules, useFurnitureModulesStore().expire, (a, b) => a.position - b.position || a.name.localeCompare(b.name, 'pt-BR'))
const loader = useLoader(records.load.bind(records), useMaterialsStore().load)
const { items, busy } = records
const shapeOf = useModuleShape()

const SIZES = [
  { key: 'width_mm', label: 'Largura' },
  { key: 'height_mm', label: 'Altura' },
  { key: 'depth_mm', label: 'Profundidade' },
] as const

const BOX: Recipe = { steps: [{ kind: 'cabinet', top: 'panel', columns: [{ rows: [{ front: 'open' }] }] }] }

const open = ref(false)
const validRecipe = ref(true)
/** Null while it's a new one. */
const editing = shallowRef<BuiltModule | null>(null)
const draft = ref<SharedModuleInput>(blank())

function blank(): SharedModuleInput {
  return {
    name: '',
    description: null,
    section: 'base',
    rooms: [],
    position: Math.max(0, ...items.value.map(m => m.position)) + 10,
    width_mm: 600,
    height_mm: 700,
    depth_mm: 560,
    mounting: SECTION_MOUNTING.base,
    load_profile: 'medium',
    recipe: BOX,
  }
}

function inputOf(module: BuiltModule): SharedModuleInput {
  const { name, description, section, rooms, position, width_mm, height_mm, depth_mm, mounting, load_profile, recipe } = module

  return { name, description, section, rooms: [...rooms], position, width_mm, height_mm, depth_mm, mounting, load_profile, recipe: recipe ?? BOX }
}

function edit(module: BuiltModule | null, input: SharedModuleInput) {
  editing.value = module
  draft.value = input
  validRecipe.value = true
  open.value = true
}

function setDetails(details: ModuleDetails) {
  const mounting = details.section === draft.value.section ? draft.value.mounting : SECTION_MOUNTING[details.section]
  draft.value = { ...draft.value, ...details, mounting }
}

async function save() {
  if (await records.save(editing.value, { ...draft.value, name: draft.value.name.trim() }))
    open.value = false
}
</script>

<template>
  <LoadGate :loader="loader">
    <SharedList
      :records="items"
      :title-of="module => module.name"
      :detail-of="module => `${moduleSectionLabels[module.section]} · ${formatDims(module.width_mm, module.height_mm, module.depth_mm)}`"
      add-label="Novo módulo"
      :busy="busy"
      @add="edit(null, blank())"
      @edit="module => edit(module, inputOf(module))"
      @copy="module => edit(null, { ...inputOf(module), name: `${module.name} (cópia)` })"
      @remove="module => records.discard(module)"
    >
      <template #icon="{ record }">
        <ShapeIcon v-if="shapeOf(record)" :shape="shapeOf(record)!" class="size-10 shrink-0" />
      </template>
    </SharedList>

    <EditorDialog
      v-model:open="open"
      :title="editing ? `Editar ${editing.name}` : 'Novo módulo compartilhado'"
      :can-save="validRecipe && !busy && draft.name.trim() !== ''"
      @save="save"
    >
      <ModuleDetailsFields :model-value="draft" @update:model-value="setDetails" />
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <NumberField v-for="size in SIZES" :key="size.key" :model-value="draft[size.key]" :label="size.label" suffix="mm" :min="1" :max="20000" @update:model-value="value => draft = { ...draft, [size.key]: value ?? 1 }" />
        <NumberField :model-value="draft.position" label="Ordem na lista" @update:model-value="value => draft = { ...draft, position: Math.round(value ?? 0) }" />
      </div>
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="grid gap-1.5">
          <Label>Fixação no ambiente</Label>
          <IconToggleGroup :model-value="draft.mounting" :options="MOUNTING_OPTIONS" labels="below" label="Fixação no ambiente" @update:model-value="value => value && (draft = { ...draft, mounting: value as Mounting })" />
        </div>
        <div class="grid content-start gap-1.5">
          <Label>Carga nas prateleiras</Label>
          <IconToggleGroup :model-value="draft.load_profile" :options="LOAD_PROFILE_OPTIONS" labels label="Carga nas prateleiras" @update:model-value="value => value && (draft = { ...draft, load_profile: value as LoadProfile })" />
        </div>
      </div>
      <RecipeEditor v-model="draft.recipe" v-model:valid="validRecipe" :size="[draft.width_mm, draft.height_mm, draft.depth_mm]" />
    </EditorDialog>
  </LoadGate>
</template>
