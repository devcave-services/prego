<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { Search } from '@lucide/vue'
import { Input } from '@/components/ui/input'

/** The text a list is searched with. Attributes go to the field. */
defineOptions({ inheritAttrs: false })
const { compact = false } = defineProps<{ compact?: boolean, class?: HTMLAttributes['class'] }>()
const query = defineModel<string>({ required: true })
</script>

<template>
  <div class="relative" :class="$props.class">
    <Search class="text-muted-foreground pointer-events-none absolute top-1/2 -translate-y-1/2" :class="compact ? 'left-2.5 size-3.5' : 'left-3 size-4'" />
    <Input v-model="query" v-bind="$attrs" :class="compact ? 'h-8 pl-8 text-sm' : 'pl-9'" />
  </div>
</template>
