<script setup lang="ts">
import type { Component } from 'vue'
import { ChevronRight } from '@lucide/vue'
import { useStorage } from '@vueuse/core'
import { CollapsibleContent, CollapsibleRoot, CollapsibleTrigger } from 'reka-ui'

/** A titled, collapsible block of the inspector; remembers whether it was open. */
const props = withDefaults(defineProps<{
  /** Key under which the open/closed state is remembered. */
  id: string
  title: string
  icon?: Component
  /** Short text on the right of the title (a count, a value). */
  summary?: string
  defaultOpen?: boolean
}>(), {
  defaultOpen: true,
})

const open = useStorage(`designeron:section:${props.id}`, props.defaultOpen)
</script>

<template>
  <CollapsibleRoot v-model:open="open" class="border-b last:border-b-0" :data-testid="`section-${id}`">
    <div class="flex items-center gap-1 pr-2">
      <CollapsibleTrigger class="hover:bg-muted/50 focus-visible:ring-ring/50 group flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-left outline-none focus-visible:ring-2">
        <ChevronRight class="text-muted-foreground size-3.5 shrink-0 transition-transform group-data-[state=open]:rotate-90" />
        <component :is="icon" v-if="icon" class="text-muted-foreground size-4 shrink-0" />
        <span class="truncate text-xs font-semibold ">{{ title }}</span>
        <span v-if="summary" class="text-muted-foreground ml-auto truncate text-xs normal-case">{{ summary }}</span>
      </CollapsibleTrigger>
      <slot name="actions" />
    </div>
    <CollapsibleContent class="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
      <div class="grid gap-3 px-3 pt-0.5 pb-4">
        <slot />
      </div>
    </CollapsibleContent>
  </CollapsibleRoot>
</template>
