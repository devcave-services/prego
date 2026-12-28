<script setup lang="ts">
import type { ApiError } from '@/api'
import type { HardwareKind, Material, MaterialInput, MaterialKind, SectionShape } from '@/types'
import type { MaterialErrors } from '@/modules/materials/MaterialDraft'
import { Loader2 } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import OptionPicker from '@/components/editor/OptionPicker.vue'
import NumberField from '@/components/NumberField.vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { currencySymbol } from '@/lib/currency'
import { materialUnitLabels } from '@/lib/format'
import { HARDWARE_KIND_OPTIONS, MATERIAL_KIND_OPTIONS, materialFamilyOptions, SECTION_OPTIONS } from '@/lib/options'
import TextureFields from '@/modules/materials/components/TextureFields.vue'
import { MaterialDraft } from '@/modules/materials/MaterialDraft'

/** Registers a material or changes one. What it asks for depends on the kind. */
const props = defineProps<{
  material: Material | null
  /** Saves through the API; resolves with the validation error when it fails. */
  submit: (input: MaterialInput) => Promise<ApiError | null>
  /** ISO code of the workshop's currency, shown beside the price. */
  currency: string
  /** Finish materials a sheet's edge tape can be bought as. */
  finishes: Material[]
}>()

const open = defineModel<boolean>('open', { required: true })

const NO_TAPE = 'none'
const TUBES: SectionShape[] = ['square', 'rectangular', 'round']

const draft = new MaterialDraft()
const form = draft.input
const errors = ref<MaterialErrors>({})
const saving = ref(false)

const symbol = computed(() => currencySymbol(props.currency))
const sectionOptions = computed(() => SECTION_OPTIONS.filter(o => TUBES.includes(o.value) === (form.kind === 'tube')))
const placeholder = computed(() => (draft.isBar ? 'Metalon 30 × 30 chapa 18' : draft.isHardware ? 'Parafuso chipboard 4 × 40' : 'MDF Branco TX 15 mm'))
const usesOf = computed(() => (draft.isHardware ? 'Informe como a ferragem é vendida, para o orçamento saber quantas embalagens comprar.' : 'Informe o tamanho de uma peça de estoque (chapa, tábua, barra de tubo…) para que os orçamentos, alertas de tamanho e cálculos funcionem.'))

watch(open, (isOpen) => {
  if (!isOpen)
    return
  draft.start(props.material)
  errors.value = {}
})

