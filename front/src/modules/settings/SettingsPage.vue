<script setup lang="ts">
import type { LoadProfile, OversizePolicy, Settings } from '@/types'
import { Loader2, PackagePlus, Settings as SettingsIcon } from '@lucide/vue'
import { watchDebounced } from '@vueuse/core'
import { reactive, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import RoomTypeList from '@/components/catalog/RoomTypeList.vue'
import NumberField from '@/components/NumberField.vue'
import PageHeader from '@/components/PageHeader.vue'
import CurrencyPicker from '@/modules/settings/components/CurrencyPicker.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useTheme } from '@/composables/useTheme'
import { LOAD_PROFILE_OPTIONS, THEME_OPTIONS } from '@/lib/options'
import { addSampleData, useRoomTypesStore, useSettingsStore } from '@/stores'

/** Rules and preferences of the company, besides the theme, which is of the browser. */
const settingsStore = useSettingsStore()
const roomTypes = useRoomTypesStore()
const { preference } = useTheme()

/** Edited locally and saved a moment after the last change. */
const form = reactive<Settings>({ ...settingsStore.settings })
const LOAD_FIELDS: Record<LoadProfile, 'light_load_kg_m2' | 'medium_load_kg_m2' | 'heavy_load_kg_m2'> = {
  light: 'light_load_kg_m2',
  medium: 'medium_load_kg_m2',
  heavy: 'heavy_load_kg_m2',
}
const saving = ref(false)
const addingSamples = ref(false)

watch(() => settingsStore.settings, settings => Object.assign(form, settings))

watchDebounced(form, async () => {
  if (JSON.stringify(form) === JSON.stringify(settingsStore.settings))
    return

  saving.value = true
  try {
    await settingsStore.update({ ...form })
  }
  catch (error) {
    toast.error('Não foi possível salvar as configurações.', { description: ApiError.from(error).describe() })
  }
  finally {
    saving.value = false
  }
}, { debounce: 500, deep: true })

const policies: Array<{ value: OversizePolicy, title: string, description: string }> = [
  {
    value: 'alert',
    title: 'Exibir alerta',
    description: 'A peça fica marcada em vermelho e o orçamento mostra um aviso, com a opção de dividi-la.',
  },
  {
    value: 'add_piece',
    title: 'Adicionar nova peça automaticamente',
    description: 'O orçamento soma as chapas/tábuas extras necessárias para compor a peça com emenda.',
  },
]

async function addSamples() {
  addingSamples.value = true
  try {
    const created = await addSampleData()
    toast.success('Dados de exemplo adicionados.', {
      description: `${created.materials} materiais, ${created.furniture} móveis, ${created.part_templates} peças para a paleta e ${created.houses} planta.`,
    })
  }
  catch (error) {
    toast.error('Não foi possível adicionar os exemplos.', { description: ApiError.from(error).describe() })
  }
  finally {
    addingSamples.value = false
  }
}
</script>

<template>
  <div class="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
    <PageHeader title="Configurações" :icon="SettingsIcon" tone="primary" description="Regras usadas nos orçamentos e alertas dos móveis. Valem para todos da empresa.">
      <template #actions>
        <span v-if="saving" class="text-muted-foreground flex items-center gap-1.5 text-xs">
          <Loader2 class="size-3 animate-spin" /> Salvando…
        </span>
      </template>
    </PageHeader>

    <Card>
      <CardHeader>
        <CardTitle>Peça maior que o material</CardTitle>
        <CardDescription>O que fazer quando uma peça não cabe numa chapa ou tábua do estoque.</CardDescription>
      </CardHeader>
      <CardContent>
        <RadioGroup
          :model-value="form.oversize_policy"
          class="grid gap-3"
          @update:model-value="value => form.oversize_policy = value as OversizePolicy"
        >
          <Label
            v-for="policy in policies"
            :key="policy.value"
            :for="`policy-${policy.value}`"
            class="has-data-[state=checked]:border-primary has-data-[state=checked]:bg-selected flex cursor-pointer items-start gap-3 rounded-lg border p-4 font-normal"
          >
            <RadioGroupItem :id="`policy-${policy.value}`" :value="policy.value" class="mt-0.5" />
            <span class="grid gap-1">
              <span class="font-medium">{{ policy.title }}</span>
              <span class="text-muted-foreground text-xs">{{ policy.description }}</span>
            </span>
          </Label>
        </RadioGroup>
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>Corte e orçamento</CardTitle>
      </CardHeader>
      <CardContent class="grid gap-4 sm:grid-cols-3">
        <NumberField
          :model-value="form.waste_percentage"
          label="Perda de corte"
          suffix="%"
          :min="0"
          :max="100"
          @update:model-value="value => form.waste_percentage = Math.min(100, Math.max(0, value ?? 0))"
        />
        <NumberField
          :model-value="form.saw_kerf_mm"
          label="Espessura da serra"
          suffix="mm"
          :min="0"
          :step="0.5"
          @update:model-value="value => form.saw_kerf_mm = Math.min(20, Math.max(0, value ?? 0))"
        />
        <div class="grid gap-1.5">
          <Label class="text-muted-foreground text-xs">Moeda</Label>
          <CurrencyPicker v-model="form.currency" />
        </div>
        <p class="text-muted-foreground text-xs sm:col-span-3">
          A moeda só muda como os valores aparecem (preços, orçamentos, BOM e CSV): os preços cadastrados não são convertidos.
        </p>
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>Folgas de portas e gavetas</CardTitle>
        <CardDescription>
          Usadas ao adicionar portas e gavetas, no gerador, no assistente e na análise, que avisa quando uma porta fica justa.
        </CardDescription>
      </CardHeader>
      <CardContent class="grid gap-4 sm:grid-cols-3">
        <NumberField
          :model-value="form.door_gap_mm"
          label="Entre portas e frentes"
          suffix="mm"
          :min="0"
          :max="20"
          :step="0.5"
          data-testid="door-gap"
          @update:model-value="value => form.door_gap_mm = Math.min(20, Math.max(0, value ?? 0))"
        />
        <NumberField
          :model-value="form.edge_gap_mm"
          label="Na borda do móvel"
          suffix="mm"
          :min="0"
          :max="20"
          :step="0.5"
          data-testid="edge-gap"
          @update:model-value="value => form.edge_gap_mm = Math.min(20, Math.max(0, value ?? 0))"
        />
        <p class="text-muted-foreground text-xs sm:col-span-3">
          A folga da corrediça é de cada gaveta: defina em "Folga mínima horizontal", na peça da paleta ou no Movimento da gaveta (padrão 12,7 mm).
        </p>
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>Carga nas prateleiras</CardTitle>
        <CardDescription>
          Quanto a análise considera sobre cada metro quadrado, conforme a carga escolhida no móvel.
        </CardDescription>
      </CardHeader>
      <CardContent class="grid gap-4 sm:grid-cols-3">
        <NumberField
          v-for="option in LOAD_PROFILE_OPTIONS"
          :key="option.value"
          :model-value="form[LOAD_FIELDS[option.value]]"
          :label="option.hint ?? option.label"
          suffix="kg/m²"
          :min="1"
          :max="1000"
          :data-testid="`load-${option.value}`"
          @update:model-value="value => form[LOAD_FIELDS[option.value]] = Math.min(1000, Math.max(1, value ?? 1))"
        />
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>Cômodos</CardTitle>
        <CardDescription>
          Por onde se filtram as peças e os módulos no designer.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <RoomTypeList :types="roomTypes.items" :create="roomTypes.create" :update="roomTypes.update" :remove="roomTypes.remove" />
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>Aparência</CardTitle>
        <CardDescription>Tema da interface e dos editores 3D, salvo neste navegador.</CardDescription>
      </CardHeader>
      <CardContent class="max-w-sm">
        <IconToggleGroup v-model="preference" :options="THEME_OPTIONS" labels label="Tema" />
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>Dados de exemplo</CardTitle>
        <CardDescription>
          Adiciona à empresa materiais (MDF, pinus, metalon, vidro), móveis de exemplo, peças para a paleta e uma planta com portas e janelas.
          Nada do que você já cadastrou é apagado.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="outline" :disabled="addingSamples" data-testid="add-samples" @click="addSamples">
          <Loader2 v-if="addingSamples" class="animate-spin" />
          <PackagePlus v-else /> Adicionar dados de exemplo
        </Button>
      </CardContent>
    </Card>
  </div>
</template>
