<script setup lang="ts">
import { Armchair, Bot, Plus, Sparkles } from '@lucide/vue'
import type { Furniture, FurnitureInput } from '@/types'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadGate from '@/components/LoadGate.vue'
import PageHeader from '@/components/PageHeader.vue'
import AssistantRequestDialog from '@/modules/furniture/components/AssistantRequestDialog.vue'
import FurnitureCard from '@/modules/furniture/components/FurnitureCard.vue'
import GenerateFurnitureDialog from '@/modules/furniture/components/GenerateFurnitureDialog.vue'
import { Button } from '@/components/ui/button'
import { useLoader } from '@/composables/useLoader'
import { blankFurniture, FurnitureDocument, toFurnitureInput } from '@/domain/furniture'
import { useFurnitureModulesStore, useFurnitureStore, useHousesStore, useMaterialsStore, useSceneModelsStore } from '@/stores'

const router = useRouter()
const furniture = useFurnitureStore()
const houses = useHousesStore()
const materials = useMaterialsStore()
const loader = useLoader(furniture.load, houses.load, materials.load, useFurnitureModulesStore().load, useSceneModelsStore().load)

const generateOpen = ref(false)
const assistantOpen = ref(false)
const creatingWithAssistant = ref(false)

function openDraft(draft: FurnitureInput) {
  furniture.draft = draft
  router.push('/moveis/novo')
}

function createBlank() {
  openDraft(blankFurniture())
}

/** Saves an empty furniture for the chat to live on, then opens the designer with the assistant working on the request. */
async function createWithAssistant(request: string) {
  creatingWithAssistant.value = true
  try {
    const created = await furniture.create(new FurnitureDocument(blankFurniture()).toInput())
    furniture.assistantRequest = request
    assistantOpen.value = false
    await router.push({ path: `/moveis/${created.id}`, query: { assistente: '1' } })
  }
  catch (error) {
    toast.error('Não foi possível criar o móvel.', { description: ApiError.from(error).describe() })
  }
  finally {
    creatingWithAssistant.value = false
  }
}

async function duplicate(item: Furniture) {
  try {
    const copy = await furniture.create({ ...toFurnitureInput(item), name: `${item.name} (cópia)` })
    toast.success(`${copy.name} criado.`)
  }
  catch (error) {
    toast.error('Não foi possível duplicar.', { description: ApiError.from(error).describe() })
  }
}

const deleting = ref<Furniture | null>(null)
const deleteOpen = computed({
  get: () => deleting.value !== null,
  set: (open) => {
    if (!open)
      deleting.value = null
  },
})
const placedIn = computed(() => (deleting.value ? houses.usesFurniture(deleting.value.id) : []))

async function confirmDelete() {
  const item = deleting.value
  if (!item || placedIn.value.length)
    return

  try {
    await furniture.remove(item.id)
    toast.success(`${item.name} excluído.`)
    deleting.value = null
  }
  catch (error) {
    toast.error('Não foi possível excluir.', { description: ApiError.from(error).describe() })
  }
}
</script>

<template>
  <div class="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
    <PageHeader title="Móveis" :icon="Armchair" tone="primary" description="Desenhe móveis peça por peça ou gere a partir de um módulo e ajuste no designer.">
      <template #actions>
        <Button variant="outline" @click="generateOpen = true">
          <Sparkles /> Gerar automaticamente
        </Button>
        <Button variant="outline" data-testid="create-with-assistant" @click="assistantOpen = true">
          <Bot /> Criar com assistente
        </Button>
        <Button @click="createBlank">
          <Plus /> Novo móvel
        </Button>
      </template>
    </PageHeader>

    <LoadGate :loader="loader">
    <div v-if="furniture.recent.length" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      <FurnitureCard
        v-for="item in furniture.recent"
        :key="item.id"
        :furniture="item"
        @duplicate="duplicate(item)"
        @remove="deleting = item"
      />
    </div>
    <EmptyState v-else>
      Nenhum móvel ainda. Escolha um módulo e ajuste as medidas, ou desenhe do zero.
      <template #actions>
        <Button @click="generateOpen = true">
          <Sparkles /> Gerar automaticamente
        </Button>
      </template>
    </EmptyState>
    </LoadGate>

    <GenerateFurnitureDialog v-model:open="generateOpen" @generate="openDraft" />
    <AssistantRequestDialog v-model:open="assistantOpen" :creating="creatingWithAssistant" @create="createWithAssistant" />

    <ConfirmDialog
      v-model:open="deleteOpen"
      :title="`Excluir ${deleting?.name ?? 'móvel'}?`"
      :description="placedIn.length ? undefined : 'Esta ação não pode ser desfeita.'"
      confirm-label="Excluir"
      destructive
      :disabled="placedIn.length > 0"
      @confirm="confirmDelete"
    >
      <p v-if="placedIn.length" class="text-sm">
        Este móvel está posicionado em <strong>{{ placedIn.map(h => h.name).join(', ') }}</strong>. Remova-o da planta antes de excluir.
      </p>
    </ConfirmDialog>
  </div>
</template>
