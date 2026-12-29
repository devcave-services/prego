<script setup lang="ts">
import type { OversizePolicy } from '@/types'
import NumberField from '@/components/NumberField.vue'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import CurrencyPicker from '../components/CurrencyPicker.vue'
import { useSettingsForm } from '../useSettingsForm'

const { form } = useSettingsForm()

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
</script>

<template>
  <div class="space-y-6">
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
        <CardTitle>Perda, serra e moeda</CardTitle>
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
  </div>
</template>
