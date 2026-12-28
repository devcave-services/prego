<script setup lang="ts">
import type { AssistantStatus } from '@/types'
import { KeyRound, LoaderCircle, Bot } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { api, ApiError } from '@/api'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { MAX_MESSAGE_LENGTH } from '@/modules/furniture/AssistantChat'

/** "Criar com assistente": asks what to build, after checking the assistant can answer. */
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ create: [request: string] }>()
defineProps<{ creating: boolean }>()

const request = ref('')
const status = ref<AssistantStatus | null>(null)
const statusError = ref<string | null>(null)
const checking = ref(false)

const examples = [
  'Estante de 80 × 180 × 30 cm com 4 prateleiras e fundo',
  'Criado-mudo de 45 × 55 × 40 cm com 2 gavetas',
  'Armário de parede de 100 × 60 × 35 cm com 2 portas',
  'Mesa de metalon de 120 × 75 × 60 cm com tampo de MDF',
]

const canCreate = computed(() => Boolean(status.value?.configured && request.value.trim()))

watch(open, async (isOpen) => {
  if (!isOpen || status.value?.configured)
    return

  checking.value = true
  statusError.value = null
  try {
    status.value = await api.assistant.status()
  }
  catch (error) {
    statusError.value = ApiError.from(error).describe()
  }
  finally {
    checking.value = false
  }
})

function submit() {
  if (canCreate.value)
    emit('create', request.value.trim())
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    submit()
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-lg" data-testid="assistant-request-dialog">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2">
          <Bot class="text-primary size-5" /> Criar com assistente
        </DialogTitle>
        <DialogDescription>
          Descreva o móvel. O assistente monta as peças com os seus materiais e você acompanha no designer.
        </DialogDescription>
      </DialogHeader>

      <div v-if="checking" class="text-muted-foreground flex items-center gap-2 text-sm">
        <LoaderCircle class="size-4 animate-spin" /> Verificando o assistente…
      </div>
      <Alert v-else-if="statusError" variant="destructive">
        <AlertTitle>Não foi possível falar com a API</AlertTitle>
        <AlertDescription>{{ statusError }}</AlertDescription>
      </Alert>
      <Alert v-else-if="status && !status.configured" data-testid="assistant-unconfigured">
        <KeyRound />
        <AlertTitle>Falta a chave da Mistral</AlertTitle>
        <AlertDescription class="space-y-2">
          <p>Adicione a chave no <code class="bg-muted rounded-md px-2">api/.env</code> e reinicie a API:</p>
          <pre class="bg-muted rounded-md px-2 py-1.5 font-mono text-xs">MISTRAL_API_KEY=sua-chave</pre>
        </AlertDescription>
      </Alert>

      <div class="grid gap-2">
        <Label for="assistant-request">O que você quer construir?</Label>
        <Textarea
          id="assistant-request"
          v-model="request"
          :maxlength="MAX_MESSAGE_LENGTH"
          rows="4"
          placeholder="Ex.: rack de TV de 1,60 m com 2 portas basculantes e um nicho aberto no meio"
          data-testid="assistant-request"
          @keydown="onKeydown"
        />
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="example in examples"
            :key="example"
            type="button"
            class="hover:bg-muted rounded-md border px-2.5 py-1 text-xs transition-colors"
            @click="request = example"
          >
            {{ example }}
          </button>
        </div>
      </div>

      <DialogFooter>
        <Button variant="outline" @click="open = false">
          Cancelar
        </Button>
        <Button :disabled="!canCreate || creating" data-testid="assistant-request-submit" @click="submit">
          <LoaderCircle v-if="creating" class="animate-spin" />
          <Bot v-else />
          Criar e abrir o designer
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
