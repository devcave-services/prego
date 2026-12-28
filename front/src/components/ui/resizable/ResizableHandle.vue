<script setup lang="ts">
import type { SplitterResizeHandleEmits, SplitterResizeHandleProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { reactiveOmit } from '@vueuse/core'
import { cn } from 'cn'
import { SplitterResizeHandle, useForwardPropsEmits } from 'reka-ui'

const props = defineProps<SplitterResizeHandleProps & { class?: HTMLAttributes['class'] }>()
const emits = defineEmits<SplitterResizeHandleEmits>()

const delegatedProps = reactiveOmit(props, 'class')
const forwarded = useForwardPropsEmits(delegatedProps, emits)
</script>

<template>
  <SplitterResizeHandle
    data-slot="resizable-handle"
    v-bind="forwarded"
    :class="cn('before:bg-foreground/20 hover:before:bg-primary-ink data-[state=drag]:before:bg-primary-ink focus-visible:before:bg-primary-ink relative z-10 flex w-2 shrink-0 items-center justify-center outline-none before:h-10 before:w-1 before:rounded-full before:transition-all hover:before:h-16', props.class)"
  >
    <slot />
  </SplitterResizeHandle>
</template>
