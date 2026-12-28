<script setup lang="ts">
import type { LibraryModel, SceneModel } from '@/types'
import { Box, Check, Loader2, Search } from '@lucide/vue'
import { computed, onMounted, ref, shallowRef } from 'vue'
import { toast } from 'vue-sonner'
import { api, ApiError } from '@/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LIBRARY_GROUPS, searchLibrary } from '@/domain/scene'
import { formatDims } from '@/lib/format'
import { useSceneModelsStore } from '@/stores'
import { importFromLibrary } from '@/three/importing/ModelImporter'

/** The free models of Poly Haven: a click downloads one, keeps it and puts it in the scene. */
const emit = defineEmits<{ insert: [model: SceneModel] }>()

const PAGE = 24
const store = useSceneModelsStore()
const catalogue = shallowRef<LibraryModel[]>([])
const loading = ref(true)
const failed = ref<string | null>(null)
const importing = ref<string | null>(null)
const query = ref('')
const group = ref<string | null>(null)
const limit = ref(PAGE)

const found = computed(() => searchLibrary(catalogue.value, query.value, group.value))
const owned = computed(() => new Map(store.items.filter(m => m.source === 'poly_haven').map(m => [m.source_id, m])))

async function load() {
  loading.value = true
  failed.value = null
  try {
    catalogue.value = await api.modelLibrary.list()
  }
  catch (error) {
    failed.value = ApiError.from(error).describe()
  }
  finally {
    loading.value = false
  }
}
onMounted(load)

function pickGroup(value: string | null) {
  group.value = value
  limit.value = PAGE
}

async function choose(model: LibraryModel) {
  if (importing.value)
    return
  const mine = owned.value.get(model.id)
  if (mine) {
    emit('insert', mine)
    return
  }

  importing.value = model.id
  try {
    emit('insert', await store.create(await importFromLibrary(model, await api.modelLibrary.files(model.id))))
  }
  catch (error) {
    toast.error(`Não foi possível importar "${model.name}".`, { description: ApiError.from(error).describe() })
  }
  finally {
    importing.value = null
  }
}
</script>

<template>
  <div class="grid gap-4">
    <div class="relative">
      <Search class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
      <Input v-model="query" placeholder="Buscar: poltrona, vaso, luminária…" class="pl-8" data-testid="library-search" @update:model-value="limit = PAGE" />
    </div>
    <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Categoria">
      <Button size="xs" type="button" :variant="group === null ? 'selected' : 'outline'" role="radio" :aria-checked="group === null" @click="pickGroup(null)">
        Tudo
      </Button>
      <Button v-for="g in LIBRARY_GROUPS" :key="g.value" size="xs" type="button" :variant="group === g.value ? 'selected' : 'outline'" role="radio" :aria-checked="group === g.value" @click="pickGroup(g.value)">
        {{ g.label }}
      </Button>
    </div>

    <p v-if="loading" class="text-muted-foreground flex items-center justify-center gap-2 py-12 text-sm">
      <Loader2 class="size-4 animate-spin" /> Abrindo o catálogo…
    </p>
    <div v-else-if="failed" class="space-y-3 py-12 text-center text-sm">
      <p class="text-destructive">
        {{ failed }}
      </p>
      <Button type="button" variant="outline" @click="load">
        Tentar de novo
      </Button>
    </div>
    <template v-else>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4" data-testid="library-results">
        <button
          v-for="model in found.slice(0, limit)"
          :key="model.id"
          type="button"
          class="hover:bg-muted focus-visible:ring-ring/50 relative rounded-lg border text-left outline-none focus-visible:ring-2 disabled:opacity-60"
          :disabled="importing !== null && importing !== model.id"
          :data-testid="`library-${model.id}`"
          :title="`Inserir ${model.name}`"
          @click="choose(model)"
        >
          <img v-if="model.thumbnail_url" :src="model.thumbnail_url" alt="" loading="lazy" referrerpolicy="no-referrer" class="bg-muted aspect-4/3 w-full rounded-t-lg object-contain">
          <span v-else class="bg-muted grid aspect-4/3 w-full place-items-center rounded-t-lg"><Box class="text-muted-foreground size-8" /></span>
          <span v-if="owned.has(model.id)" class="bg-card absolute top-1.5 right-1.5 flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px]"><Check class="size-3" /> importado</span>
          <span v-if="importing === model.id" class="bg-card/80 absolute inset-0 flex items-center justify-center gap-2 rounded-lg text-sm"><Loader2 class="size-4 animate-spin" /> Baixando…</span>
          <span class="block p-2">
            <span class="block truncate text-sm">{{ model.name }}</span>
            <span v-if="model.width_mm && model.height_mm && model.depth_mm" class="text-muted-foreground block truncate text-[11px] tabular-nums">{{ formatDims(Math.round(model.width_mm), Math.round(model.height_mm), Math.round(model.depth_mm)) }}</span>
          </span>
        </button>
      </div>
      <p v-if="!found.length" class="text-muted-foreground py-8 text-center text-sm">
        Nada encontrado. O catálogo é em inglês: tente a palavra em inglês ou uma categoria.
      </p>
      <Button v-if="found.length > limit" type="button" variant="outline" class="justify-self-center" @click="limit += PAGE">
        Mostrar mais ({{ found.length - limit }})
      </Button>
    </template>
    <p class="text-muted-foreground text-xs">
      Modelos da <a href="https://polyhaven.com" target="_blank" rel="noopener noreferrer" class="underline">Poly Haven</a>, em domínio público (CC0): uso livre, sem precisar dar crédito.
    </p>
  </div>
</template>
