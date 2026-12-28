<script setup lang="ts">
/** A label above a control, with an optional hint below; the inspector's basic row. */
defineProps<{
  label: string
  hint?: string
  for?: string
}>()
</script>

<template>
  <div class="grid gap-1.5">
    <label :for="$props.for" class="text-muted-foreground text-xs">{{ label }}</label>
    <slot />
    <p v-if="hint" class="text-muted-foreground text-[11px] leading-snug">
      {{ hint }}
    </p>
  </div>
</template>
