<script setup lang="ts">
import type { Component } from 'vue'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/**
 * An icon of the bars over the 3D views, with its name and key in the tooltip.
 * The slot replaces the name there. Without `pressed` it's an action, not a switch.
 */
defineOptions({ inheritAttrs: false })
withDefaults(defineProps<{
  icon: Component
  label: string
  shortcut?: string
  pressed?: boolean
}>(), { pressed: undefined })
</script>

<template>
  <Tooltip>
    <TooltipTrigger as-child>
      <Button
        size="icon-sm"
        :variant="pressed ? 'selected' : 'ghost'"
        :aria-label="label"
        :aria-pressed="pressed"
        :class="{ 'text-muted-foreground': pressed === false }"
        v-bind="$attrs"
      >
        <component :is="icon" />
      </Button>
    </TooltipTrigger>
    <TooltipContent class="max-w-60">
      <slot>{{ label }}</slot> <kbd v-if="shortcut" class="ml-1 opacity-70">{{ shortcut }}</kbd>
      <slot name="hint" />
    </TooltipContent>
  </Tooltip>
</template>
