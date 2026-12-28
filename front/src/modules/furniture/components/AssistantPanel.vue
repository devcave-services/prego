<script setup lang="ts">
import type { AssistantChat, ChatMessage } from '@/modules/furniture/AssistantChat'
import { ArrowUp, Check, CircleAlert, KeyRound, LoaderCircle, RotateCcw, Save, Bot, Square, X } from '@lucide/vue'
import { useScroll } from '@vueuse/core'
import { computed, nextTick, ref, watch } from 'vue'
import ChatText from '@/modules/furniture/components/ChatText.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { MAX_MESSAGE_LENGTH } from '@/modules/furniture/AssistantChat'

/**
 * The design assistant docked in the furniture designer: the chat with the
 * steps the assistant took, suggestions to start, and the composer. Its changes
 * go straight to the editor's draft, so the 3D view follows along.
 */
const props = defineProps<{
  chat: AssistantChat
  /** False while the furniture was never saved: the chat lives with the saved record. */
  saved: boolean
  hasParts: boolean
  /** Saving is possible (it has a name and isn't saving already). */
  canSave: boolean
}>()

const emit = defineEmits<{
  close: []
  save: []
}>()

const input = ref('')
const list = ref<HTMLElement | null>(null)
const composer = ref<InstanceType<typeof Textarea> | null>(null)
const { arrivedState } = useScroll(list, { offset: { bottom: 48 } })

const messages = computed(() => props.chat.messages.value)
const working = computed(() => props.chat.working.value)
const configured = computed(() => props.chat.configured)
const blocked = computed(() => !props.saved || !configured.value)
const lastUser = computed(() => [...messages.value].reverse().find(m => m.role === 'user'))

const suggestions = computed(() => props.hasParts
  ? [
      'Confira o móvel e corrija os problemas da análise',
      'Adicione uma porta com dobradiças na frente',
      'Troque as prateleiras por duas gavetas',
    ]
  : [
      'Estante de 80 × 180 × 30 cm com 4 prateleiras e fundo',
      'Criado-mudo de 45 × 55 × 40 cm com 2 gavetas',
      'Nicho de parede de 60 × 30 × 25 cm',
      'Mesa de metalon de 120 × 75 × 60 cm com tampo de MDF',
    ])

async function send(text = input.value) {
  if (!text.trim() || working.value || blocked.value)
    return

  input.value = ''
  await props.chat.send(text)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    void send()
  }
}

function retry(message: ChatMessage) {
  const index = messages.value.indexOf(message)
  const question = messages.value.slice(0, index).reverse().find(m => m.role === 'user')
  if (question)
    void send(question.text)
}

// Follows the conversation while the reader is at the bottom; scrolling up to read stops it...
watch(
  () => {
    const last = messages.value.at(-1)
    return [messages.value.length, last?.text.length, last?.actions.length, last?.state]
  },
  async () => {
    const wasAtBottom = arrivedState.bottom
    await nextTick()
    if (wasAtBottom && list.value)
      list.value.scrollTop = list.value.scrollHeight
  },
)

watch(() => props.chat.loading.value, async (loading) => {
  if (loading)
    return
  await nextTick()
  if (list.value)
    list.value.scrollTop = list.value.scrollHeight
})

defineExpose({
  /** Sends a request that came from outside the panel (the "Criar com assistente" dialog). */
  send,
  focus: () => (composer.value?.$el as HTMLTextAreaElement | undefined)?.focus(),
})
</script>

