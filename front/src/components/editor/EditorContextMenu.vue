<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

/**
 * A right-click menu opened by code at a point of the screen. It isn't tied to
 * the browser's `contextmenu` event, which on Linux and macOS fires on press,
 * before a right-drag that pans the view.
 */
defineOptions({ inheritAttrs: false })
defineProps<{ title: string }>()

const open = ref(false)
const at = ref({ x: 0, y: 0 })

async function show(x: number, y: number) {
  open.value = false
  at.value = { x, y }
  await nextTick()
  open.value = true
}

defineExpose({ show })
</script>

<template>
  <DropdownMenu v-model:open="open" :modal="false">
    <DropdownMenuTrigger as-child>
      <span class="pointer-events-none fixed size-px" :style="{ left: `${at.x}px`, top: `${at.y}px` }" aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuContent v-bind="$attrs" class="w-64" :side-offset="2" @close-auto-focus.prevent>
      <DropdownMenuLabel class="truncate">
        {{ title }}
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <slot />
    </DropdownMenuContent>
  </DropdownMenu>
</template>
