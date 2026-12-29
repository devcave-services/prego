<script setup lang="ts" generic="T extends number | null">
import type { Ref } from 'vue'
import { computed, nextTick, ref, useId, watch } from 'vue'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { clamp } from '@/lib/numbers'

/**
 * A number typed by hand. It counts when the field is left (or on Enter and the
 * arrows), never digit by digit: "4200" goes by "4" on the way. What is out of
 * `min` and `max` becomes the nearest limit.
 */
const props = withDefaults(defineProps<{
  label?: string
  suffix?: string
  min?: number
  max?: number
  step?: number
  /** Decimal places kept; all of them by default. */
  decimals?: number
  /** Whether a blank field means null, instead of going back to what it was. */
  nullable?: boolean
  placeholder?: string
  error?: string
}>(), {
  step: 1,
})

const model = defineModel<T>({ required: true }) as Ref<number | null>

const id = useId()
const text = ref(format(model.value))

watch(model, (value) => { text.value = format(value) })

// The step is for the arrows; a value between two steps would make the browser refuse to submit the form.
const inputStep = computed(() => {
  const steps = ((model.value ?? 0) - (props.min ?? 0)) / props.step
  return Math.abs(steps - Math.round(steps)) < 1e-6 ? props.step : 'any'
})

async function commit() {
  const value = parse(text.value)
  if (value !== undefined)
    model.value = value

  // Whoever has the number may have refused or adjusted it...
  await nextTick()
  text.value = format(model.value)
}

/** `undefined` for what isn't a number. */
function parse(value: string): number | null | undefined {
  if (value.trim() === '')
    return props.nullable ? null : undefined

  const typed = Number(value.replace(',', '.'))
  if (!Number.isFinite(typed))
    return undefined

  const rounded = props.decimals === undefined ? typed : Number(typed.toFixed(props.decimals))

  return clamp(rounded, props.min ?? -Infinity, props.max ?? Infinity)
}

function format(value: number | null): string {
  return value == null ? '' : String(value)
}
</script>

<template>
  <div class="grid gap-1.5">
    <Label v-if="label" :for="id" class="text-muted-foreground text-xs">{{ label }}</Label>
    <!-- The browser's arrows go where the unit is: in the middle of a narrow field, a click to type would change the number. -->
    <div class="group/number relative">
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
        :class="suffix ? 'pr-10 [&::-webkit-inner-spin-button]:-mr-8' : undefined"
        @update:model-value="value => text = String(value)"
        @change="commit"
      />
      <span v-if="suffix" class="text-muted-foreground pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs group-focus-within/number:invisible group-hover/number:invisible">
        {{ suffix }}
      </span>
    </div>
    <p v-if="error" class="text-destructive text-xs">
      {{ error }}
    </p>
  </div>
</template>
