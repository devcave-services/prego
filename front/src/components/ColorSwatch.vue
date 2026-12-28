<script setup lang="ts">
import type { MaterialTexture } from '@/types'
import { computed } from 'vue'
import { surfaceThumb } from '@/three/surfaces'

const props = defineProps<{
  color: string
  /** Shows the material's pattern over its colour. */
  texture?: Pick<MaterialTexture, 'preset' | 'image'> | null
  size?: 'sm' | 'md'
}>()

const image = computed(() => surfaceThumb(props.texture))
</script>

<template>
  <span
    class="inline-block shrink-0 rounded-full border border-black/10 bg-cover bg-center"
    :class="size === 'md' ? 'size-5' : 'size-3.5'"
    :style="{ backgroundColor: color, backgroundImage: image ? `url('${image}')` : undefined }"
  />
</template>
