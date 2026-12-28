<script setup lang="ts">
import { Check, Copy } from '@lucide/vue'
import { useClipboard } from '@vueuse/core'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'

/** Text to paste elsewhere, with a button that copies it. */
const props = defineProps<{ text: string }>()

const { copy, copied } = useClipboard({ legacy: true })

async function onCopy() {
  try {
    await copy(props.text)
  }
  catch {
    toast.error('Não foi possível copiar. Selecione o texto e copie à mão.')
  }
}
</script>

<template>
  <div class="bg-muted/50 relative rounded-lg border">
    <pre class="overflow-x-auto p-3 pr-24 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap" data-testid="mcp-snippet">{{ text }}</pre>
    <Button type="button" size="sm" variant="outline" class="absolute top-2 right-2" data-testid="mcp-copy" @click="onCopy">
      <Check v-if="copied" /><Copy v-else /> {{ copied ? 'Copiado' : 'Copiar' }}
    </Button>
  </div>
</template>
