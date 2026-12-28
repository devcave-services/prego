<script setup lang="ts" generic="T extends string">
import type { Option } from '@/lib/options'
import { Check, Sparkles } from '@lucide/vue'
import { computed } from 'vue'

/**
 * Choices laid out as cards with icon, label and hint, grouped by `group`. The
 * body of `OptionPicker`'s dialog, and of other dialogs that pick one option.
 */
const props = defineProps<{
  options: Option<T>[]
  /** A first card that clears the choice (model becomes null), e.g. "Automático". */
  emptyLabel?: string
  emptyHint?: string
  /** Options shown but not pickable, with the reason as their hint. */
  disabledValues?: Partial<Record<T, string>>
  columns?: 2 | 3
}>()

const model = defineModel<T | null>({ required: true })
const emit = defineEmits<{ picked: [value: T | null] }>()

const groups = computed(() => {
  const map = new Map<string, Option<T>[]>()
  for (const option of props.options)
    map.set(option.group ?? '', [...(map.get(option.group ?? '') ?? []), option])

  return [...map]
})

function pick(value: T | null) {
  model.value = value
  emit('picked', value)
}
</script>

<template>
  <div class="grid gap-4">
    <button
      v-if="emptyLabel"
      type="button"
      data-testid="option-auto"
      class="hover:bg-muted/70 focus-visible:ring-ring/50 flex items-center gap-3 rounded-lg border border-dashed px-3 py-2 text-left outline-none focus-visible:ring-2"
      :class="model === null ? 'border-primary bg-selected' : ''"
      @click="pick(null)"
    >
      <Sparkles class="size-5 shrink-0" :class="model === null ? 'text-primary' : 'text-muted-foreground'" />
      <span class="min-w-0 flex-1">
        <span class="block text-sm font-medium">{{ emptyLabel }}</span>
        <span v-if="emptyHint" class="text-muted-foreground block text-xs">{{ emptyHint }}</span>
      </span>
      <Check v-if="model === null" class="text-primary size-4" />
    </button>

    <section v-for="[group, items] in groups" :key="group" class="grid gap-2">
      <h3 v-if="group" class="text-muted-foreground text-xs font-medium">
        {{ group }}
      </h3>
      <div class="grid grid-cols-2 gap-2" :class="columns === 2 ? '' : 'sm:grid-cols-3'">
        <button
          v-for="option in items"
          :key="option.value"
          type="button"
          :data-testid="`option-${option.value}`"
          :disabled="Boolean(disabledValues?.[option.value])"
          class="hover:bg-muted/70 focus-visible:ring-ring/50 relative flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent"
          :class="option.value === model ? 'border-primary bg-selected' : ''"
          @click="pick(option.value)"
        >
          <component :is="option.icon" class="size-5" :class="option.value === model ? 'text-primary' : 'text-muted-foreground'" />
          <span class="pr-5 text-sm leading-tight font-medium">{{ option.label }}</span>
          <span v-if="disabledValues?.[option.value] || option.hint" class="text-muted-foreground text-xs leading-snug">
            {{ disabledValues?.[option.value] ?? option.hint }}
          </span>
          <Check v-if="option.value === model" class="text-primary absolute top-2.5 right-2.5 size-4" />
        </button>
      </div>
    </section>
  </div>
</template>
