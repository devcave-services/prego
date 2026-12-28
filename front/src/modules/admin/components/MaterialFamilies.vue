<script setup lang="ts">
import type { MaterialFamilyInput, MaterialFamilySpec } from '@/types'
import { Pencil } from '@lucide/vue'
import { ref, shallowRef } from 'vue'
import { toast } from 'vue-sonner'
import { api, ApiError } from '@/api'
import LoadGate from '@/components/LoadGate.vue'
import NumberField from '@/components/NumberField.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useLoader } from '@/composables/useLoader'
import { formatNumber } from '@/lib/format'
import { loadStandards } from '@/stores'
import EditorDialog from './EditorDialog.vue'

/** What each family of materials withstands. The families are fixed: the analysis treats wood, metal and glass apart. */
const FIGURES: Array<{ key: Exclude<keyof MaterialFamilyInput, 'label'>, label: string, hint: string }> = [
  { key: 'density_kg_m3', label: 'Densidade', hint: 'kg/m³' },
  { key: 'elasticity_mpa', label: 'Rigidez', hint: 'MPa' },
  { key: 'strength_mpa', label: 'Resistência', hint: 'MPa' },
  { key: 'creep', label: 'Fluência', hint: '0 não cede com o tempo' },
  { key: 'screw_holding', label: 'Segura parafuso', hint: 'MDF = 1' },
]

const families = ref<MaterialFamilySpec[]>([])
const loader = useLoader(async () => {
  families.value = (await api.standards.get()).families
})

const open = ref(false)
const busy = ref(false)
const editing = shallowRef<MaterialFamilySpec | null>(null)
const draft = ref<MaterialFamilyInput>({ label: '', density_kg_m3: 0, elasticity_mpa: 0, strength_mpa: 0, creep: 0, screw_holding: 0 })

function edit(family: MaterialFamilySpec) {
  const { label, density_kg_m3, elasticity_mpa, strength_mpa, creep, screw_holding } = family
  editing.value = family
  draft.value = { label, density_kg_m3, elasticity_mpa, strength_mpa, creep, screw_holding }
  open.value = true
}

async function save() {
  const family = editing.value
  if (!family)
    return

  busy.value = true
  try {
    const saved = await api.shared.updateMaterialFamily(family.id, draft.value)
    families.value = families.value.map(f => (f.id === saved.id ? saved : f))
    await loadStandards()
    open.value = false
    toast.success('Salvo para todas as empresas.')
  }
  catch (error) {
    toast.error('Não foi possível salvar.', { description: ApiError.from(error).describe() })
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <LoadGate :loader="loader">
    <div class="bg-card overflow-hidden rounded-lg border p-2">
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Família</TableHead>
          <TableHead v-for="figure in FIGURES" :key="figure.key" class="text-right">
            {{ figure.label }}
            <span class="text-muted-foreground block text-[11px] font-normal">{{ figure.hint }}</span>
          </TableHead>
          <TableHead class="w-10" />
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="family in families" :key="family.id" :data-testid="`family-${family.family}`">
          <TableCell class="font-medium">
            {{ family.label }}
          </TableCell>
          <TableCell v-for="figure in FIGURES" :key="figure.key" class="text-right tabular-nums">
            {{ formatNumber(family[figure.key], 2) }}
          </TableCell>
          <TableCell>
            <Button variant="ghost" size="icon-sm" :aria-label="`Editar ${family.label}`" @click="edit(family)">
              <Pencil />
            </Button>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
    </div>

    <EditorDialog v-model:open="open" :title="`Editar ${editing?.label}`" :can-save="!busy && draft.label.trim() !== ''" @save="save">
      <div class="grid gap-1.5">
        <Label for="family-label">Nome</Label>
        <Input id="family-label" v-model="draft.label" maxlength="60" />
      </div>
      <div class="grid gap-3 sm:grid-cols-3">
        <NumberField v-for="figure in FIGURES" :key="figure.key" :model-value="draft[figure.key]" :label="`${figure.label} (${figure.hint})`" :min="0" :step="0.1" @update:model-value="value => draft = { ...draft, [figure.key]: value ?? 0 }" />
      </div>
    </EditorDialog>
  </LoadGate>
</template>
