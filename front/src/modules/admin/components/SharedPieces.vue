<script setup lang="ts">
import type { MaterialSlot, PartTemplate, PartTemplateEntry, Recipe, SharedPieceInput, TemplatePlacement } from '@/types'
import { Box } from '@lucide/vue'
import { computed, ref, shallowRef } from 'vue'
import { api } from '@/api'
import PieceFields from '@/components/catalog/PieceFields.vue'
import LoadGate from '@/components/LoadGate.vue'
import NumberField from '@/components/NumberField.vue'
import ShapeIcon from '@/components/ShapeIcon.vue'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useLoader } from '@/composables/useLoader'
import { usePieceShapes } from '@/composables/usePieceShapes'
import { blankPiece, placementLabels } from '@/domain/pieces'
import { pieceCategoryLabels } from '@/lib/format'
import { SharedRecords } from '@/modules/admin/SharedRecords'
import { usePartTemplatesStore } from '@/stores'
import EditorDialog from './EditorDialog.vue'
import RecipeEditor from './RecipeEditor.vue'
import SharedList from './SharedList.vue'

/** The pieces of the designer's palette. They say which kind of material they take, since each company has its own. */
const records = new SharedRecords<PartTemplate, SharedPieceInput>(api.shared.partTemplates, usePartTemplatesStore().expire, (a, b) => a.position - b.position || a.name.localeCompare(b.name, 'pt-BR'))
const loader = useLoader(records.load.bind(records))
const { items, busy } = records
const shapes = usePieceShapes(() => items.value.map((piece): PartTemplateEntry => ({ ...piece, origin: 'shared' })))

const SLOTS: Record<MaterialSlot, string> = {
  main: 'Chapa principal',
  back: 'Chapa fina, de fundo',
  wood: 'Madeira',
  tube: 'Tubo ou perfil',
  glass: 'Vidro',
}

/** Space a recipe is drawn in, about that of a lower cabinet. */
const SAMPLE_SPACE: [number, number, number] = [600, 640, 420]
const BOARD: Recipe = { steps: [{ kind: 'board', name: 'Peça', role: 'structure', material: 'main', at: [0, 0, 0], size: ['W', 't', 'D'] }] }

const open = ref(false)
const validRecipe = ref(true)
/** Null while it's a new one. */
const editing = shallowRef<PartTemplate | null>(null)
const draft = ref<SharedPieceInput>(blank())
const recipe = computed({
  get: () => draft.value.recipe ?? BOARD,
  set: (value) => {
    draft.value = { ...draft.value, recipe: value }
  },
})

function blank(): SharedPieceInput {
  const { material_id: _, ...piece } = blankPiece()

  return { ...piece, position: Math.max(0, ...items.value.map(p => p.position)) + 10 }
}

function inputOf({ id: _i, tenant_id: _t, key: _k, material_id: _m, created_at: _c, updated_at: _u, ...input }: PartTemplate): SharedPieceInput {
  return { ...input, rooms: [...input.rooms] }
}

function edit(piece: PartTemplate | null, input: SharedPieceInput) {
  editing.value = piece
  draft.value = input
  validRecipe.value = true
  open.value = true
}

function setComposed(composed: boolean) {
  draft.value = { ...draft.value, recipe: composed ? BOARD : null }
  validRecipe.value = true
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
      :title-of="piece => piece.name"
      :detail-of="piece => `${pieceCategoryLabels[piece.category]} · ${placementLabels[piece.placement].label}`"
      add-label="Nova peça"
      :busy="busy"
      @add="edit(null, blank())"
      @edit="piece => edit(piece, inputOf(piece))"
      @copy="piece => edit(null, { ...inputOf(piece), name: `${piece.name} (cópia)` })"
      @remove="piece => records.discard(piece)"
    >
      <template #icon="{ record }">
        <ShapeIcon v-if="shapes.get(record.id)" :shape="shapes.get(record.id)!" class="size-10 shrink-0" />
        <Box v-else class="text-muted-foreground size-10 shrink-0 p-2.5" />
      </template>
    </SharedList>

    <EditorDialog
      v-model:open="open"
      :title="editing ? `Editar ${editing.name}` : 'Nova peça compartilhada'"
      :can-save="(validRecipe || !draft.recipe) && !busy && draft.name.trim() !== ''"
      @save="save"
    >
      <PieceFields v-model="draft">
        <template #material>
          <Label class="text-muted-foreground text-xs">Material</Label>
          <Select :model-value="draft.material_slot" @update:model-value="value => draft = { ...draft, material_slot: value as MaterialSlot }">
            <SelectTrigger class="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="(label, value) in SLOTS" :key="value" :value="value">
                {{ label }}
              </SelectItem>
            </SelectContent>
          </Select>
        </template>
      </PieceFields>
      <div class="flex flex-wrap items-end gap-4">
        <div class="w-36">
          <NumberField :model-value="draft.position" label="Ordem na lista" @update:model-value="value => draft = { ...draft, position: Math.round(value ?? 0) }" />
        </div>
        <Label class="flex items-center gap-2 py-2 font-normal">
          <Switch :model-value="draft.recipe !== null" data-testid="piece-composed" @update:model-value="setComposed" />
          Montada com várias partes
        </Label>
        <div v-if="draft.recipe" class="grid min-w-48 gap-1.5">
          <Label class="text-muted-foreground text-xs">Onde entra</Label>
          <Select :model-value="draft.placement" @update:model-value="value => draft = { ...draft, placement: value as TemplatePlacement }">
            <SelectTrigger class="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="(info, value) in placementLabels" :key="value" :value="value">
                {{ info.label }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <RecipeEditor v-if="draft.recipe" v-model="recipe" v-model:valid="validRecipe" :size="SAMPLE_SPACE" />
    </EditorDialog>
  </LoadGate>
</template>
