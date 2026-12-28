<script setup lang="ts" generic="T extends string">
import type { Option } from '@/lib/options'
import { cn } from 'cn'
import { ToggleGroupItem, ToggleGroupRoot } from 'reka-ui'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

/**
 * A few mutually exclusive choices as a row of icon buttons (segmented control).
 * Labels show in tooltips, or under the icons with `labels`.
 */
const props = withDefaults(defineProps<{
  options: Option<T>[]
  /** Show the label next to (or under) each icon, not only in the tooltip. */
  labels?: boolean | 'below'
  /** Lets the user click the active option again to clear it (model becomes null). */
  clearable?: boolean
  disabled?: boolean
  label?: string
}>(), {
  labels: false,
  clearable: false,
})

const model = defineModel<T | null>({ required: true })

function onUpdate(value: unknown) {
  if (typeof value === 'string' && value)
    model.value = value as T
  else if (props.clearable)
    model.value = null
}
</script>

<template>
  <TooltipProvider :delay-duration="250">
    <ToggleGroupRoot
      type="single"
      :model-value="model ?? undefined"
      :disabled="disabled"
      :aria-label="label"
      class="bg-muted inline-flex w-full rounded-lg p-1"
      @update:model-value="onUpdate"
    >
      <!-- TooltipTrigger (as-child) overwrites data-state with the tooltip's state, so the
           pressed look keys off aria-pressed, which only the toggle sets. Without a type the
           button would submit the form it is in. -->
      <Tooltip v-for="option in options" :key="option.value">
        <TooltipTrigger as-child>
          <ToggleGroupItem
            type="button"
            :value="option.value"
            :aria-label="option.label"
            :class="cn(
              'text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md px-1.5 text-xs font-medium outline-none transition-colors focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50',
              'aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:text-primary-foreground',
              labels === 'below' ? 'h-auto flex-col px-0.5 py-1.5' : 'h-7',
            )"
          >
            <component :is="option.icon" class="size-4 shrink-0" />
            <span v-if="labels" class="max-w-full truncate" :class="labels === 'below' ? 'text-[10px] leading-tight tracking-tight' : ''">{{ option.short ?? option.label }}</span>
          </ToggleGroupItem>
        </TooltipTrigger>
        <TooltipContent side="bottom" class="max-w-56">
          <span class="font-medium">{{ option.label }}</span>
          <span v-if="option.hint" class="block opacity-80">{{ option.hint }}</span>
        </TooltipContent>
      </Tooltip>
    </ToggleGroupRoot>
  </TooltipProvider>
</template>