<template>
  <section class="flex h-full min-h-0 flex-col" data-testid="assistant-panel">
    <header class="flex h-11 shrink-0 items-center gap-2 border-b px-3">
      <Bot class="text-primary size-4" />
      <h2 class="text-sm font-semibold">
        Assistente
      </h2>
      <Badge v-if="chat.status.value" variant="outline" class="text-muted-foreground max-w-32 truncate font-mono text-[10px] font-normal" :title="`Modelo: ${chat.status.value.model}`">
        {{ chat.status.value.model }}
      </Badge>
      <div class="ml-auto flex items-center gap-0.5">
        <Tooltip>
          <TooltipTrigger as-child>
            <Button
              variant="ghost"
              size="icon-sm"
              :disabled="!messages.length || !saved"
              aria-label="Nova conversa"
              data-testid="assistant-reset"
              @click="chat.reset()"
            >
              <RotateCcw />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Nova conversa (o móvel continua como está)</TooltipContent>
        </Tooltip>
        <Button variant="ghost" size="icon-sm" aria-label="Fechar assistente" @click="emit('close')">
          <X />
        </Button>
      </div>
    </header>

    <div ref="list" class="min-h-0 flex-1 overflow-y-auto px-3 py-3 text-sm" data-testid="assistant-messages">
      <div v-if="chat.loading.value" class="text-muted-foreground flex items-center gap-2 p-2 text-xs">
        <LoaderCircle class="size-4 animate-spin" /> Carregando conversa…
      </div>

      <Alert v-else-if="chat.loadError.value" variant="destructive">
        <CircleAlert />
        <AlertTitle>Não foi possível abrir o assistente</AlertTitle>
        <AlertDescription>
          {{ chat.loadError.value }}
          <Button variant="outline" size="sm" class="mt-2" @click="chat.load()">
            Tentar de novo
          </Button>
        </AlertDescription>
      </Alert>

      <template v-else>
        <Alert v-if="chat.status.value && !configured" class="mb-3" data-testid="assistant-unconfigured">
          <KeyRound />
          <AlertTitle>Falta a chave da Mistral</AlertTitle>
          <AlertDescription class="space-y-2">
            <p>O assistente usa a API da Mistral. Adicione a chave no <code class="bg-muted rounded-md px-2">api/.env</code> e reinicie a API:</p>
            <pre class="bg-muted rounded-md px-2 py-1.5 font-mono text-[11px]">MISTRAL_API_KEY=sua-chave</pre>
            <p class="text-xs">
              A chave é criada no console da Mistral (console.mistral.ai → API Keys).
            </p>
          </AlertDescription>
        </Alert>

        <Alert v-if="!saved" class="mb-3" data-testid="assistant-unsaved">
          <Save />
          <AlertTitle>Salve o móvel para começar</AlertTitle>
          <AlertDescription class="space-y-2">
            <p>A conversa fica guardada junto com o móvel.</p>
            <Button size="sm" :disabled="!canSave" data-testid="assistant-save" @click="emit('save')">
              <Save /> Salvar móvel
            </Button>
          </AlertDescription>
        </Alert>

        <div v-if="!messages.length" class="space-y-3 px-1 py-2">
          <p class="text-muted-foreground text-xs leading-relaxed">
            Descreva o móvel e o assistente monta as peças com os <strong class="text-foreground">seus materiais</strong>,
            coloca dobradiças e corrediças e confere se tudo fica preso e sem sobreposição. Você acompanha no 3D e
            ajusta depois.
          </p>
          <div class="grid gap-1.5">
            <button
              v-for="suggestion in suggestions"
              :key="suggestion"
              type="button"
              class="hover:bg-muted rounded-lg border px-2.5 py-2 text-left text-xs transition-colors disabled:pointer-events-none disabled:opacity-50"
              :disabled="blocked || working"
              data-testid="assistant-suggestion"
              @click="send(suggestion)"
            >
              {{ suggestion }}
            </button>
          </div>
        </div>

        <ol class="space-y-4">
          <li
            v-for="message in messages"
            :key="message.id"
            :class="message.role === 'user' ? 'flex justify-end' : ''"
            :data-testid="`assistant-message-${message.role}`"
          >
            <p
              v-if="message.role === 'user'"
              class="bg-primary text-primary-foreground max-w-[85%] rounded-xl rounded-br-sm px-3 py-2 whitespace-pre-wrap"
            >
              {{ message.text }}
            </p>

            <div v-else class="space-y-2">
              <ul v-if="message.actions.length" class="space-y-1" data-testid="assistant-actions">
                <li
                  v-for="action in message.actions"
                  :key="action.id"
                  class="text-muted-foreground flex items-center gap-1.5 text-xs"
                  :data-state="action.state"
                >
                  <LoaderCircle v-if="action.state === 'running'" class="size-3.5 shrink-0 animate-spin" />
                  <Check v-else-if="action.state === 'ok'" class="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <X v-else class="text-destructive size-3.5 shrink-0" />
                  <span :class="action.state === 'failed' ? 'line-through decoration-1' : ''">{{ action.label }}</span>
                </li>
              </ul>

              <ChatText v-if="message.text.trim()" :text="message.text" />

              <p v-if="message.state === 'working' && !message.text.trim()" class="text-muted-foreground flex items-center gap-1.5 text-xs">
                <LoaderCircle class="size-3.5 animate-spin" /> Trabalhando no móvel…
              </p>
              <p v-else-if="message.state === 'stopped'" class="text-muted-foreground text-xs italic">
                Interrompido. As mudanças feitas até aqui ficaram no móvel.
              </p>
              <Alert v-else-if="message.state === 'failed'" variant="destructive" data-testid="assistant-error">
                <CircleAlert />
                <AlertDescription>
                  {{ message.error }}
                  <Button
                    v-if="configured && message === messages.at(-1)"
                    variant="outline"
                    size="sm"
                    class="mt-2"
                    @click="retry(message)"
                  >
                    <RotateCcw /> Tentar de novo
                  </Button>
                </AlertDescription>
              </Alert>
            </div>
          </li>
        </ol>
      </template>
    </div>

    <footer class="shrink-0 border-t p-2">
      <div class="bg-card focus-within:border-ring focus-within:ring-ring/50 rounded-lg border focus-within:ring-3 dark:bg-input/30">
        <Textarea
          ref="composer"
          v-model="input"
          :maxlength="MAX_MESSAGE_LENGTH"
          :disabled="blocked"
          rows="2"
          class="max-h-40 min-h-14 resize-none border-0 bg-transparent! shadow-none focus-visible:ring-0"
          :placeholder="lastUser ? 'Peça um ajuste…' : 'Descreva o móvel que você quer…'"
          data-testid="assistant-input"
          @keydown="onKeydown"
        />
        <div class="flex items-center gap-2 px-2 pb-1.5">
          <span class="text-muted-foreground text-[10px] leading-tight">
            Enter envia · Shift+Enter quebra linha · Ctrl+Z desfaz a resposta
          </span>
          <span v-if="input.length > MAX_MESSAGE_LENGTH - 500" class="text-muted-foreground ml-auto text-[10px] tabular-nums">
            {{ input.length }}/{{ MAX_MESSAGE_LENGTH }}
          </span>
          <Button
            v-if="working"
            size="icon-sm"
            variant="secondary"
            class="ml-auto"
            aria-label="Parar"
            data-testid="assistant-stop"
            @click="chat.stop()"
          >
            <Square class="fill-current" />
          </Button>
          <Button
            v-else
            size="icon-sm"
            class="ml-auto"
            aria-label="Enviar"
            :disabled="!input.trim() || blocked"
            data-testid="assistant-send"
            @click="send()"
          >
            <ArrowUp />
          </Button>
        </div>
      </div>
    </footer>
  </section>
</template>
