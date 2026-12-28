<script setup lang="ts">
import type { ChatInline } from '@/modules/furniture/chatText'
import { computed } from 'vue'
import { chatBlocks } from '@/modules/furniture/chatText'

/** An assistant reply with its light Markdown (lists, bold, code) rendered as plain elements. */
const props = defineProps<{ text: string }>()

const blocks = computed(() => chatBlocks(props.text))

function inlineClass(inline: ChatInline): string {
  if (inline.code)
    return 'bg-muted rounded-md px-1.5 py-0.5 font-mono text-[0.85em]'
  return inline.bold ? 'font-semibold' : ''
}
</script>

<template>
  <div class="space-y-2 leading-relaxed">
    <template v-for="(block, b) in blocks" :key="b">
      <p v-if="block.kind === 'paragraph'">
        <span v-for="(inline, i) in block.inlines" :key="i" :class="inlineClass(inline)">{{ inline.text }}</span>
      </p>
      <p v-else-if="block.kind === 'heading'" class="font-semibold">
        <span v-for="(inline, i) in block.inlines" :key="i" :class="inlineClass(inline)">{{ inline.text }}</span>
      </p>
      <component :is="block.kind === 'steps' ? 'ol' : 'ul'" v-else class="space-y-1 pl-5" :class="block.kind === 'steps' ? 'list-decimal' : 'list-disc'">
        <li v-for="(item, n) in block.items" :key="n">
          <span v-for="(inline, i) in item" :key="i" :class="inlineClass(inline)">{{ inline.text }}</span>
        </li>
      </component>
    </template>
  </div>
</template>
