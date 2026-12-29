<script setup lang="ts">
import { useId } from 'vue'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

defineProps<{
  label: string
  type?: string
  autocomplete?: string
  error?: string
  readonly?: boolean
}>()

const model = defineModel<string>({ required: true })
const id = useId()
</script>

<template>
  <div class="grid gap-2">
    <div class="flex items-baseline justify-between gap-2">
      <Label :for="id">{{ label }}</Label>
      <slot name="hint" />
    </div>
    <Input
      :id="id"
      v-model="model"
      :type="type ?? 'text'"
      :autocomplete="autocomplete"
      :readonly="readonly"
      :aria-invalid="error ? true : undefined"
      :aria-describedby="error ? `${id}-error` : undefined"
    />
    <p v-if="error" :id="`${id}-error`" class="text-destructive text-sm">
      {{ error }}
    </p>
  </div>
</template>
