<script setup lang="ts">
import type { LoadProfile } from '@/types'
import NumberField from '@/components/NumberField.vue'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { LOAD_PROFILE_OPTIONS } from '@/lib/options'
import { useSettingsForm } from '../useSettingsForm'

const { form } = useSettingsForm()

const LOAD_FIELDS: Record<LoadProfile, 'light_load_kg_m2' | 'medium_load_kg_m2' | 'heavy_load_kg_m2'> = {
  light: 'light_load_kg_m2',
  medium: 'medium_load_kg_m2',
  heavy: 'heavy_load_kg_m2',
}
</script>

<template>
  <div class="space-y-6">
    <Card>
      <CardHeader>
        <CardTitle>Folgas de portas e gavetas</CardTitle>
        <CardDescription>
          Usadas ao adicionar portas e gavetas, no gerador, no assistente e na análise, que avisa quando uma porta fica justa.
        </CardDescription>
      </CardHeader>
      <CardContent class="grid gap-4 sm:grid-cols-3">
        <NumberField
          v-model="form.door_gap_mm"
          label="Entre portas e frentes"
          suffix="mm"
          :min="0"
          :max="20"
          :step="0.5"
          data-testid="door-gap"
        />
        <NumberField
          v-model="form.edge_gap_mm"
          label="Na borda do móvel"
          suffix="mm"
          :min="0"
          :max="20"
          :step="0.5"
          data-testid="edge-gap"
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
          v-model="form[LOAD_FIELDS[option.value]]"
          :label="option.hint ?? option.label"
          suffix="kg/m²"
          :min="1"
          :max="1000"
          :data-testid="`load-${option.value}`"
        />
      </CardContent>
    </Card>
  </div>
</template>
