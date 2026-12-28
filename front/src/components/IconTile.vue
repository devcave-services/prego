<script setup lang="ts">
import type { Component } from 'vue'
import { cva } from 'class-variance-authority'

/** An icon on a rounded square in one of the three colours of the brand. */
export type Tone = 'primary' | 'secondary' | 'tertiary'

withDefaults(defineProps<{
  icon: Component
  tone?: Tone
  size?: 'sm' | 'default' | 'lg'
}>(), { tone: 'primary', size: 'default' })

const tile = cva('grid shrink-0 place-items-center', {
  variants: {
    tone: {
      primary: 'bg-brand-primary text-cream',
      secondary: 'bg-brand-secondary text-brand-dark',
      tertiary: 'bg-brand-tertiary text-cream',
    },
    size: {
      sm: 'size-8 rounded-sm [&_svg]:size-4',
      default: 'size-10 rounded-md [&_svg]:size-5',
      lg: 'size-13 rounded-lg [&_svg]:size-6',
    },
  },
})
</script>

<template>
  <span :class="tile({ tone, size })" aria-hidden="true">
    <component :is="icon" />
  </span>
</template>
