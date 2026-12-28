<script setup lang="ts">
import { CircleAlert, CircleCheck, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'

/** The verdict at the top of an analysis: blocked by errors, fine with warnings, or all clear. */
const props = defineProps<{
  errors: number
  warnings: number
  /** Texts per verdict; `{n}` becomes the count. */
  texts: Record<'error' | 'warning' | 'ok', { title: string, text: string }>
}>()

const status = computed(() => {
  const fill = (s: string, n: number) => s.replaceAll('{n}', String(n))
  if (props.errors)
    return { tone: 'border-destructive/40 bg-destructive/10 text-destructive', icon: CircleAlert, title: fill(props.texts.error.title, props.errors), text: fill(props.texts.error.text, props.errors) }
  if (props.warnings)
    return { tone: 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300', icon: TriangleAlert, title: fill(props.texts.warning.title, props.warnings), text: fill(props.texts.warning.text, props.warnings) }

  return { tone: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300', icon: CircleCheck, ...props.texts.ok }
})
</script>

<template>
  <div class="flex gap-3 rounded-lg border px-3.5 py-2.5" :class="status.tone" data-testid="analysis-status">
    <component :is="status.icon" class="mt-0.5 size-5 shrink-0" />
    <div>
      <p class="text-sm font-semibold">
        {{ status.title }}
      </p>
      <p class="text-xs opacity-80">
        {{ status.text }}
      </p>
    </div>
  </div>
</template>
