<script setup lang="ts">
import { CircleAlert, Info, Lightbulb, TriangleAlert } from '@lucide/vue'

/**
 * One problem found by an analysis (of a furniture or a floor plan): what it
 * is, why, and how to fix it. Links to the parts or furniture involved go in
 * the default slot.
 */
defineProps<{
  level: 'error' | 'warning' | 'info'
  title: string
  message: string
  /** A number or formula behind the verdict. */
  metric?: string
  hint?: string
}>()

const tones = {
  error: { icon: CircleAlert, class: 'border-destructive/30 bg-destructive/5', iconClass: 'text-destructive' },
  warning: { icon: TriangleAlert, class: 'border-amber-500/30 bg-amber-500/5', iconClass: 'text-amber-500' },
  info: { icon: Info, class: 'border-border bg-muted/30', iconClass: 'text-primary' },
}
</script>

<template>
  <li class="rounded-lg border px-3.5 py-2.5" :class="tones[level].class">
    <div class="flex gap-2">
      <component :is="tones[level].icon" class="mt-0.5 size-4 shrink-0" :class="tones[level].iconClass" />
      <div class="min-w-0 flex-1 space-y-1.5">
        <p class="text-sm font-medium">
          {{ title }}
        </p>
        <p class="text-muted-foreground text-xs">
          {{ message }}
        </p>
        <p v-if="metric" class="bg-card/70 inline-block rounded-md px-2 py-0.5 font-mono text-[11px]">
          {{ metric }}
        </p>
        <p v-if="hint" class="flex gap-1.5 text-xs">
          <Lightbulb class="mt-px size-3.5 shrink-0 text-amber-500" />
          <span>{{ hint }}</span>
        </p>
        <div v-if="$slots.default" class="flex flex-wrap gap-1">
          <slot />
        </div>
      </div>
    </div>
  </li>
</template>
