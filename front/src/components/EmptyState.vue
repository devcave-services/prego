<script setup lang="ts">
import { NailIcon } from '@/components/icons/nail'

/** In place of a list that has nothing yet. The text goes in the slot, and what to do about it in `actions`. */
</script>

<template>
  <div class="text-muted-foreground bg-card/50 grid justify-items-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center text-sm">
    <NailIcon class="text-primary size-8" />
    <div class="max-w-md text-pretty">
      <slot />
    </div>
    <div v-if="$slots.actions" class="flex flex-wrap justify-center gap-2">
      <slot name="actions" />
    </div>
  </div>
</template>