async function onSubmit() {
  errors.value = draft.errors()
  if (Object.keys(errors.value).length)
    return

  saving.value = true
  const error = await props.submit(draft.toInput())
  saving.value = false

  if (error)
    errors.value = Object.fromEntries(Object.entries(error.errors).map(([field, messages]) => [field.split('.')[0], messages[0]]))
  else
    open.value = false
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{{ material ? 'Editar material' : 'Novo material' }}</DialogTitle>
        <DialogDescription>
          {{ usesOf }}
        </DialogDescription>
      </DialogHeader>

      <form id="material-form" class="grid max-h-[70vh] gap-4 overflow-y-auto px-0.5" @submit.prevent="onSubmit">
        <div class="grid gap-1.5">
          <Label>Tipo</Label>
          <IconToggleGroup :model-value="form.kind" :options="MATERIAL_KIND_OPTIONS" labels="below" label="Tipo do material" data-testid="material-kind" @update:model-value="value => value && draft.setKind(value as MaterialKind)" />
        </div>

        <div class="grid gap-4 sm:grid-cols-[1fr_14rem]">
          <div class="grid gap-1.5">
            <Label for="material-name">Nome</Label>
            <Input id="material-name" v-model="form.name" :placeholder="placeholder" :aria-invalid="errors.name ? true : undefined" />
            <p v-if="errors.name" class="text-destructive text-xs">
              {{ errors.name }}
            </p>
          </div>
          <div v-if="draft.isCut" class="grid content-start gap-1.5" data-testid="material-family">
            <Label>Material</Label>
            <OptionPicker
              v-model="form.family"
              :options="materialFamilyOptions()"
              title="Do que é feito"
              description="Define densidade, rigidez e resistência usadas nos cálculos, e como as peças são unidas (solda só em metal)."
            />
            <p v-if="errors.family" class="text-destructive text-xs">
              {{ errors.family }}
            </p>
          </div>
          <div v-else-if="draft.isHardware" class="grid content-start gap-1.5" data-testid="hardware-kind">
            <Label>Ferragem</Label>
            <OptionPicker
              :model-value="form.hardware_kind"
              :options="HARDWARE_KIND_OPTIONS"
              title="Que ferragem é"
              description="É por aqui que o orçamento e a lista de compras encontram esta ferragem."
              @update:model-value="value => draft.setHardwareKind(value as HardwareKind | null)"
            />
            <p v-if="errors.hardware_kind" class="text-destructive text-xs">
              {{ errors.hardware_kind }}
            </p>
          </div>
        </div>

        <div v-if="draft.isBar" class="grid gap-1.5">
          <Label>Seção</Label>
          <IconToggleGroup :model-value="form.section" :options="sectionOptions" labels="below" label="Seção" data-testid="material-section" @update:model-value="value => draft.setSection(value as SectionShape | null)" />
          <p v-if="errors.section" class="text-destructive text-xs">
            {{ errors.section }}
          </p>
        </div>

        <div v-if="draft.isBar" class="grid gap-4" :class="draft.hasSecondSide ? 'sm:grid-cols-4' : 'sm:grid-cols-3'">
          <NumberField v-model="form.length_mm" label="Barra" suffix="mm" nullable :min="0" :error="errors.length_mm" />
          <NumberField v-model="form.width_mm" :label="form.section === 'round' ? 'Diâmetro' : form.section === 'angle' ? 'Aba' : 'Largura'" suffix="mm" nullable :min="0" :step="0.1" :error="errors.width_mm" />
          <NumberField v-if="draft.hasSecondSide" v-model="form.section_height_mm" label="Altura" suffix="mm" nullable :min="0" :step="0.1" placeholder="= largura" :error="errors.section_height_mm" />
          <NumberField v-model="form.thickness_mm" :label="form.kind === 'tube' ? 'Parede' : 'Espessura'" suffix="mm" nullable :min="0" :step="0.05" :error="errors.thickness_mm" />
        </div>
        <div v-else-if="draft.isHardware" class="grid items-end gap-4 sm:grid-cols-4">
          <NumberField v-if="draft.hasDiameter" v-model="form.diameter_mm" label="Diâmetro" suffix="mm" nullable :min="0.5" :max="50" :step="0.1" :error="errors.diameter_mm" />
          <NumberField v-model="form.length_mm" label="Comprimento" suffix="mm" nullable :min="1" :error="errors.length_mm" />
          <NumberField :model-value="form.pack_quantity" label="Vêm na embalagem" suffix="un." :min="1" :error="errors.pack_quantity" data-testid="pack-quantity" @update:model-value="value => form.pack_quantity = Math.round(value ?? 1)" />
          <NumberField v-if="draft.hasCapacity" v-model="form.capacity_kg" label="Aguenta" suffix="kg" nullable placeholder="usual" :min="0.1" :step="0.5" :error="errors.capacity_kg" />
          <p class="text-muted-foreground -mt-2 text-xs sm:col-span-4">
            {{ form.hardware_kind === 'slide' ? 'Se o preço é do par de corrediças, vêm 2 na embalagem.' : 'Se o preço é do cento, vêm 100 na embalagem.' }}
          </p>
        </div>
        <div v-else class="grid gap-4 sm:grid-cols-3">
          <NumberField v-model="form.length_mm" label="Comprimento" suffix="mm" nullable :min="0" :error="errors.length_mm" />
          <NumberField v-model="form.width_mm" label="Largura" suffix="mm" nullable :min="0" :error="errors.width_mm" />
          <NumberField v-model="form.thickness_mm" label="Espessura" suffix="mm" nullable :min="0" :step="0.1" :error="errors.thickness_mm" />
        </div>
        <p v-if="draft.weight" class="text-muted-foreground -mt-2 text-xs" data-testid="material-preview">
          {{ draft.weight }}
        </p>

        <div v-if="draft.takesTape" class="grid gap-x-4 gap-y-1.5 sm:grid-cols-[1fr_2fr]" data-testid="edge-band">
          <NumberField v-model="form.edge_band_mm" label="Fita de borda (espessura)" suffix="mm" nullable placeholder="sem fita" :min="0.1" :max="5" :step="0.05" :error="errors.edge_band_mm" />
          <div class="grid content-start gap-1.5">
            <Label class="text-muted-foreground text-xs">Fita usada (para o custo)</Label>
            <Select :model-value="form.edge_band_material_id === null ? NO_TAPE : String(form.edge_band_material_id)" @update:model-value="value => draft.setTape(finishes.find(m => String(m.id) === value) ?? null)">
              <SelectTrigger class="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem :value="NO_TAPE">
                  Não informada
                </SelectItem>
                <SelectItem v-for="m in finishes" :key="m.id" :value="String(m.id)">
                  {{ m.name }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <p class="text-muted-foreground text-xs sm:col-span-2">
            As medidas das peças são as finais, com a fita. O plano de corte desconta a espessura em cada borda com fita.
          </p>
        </div>

        <div class="grid gap-4 sm:grid-cols-4">
          <div class="grid gap-1.5">
            <Label>Compra por</Label>
            <Select v-model="form.unit">
              <SelectTrigger class="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="(label, unit) in materialUnitLabels" :key="unit" :value="unit">
                  {{ label }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="grid gap-1.5">
            <Label for="material-price">Preço</Label>
            <div class="relative">
              <span class="text-muted-foreground pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-xs" data-testid="price-symbol">{{ symbol }}</span>
              <Input id="material-price" v-model="form.unit_price" inputmode="decimal" placeholder="0,00" :style="{ paddingLeft: `${1 + symbol.length * 0.5}rem` }" :aria-invalid="errors.unit_price ? true : undefined" />
            </div>
            <p v-if="errors.unit_price" class="text-destructive text-xs">
              {{ errors.unit_price }}
            </p>
          </div>
          <NumberField :model-value="form.stock_quantity" label="Em estoque" :min="0" :error="errors.stock_quantity" @update:model-value="value => form.stock_quantity = value ?? 0" />
          <div class="grid gap-1.5">
            <Label for="material-color">Cor</Label>
            <div class="flex items-center gap-2">
              <input id="material-color" v-model="form.color" type="color" class="border-input h-8 w-10 shrink-0 cursor-pointer rounded-lg border bg-transparent p-0.5">
              <Input v-model="form.color" class="font-mono" :aria-invalid="errors.color ? true : undefined" />
            </div>
          </div>
        </div>

        <TextureFields v-model="form.texture" v-model:color="form.color" :sample="draft.sample" :error="errors.texture" />

        <div class="grid gap-1.5">
          <Label for="material-notes">Observações</Label>
          <Textarea id="material-notes" :model-value="form.notes ?? ''" rows="2" placeholder="Fornecedor, acabamento, cor…" @update:model-value="value => form.notes = String(value)" />
        </div>
      </form>

      <DialogFooter>
        <Button variant="outline" @click="open = false">
          Cancelar
        </Button>
        <Button type="submit" form="material-form" :disabled="saving">
          <Loader2 v-if="saving" class="animate-spin" /> Salvar
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
