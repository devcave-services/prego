<script setup lang="ts">
import type { Component } from 'vue'
import type { Tone } from '@/components/IconTile.vue'
import IconTile from '@/components/IconTile.vue'

defineProps<{
  title: string
  description?: string
  icon?: Component
  tone?: Tone
}>()
</script>

<template>
  <div class="flex flex-wrap items-center justify-between gap-4">
    <div class="flex min-w-60 flex-1 items-center gap-4">
      <IconTile v-if="icon" :icon="icon" :tone="tone" size="lg" class="max-sm:hidden" />
      <div class="min-w-0 space-y-0.5">
        <h1 class="text-3xl leading-tight font-bold tracking-tight">
          {{ title }}
        </h1>
        <p v-if="description" class="text-muted-foreground max-w-2xl text-sm text-pretty">
          {{ description }}
        </p>
      </div>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <slot name="actions" />
    </div>
  </div>
</template>
