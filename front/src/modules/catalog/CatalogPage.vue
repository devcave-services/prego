<script setup lang="ts">
import type { ModuleDetails, RoomFilter as Room } from '@/domain/modules'
import type { BuiltModule, FurnitureModuleInput, ModuleSection } from '@/types'
import { LayoutGrid, Plus, Search } from '@lucide/vue'
import { computed, ref, shallowRef } from 'vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadGate from '@/components/LoadGate.vue'
import ModuleDialog from '@/components/catalog/ModuleDialog.vue'
import RoomFilter from '@/components/catalog/RoomFilter.vue'
import PageHeader from '@/components/PageHeader.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useLoader } from '@/composables/useLoader'
import { suitsRoom } from '@/domain/modules'
import { moduleSectionLabels } from '@/lib/format'
import { MODULE_SECTION_OPTIONS, optionOf } from '@/lib/options'
import { matches } from '@/lib/text'
import CustomizeModuleDialog from '@/modules/catalog/components/CustomizeModuleDialog.vue'
import ModuleCard from '@/modules/catalog/components/ModuleCard.vue'
import { useModuleActions } from '@/modules/catalog/useModuleActions'
import { useFurnitureModulesStore, useMaterialsStore, useSceneModelsStore, useSettingsStore } from '@/stores'

/** The catalog of ready-made modules: the tenant's own, and the shared ones with whatever the tenant changed in them. */
const modules = useFurnitureModulesStore()
const settings = useSettingsStore()
const loader = useLoader(modules.load, useMaterialsStore().load, useSceneModelsStore().load)
const actions = useModuleActions()
const { busy } = actions

const room = ref<Room>('all')
const search = ref('')
const hidden = computed(() => new Set(settings.settings.hidden_modules))

const found = computed(() => modules.items.filter(m => suitsRoom(m.rooms, room.value) && matches(`${m.name} ${m.description ?? ''}`, search.value)))
const groups = computed(() => [
  {
    id: 'own',
    title: 'Da sua empresa',
    hint: 'Para criar um, você também pode selecionar peças no designer e escolher “Salvar como módulo”.',
    empty: modules.items.some(m => m.origin === 'own') ? 'Nenhum módulo da sua empresa corresponde ao filtro.' : 'Nenhum módulo da sua empresa ainda. Crie um do zero ou duplique um dos prontos abaixo.',
    modules: found.value.filter(m => m.origin === 'own'),
  },
  ...(Object.keys(moduleSectionLabels) as ModuleSection[]).map(section => ({
    id: section,
    title: moduleSectionLabels[section],
    hint: optionOf(MODULE_SECTION_OPTIONS, section)?.hint,
    empty: null,
    modules: found.value.filter(m => m.origin !== 'own' && m.section === section),
  })),
].filter(group => group.modules.length || group.empty))

// --- Creating one, or changing what tells it apart ---

const detailsOpen = ref(false)
/** Null while a new module is being created. */
const detailed = shallowRef<BuiltModule | null>(null)
const details = computed<ModuleDetails>(() => detailed.value ?? { name: '', description: null, section: 'base', rooms: room.value === 'all' ? [] : [room.value] })

function openDetails(module: BuiltModule | null) {
  detailed.value = module
  detailsOpen.value = true
}

async function saveDetails({ name, description, section, rooms }: ModuleDetails) {
  const changed = { name, description, section, rooms }
  if (await (detailed.value ? actions.saveDetails(detailed.value, changed) : actions.create(changed)))
    detailsOpen.value = false
}

// --- Made to other sizes ---

const customizeOpen = ref(false)
const customized = shallowRef<BuiltModule | null>(null)

function customize(module: BuiltModule) {
  customized.value = module
  customizeOpen.value = true
}

async function saveCustomized(input: FurnitureModuleInput) {
  if (customized.value && await actions.save(customized.value, input))
    customizeOpen.value = false
}

// --- Going back to the original, or deleting ---

const removeOpen = ref(false)
const removed = shallowRef<BuiltModule | null>(null)
const restores = computed(() => removed.value?.origin === 'customized')

function askRemoval(module: BuiltModule) {
  removed.value = module
  removeOpen.value = true
}

async function remove() {
  if (removed.value && await actions.remove(removed.value))
    removeOpen.value = false
}
</script>

<template>
  <div class="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
    <PageHeader title="Módulos" :icon="LayoutGrid" tone="primary" description="Partes de móveis já montadas, para usar no designer. O que você mudar vale para a sua empresa.">
      <template #actions>
        <Button data-testid="new-module" @click="openDetails(null)">
          <Plus /> Novo módulo
        </Button>
      </template>
    </PageHeader>

    <LoadGate :loader="loader">
      <div class="space-y-8">
        <div class="space-y-3">
          <RoomFilter v-model="room" />
          <div class="relative max-w-md">
            <Search class="text-muted-foreground pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
            <Input v-model="search" placeholder="Buscar módulo…" aria-label="Buscar módulo" class="pl-10" data-testid="module-search" />
          </div>
        </div>

        <section v-for="group in groups" :key="group.id" class="space-y-3" :data-testid="`section-${group.id}`">
          <div>
            <h2 class="text-xl font-bold tracking-tight">
              {{ group.title }}
            </h2>
            <p class="text-muted-foreground text-sm">
              {{ group.hint }}
            </p>
          </div>
          <div v-if="group.modules.length" class="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            <ModuleCard
              v-for="module in group.modules"
              :key="module.key"
              :module="module"
              :hidden="hidden.has(module.key)"
              @customize="customize(module)"
              @use="actions.startFurniture(module)"
              @details="openDetails(module)"
              @duplicate="actions.duplicate(module)"
              @toggle="actions.setHidden(module, !hidden.has(module.key))"
              @remove="askRemoval(module)"
            />
          </div>
          <EmptyState v-else>
            {{ group.empty }}
          </EmptyState>
        </section>
      </div>
    </LoadGate>

    <ModuleDialog
      v-model:open="detailsOpen"
      :title="detailed ? `Editar ${detailed.name}` : 'Novo módulo'"
      :description="detailed ? undefined : 'Depois de criar, monte as peças no designer.'"
      :submit-label="detailed ? 'Salvar' : 'Criar e abrir no designer'"
      :initial="details"
      :busy="busy"
      @save="saveDetails"
    />
    <CustomizeModuleDialog v-model:open="customizeOpen" :module="customized" :busy="busy" @save="saveCustomized" @use="actions.startFurniture" />
    <ConfirmDialog
      v-model:open="removeOpen"
      :title="restores ? `Restaurar ${removed?.name} original?` : `Excluir ${removed?.name}?`"
      :description="`${restores ? 'O que a sua empresa mudou neste módulo se perde.' : 'Esta ação não pode ser desfeita.'} Os móveis em que ele já foi usado continuam como estão.`"
      :confirm-label="restores ? 'Restaurar' : 'Excluir'"
      destructive
      @confirm="remove"
    />
  </div>
</template>
