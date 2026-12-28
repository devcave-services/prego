<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const props = withDefaults(defineProps<{
  label?: string
  suffix?: string
  min?: number
  max?: number
  step?: number
  nullable?: boolean
  placeholder?: string
  error?: string
}>(), {
  step: 1,
})

const model = defineModel<number | null>({ required: true })

const id = useId()
const text = ref(format(model.value))

watch(model, (value) => {
  if (parse(text.value) !== value)
    text.value = format(value)
})

// The step is for the arrows; a value between two steps would make the browser refuse to submit the form.
const inputStep = computed(() => {
  const steps = ((model.value ?? 0) - (props.min ?? 0)) / props.step
  return Math.abs(steps - Math.round(steps)) < 1e-6 ? props.step : 'any'
})

function onInput(value: string | number) {
  text.value = String(value)
  const parsed = parse(text.value)

  if (parsed !== undefined)
    model.value = parsed
}

function onBlur() {
  if (parse(text.value) === undefined)
    text.value = format(model.value)
}

/** `undefined` means "not a valid value yet" (e.g. while typing "-"). */
function parse(value: string): number | null | undefined {
  if (value.trim() === '')
    return props.nullable ? null : undefined

  const n = Number(value.replace(',', '.'))

  return Number.isFinite(n) ? n : undefined
}

function format(value: number | null): string {
  return value == null ? '' : String(value)
}
</script>

<template>
  <div class="grid gap-1.5">
    <Label v-if="label" :for="id" class="text-muted-foreground text-xs">{{ label }}</Label>
    <div class="relative">
      <Input
        :id="id"
        :model-value="text"
        type="number"
        inputmode="decimal"
        :min="min"
        :max="max"
        :step="inputStep"
        :placeholder="placeholder"
        :aria-invalid="error ? true : undefined"
        :class="suffix ? 'pr-10' : undefined"
        @update:model-value="onInput"
        @blur="onBlur"
      />
      <span v-if="suffix" class="text-muted-foreground pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs">
        {{ suffix }}
      </span>
    </div>
    <p v-if="error" class="text-destructive text-xs">
      {{ error }}
    </p>
  </div>
</template>
