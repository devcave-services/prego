<script setup lang="ts">
import { ArrowDownUp, Armchair, Bot, FileDown, FileUp, Plus, Sparkles } from '@lucide/vue'
import type { FurnitureImport } from '@/modules/furniture/FurnitureImport'
import type { Furniture, FurnitureInput } from '@/types'
import { computed, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadGate from '@/components/LoadGate.vue'
import PageHeader from '@/components/PageHeader.vue'
import AssistantRequestDialog from '@/modules/furniture/components/AssistantRequestDialog.vue'
import FurnitureCard from '@/modules/furniture/components/FurnitureCard.vue'
import GenerateFurnitureDialog from '@/modules/furniture/components/GenerateFurnitureDialog.vue'
import ImportFurnitureDialog from '@/modules/furniture/components/ImportFurnitureDialog.vue'
import { FURNITURE_EXTENSION } from '@/modules/furniture/FurnitureFile'
import { exportFurniture, openFurnitureFile } from '@/modules/furniture/furnitureTransfer'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useAttempt } from '@/composables/useAttempt'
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
const { busy, attempt } = useAttempt()

function openDraft(draft: FurnitureInput) {
  furniture.draft = draft
  router.push('/moveis/novo')
}

function createBlank() {
  openDraft(blankFurniture())
}

/** Saves an empty furniture for the chat to live on, then opens the designer with the assistant working on the request. */
function createWithAssistant(request: string) {
  void attempt('Não foi possível criar o móvel.', async () => {
    const created = await furniture.create(new FurnitureDocument(blankFurniture()).toInput())
    furniture.assistantRequest = request
    assistantOpen.value = false
    await router.push({ path: `/moveis/${created.id}`, query: { assistente: '1' } })
  })
}

function duplicate(item: Furniture) {
  void attempt('Não foi possível duplicar.', async () => {
    const copy = await furniture.create({ ...toFurnitureInput(item), name: `${item.name} (cópia)` })

    return `${copy.name} criado.`
  })
}

function exportToFile(items: Furniture[], name: string) {
  void attempt('Não foi possível exportar.', () => exportFurniture(items, name))
}

const filePicker = ref<HTMLInputElement | null>(null)
const incoming = shallowRef<FurnitureImport | null>(null)
const importOpen = ref(false)

function readFile() {
  const picker = filePicker.value!
  const [file] = picker.files ?? []
  // So that picking the same file again counts as a change...
  picker.value = ''
  if (!file)
    return

  void attempt('Não foi possível abrir o arquivo.', async () => {
    incoming.value = await openFurnitureFile(file)
    importOpen.value = true
  })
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

  await attempt('Não foi possível excluir.', async () => {
    await furniture.remove(item.id)
    deleting.value = null

    return `${item.name} excluído.`
  })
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
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button variant="outline" :disabled="busy" data-testid="transfer-menu">
              <ArrowDownUp /> Importar / exportar
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="w-60">
            <DropdownMenuItem data-testid="import-furniture-file" @select="filePicker?.click()">
              <FileUp /> Importar de um arquivo…
            </DropdownMenuItem>
            <DropdownMenuItem :disabled="!furniture.recent.length" data-testid="export-all" @select="exportToFile(furniture.recent, 'moveis')">
              <FileDown /> Exportar todos os móveis
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <input ref="filePicker" type="file" :accept="`${FURNITURE_EXTENSION},.zip`" class="hidden" data-testid="furniture-file" @change="readFile">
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
        @export="exportToFile([item], item.name)"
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
    <ImportFurnitureDialog v-if="incoming" v-model:open="importOpen" :incoming="incoming" />
    <AssistantRequestDialog v-model:open="assistantOpen" :creating="busy" @create="createWithAssistant" />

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
