<script setup lang="ts">
import type { HardwareKind, HardwareSpec, HardwareSpecInput, HardwareUse } from '@/types'
import { ref, shallowRef } from 'vue'
import { api } from '@/api'
import OptionPicker from '@/components/editor/OptionPicker.vue'
import LoadGate from '@/components/LoadGate.vue'
import NumberField from '@/components/NumberField.vue'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useLoader } from '@/composables/useLoader'
import { formatNumber, hardwareKindLabels } from '@/lib/format'
import { HARDWARE_KIND_OPTIONS, optionOf } from '@/lib/options'
import { SharedRecords } from '@/modules/admin/SharedRecords'
import { loadStandards } from '@/stores'
import EditorDialog from './EditorDialog.vue'
import SharedList from './SharedList.vue'

/** Sizes of hardware sold in shops, among which the analysis picks, and what each one holds. */
const records = new SharedRecords<HardwareSpec, HardwareSpecInput>(api.shared.hardwareSpecs, loadStandards)
const loader = useLoader(records.load.bind(records))
const { items, busy } = records

const USES: Record<HardwareUse, string> = {
  general: 'Uso geral',
  chipboard: 'Chipboard, para madeira',
  long: 'Longo, através das peças',
  metal_to_wood: 'Do metal para a madeira',
  self_drilling: 'Autobrocante, para metal',
  gas_strut: 'Pistão a gás',
  folding_stay: 'Articulador de tampa',
}

const FIGURES: Array<{ key: Exclude<keyof HardwareSpecInput, 'kind' | 'use'>, label: string, suffix: string }> = [
  { key: 'diameter_mm', label: 'Diâmetro', suffix: 'mm' },
  { key: 'length_mm', label: 'Comprimento', suffix: 'mm' },
  { key: 'shear_n', label: 'Carga de lado', suffix: 'N' },
  { key: 'tension_n', label: 'Carga de arrancamento', suffix: 'N' },
  { key: 'force_n', label: 'Força do pistão', suffix: 'N' },
  { key: 'capacity_kg', label: 'Peso que aguenta', suffix: 'kg' },
]

const open = ref(false)
/** Null while it's a new one. */
const editing = shallowRef<HardwareSpec | null>(null)
const draft = ref<HardwareSpecInput>(blank())

function blank(): HardwareSpecInput {
  return { kind: 'screw', use: 'general', diameter_mm: null, length_mm: null, shear_n: null, tension_n: null, force_n: null, capacity_kg: null }
}

function inputOf({ id: _i, created_at: _c, updated_at: _u, ...input }: HardwareSpec): HardwareSpecInput {
  return input
}

function edit(spec: HardwareSpec | null, input: HardwareSpecInput) {
  editing.value = spec
  draft.value = input
  open.value = true
}

function titleOf({ kind, diameter_mm, length_mm }: HardwareSpec): string {
  const size = [diameter_mm, length_mm].filter((v): v is number => v !== null).map(v => formatNumber(v, 1)).join(' × ')

  return size ? `${hardwareKindLabels[kind]} ${size} mm` : hardwareKindLabels[kind]
}

function detailOf(spec: HardwareSpec): string {
  const holds = FIGURES.slice(2).filter(f => spec[f.key] !== null).map(f => `${f.label.toLowerCase()}: ${formatNumber(spec[f.key]!, 1)} ${f.suffix}`)

  return [USES[spec.use], ...holds].join(' · ')
}

async function save() {
  if (await records.save(editing.value, draft.value))
    open.value = false
}
</script>

<template>
  <LoadGate :loader="loader">
    <SharedList
      :records="items"
      :title-of="titleOf"
      :detail-of="detailOf"
      add-label="Nova medida"
      :busy="busy"
      @add="edit(null, blank())"
      @edit="spec => edit(spec, inputOf(spec))"
      @copy="spec => edit(null, inputOf(spec))"
      @remove="spec => records.discard(spec)"
    >
      <template #icon="{ record }">
        <component :is="optionOf(HARDWARE_KIND_OPTIONS, record.kind)?.icon" class="text-muted-foreground size-4 shrink-0" />
      </template>
    </SharedList>

    <EditorDialog v-model:open="open" :title="editing ? `Editar ${titleOf(editing)}` : 'Nova medida de ferragem'" :can-save="!busy" @save="save">
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="grid gap-1.5">
          <Label class="text-muted-foreground text-xs">Ferragem</Label>
          <OptionPicker :model-value="draft.kind" :options="HARDWARE_KIND_OPTIONS" title="Que ferragem é" @update:model-value="value => value && (draft = { ...draft, kind: value as HardwareKind })" />
        </div>
        <div class="grid gap-1.5">
          <Label class="text-muted-foreground text-xs">Para que serve</Label>
          <Select v-model="draft.use">
            <SelectTrigger class="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="(label, value) in USES" :key="value" :value="value">
                {{ label }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <NumberField v-for="figure in FIGURES" :key="figure.key" v-model="draft[figure.key]" :label="figure.label" :suffix="figure.suffix" nullable placeholder="não se aplica" :min="0" :step="0.1" />
      </div>
      <p class="text-muted-foreground text-xs">
        As cargas já são as seguras, com a margem de segurança descontada.
      </p>
    </EditorDialog>
  </LoadGate>
</template>
