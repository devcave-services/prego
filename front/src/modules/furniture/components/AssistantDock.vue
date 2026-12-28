<script setup lang="ts">
import { Bot } from '@lucide/vue'
import { onBeforeUnmount, ref, watch } from 'vue'
import { api } from '@/api'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { FurnitureDocument } from '@/domain/furniture'
import { AssistantChat } from '@/modules/furniture/AssistantChat'
import { useDesigner } from '@/modules/furniture/designer/Designer'
import { useFurnitureStore } from '@/stores'
import AssistantPanel from './AssistantPanel.vue'

/** The design assistant, over the corner of the 3D view. The conversation stays while it's closed. */
const props = defineProps<{ furnitureId: number | null }>()

const designer = useDesigner()
const { draft, view: { assistantOpen: open }, motion: { active: testing }, editor: { history, saving } } = designer
const furniture = useFurnitureStore()
const panel = ref<InstanceType<typeof AssistantPanel> | null>(null)

const chat = new AssistantChat(api.assistant, {
  furnitureId: () => props.furnitureId,
  context: () => ({ furniture: new FurnitureDocument(draft.value).toInput(), issues: designer.analysis.issues.value }),
  applyDraft: changed => designer.replaceDraft(changed),
  // The whole reply becomes one undo step...
  onTurnStart: () => history.pause(),
  onTurnEnd: changed => history.resume(changed),
})
let loaded = false

watch(open, async (isOpen) => {
  if (!isOpen || loaded)
    return
  loaded = true
  await chat.load()
  const request = furniture.assistantRequest
  furniture.assistantRequest = null
  if (request && chat.configured)
    void panel.value?.send(request)
}, { immediate: true })

onBeforeUnmount(() => chat.stop())
</script>

<template>
  <div class="absolute bottom-3 z-20 flex max-h-[calc(100%-1.5rem)] flex-col items-end gap-2" :class="testing ? 'right-82' : 'right-6'">
    <div v-if="open" class="bg-card flex h-140 min-h-0 w-88 max-w-full flex-col overflow-hidden rounded-xl border shadow-xl">
      <AssistantPanel
        ref="panel"
        :chat="chat"
        :saved="furnitureId !== null"
        :has-parts="draft.parts.length > 0"
        :can-save="!saving"
        @save="designer.save()"
        @close="open = false"
      />
    </div>
    <Tooltip>
      <TooltipTrigger as-child>
        <Button
          size="icon-lg"
          class="size-11 shrink-0 rounded-lg shadow-lg"
          :aria-label="open ? 'Fechar assistente' : 'Abrir assistente'"
          :aria-expanded="open"
          data-testid="open-assistant"
          @click="open = !open"
        >
          <Bot class="size-5" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="left">
        Assistente: peça um móvel ou um ajuste
      </TooltipContent>
    </Tooltip>
  </div>
</template>
