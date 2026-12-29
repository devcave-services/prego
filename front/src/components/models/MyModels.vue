<script setup lang="ts">
import type { SceneModel } from '@/types'
import { Box, Pencil, Trash2 } from '@lucide/vue'
import { computed, ref } from 'vue'
import SearchField from '@/components/SearchField.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAttempt } from '@/composables/useAttempt'
import { formatDims } from '@/lib/format'
import { matches } from '@/lib/text'
import { useSceneModelsStore } from '@/stores'

/** The models already imported, to insert, rename or delete. */
const emit = defineEmits<{ insert: [model: SceneModel], browse: [] }>()

const store = useSceneModelsStore()
const { attempt } = useAttempt()
const query = ref('')
const editing = ref<number | null>(null)
const name = ref('')
const shown = computed(() => store.items.filter(m => matches(m.name, query.value)))

function rename(model: SceneModel) {
  editing.value = model.id
  name.value = model.name
}

async function saveName(model: SceneModel) {
  if (editing.value !== model.id)
    return
  editing.value = null
  const next = name.value.trim()
  if (!next || next === model.name)
    return

  await attempt('Não foi possível renomear o modelo.', async () => {
    await store.update(model.id, { name: next })
  })
}

async function remove(model: SceneModel) {
  await attempt('Não foi possível excluir o modelo.', async () => {
    await store.remove(model.id)

    return `"${model.name}" excluído.`
  })
}
</script>

<template>
  <div class="grid gap-4">
    <SearchField v-if="store.items.length > 6" v-model="query" placeholder="Buscar nos meus modelos" aria-label="Buscar nos meus modelos" />
    <div v-if="store.items.length" class="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
      <div v-for="model in shown" :key="model.id" class="group relative rounded-lg border" :data-testid="`model-${model.id}`">
        <button type="button" class="hover:bg-muted block w-full rounded-t-lg" :title="`Inserir ${model.name}`" data-testid="insert-model" @click="emit('insert', model)">
          <img v-if="model.thumbnail" :src="model.thumbnail" :alt="model.name" class="bg-muted aspect-4/3 w-full rounded-t-lg object-contain">
          <span v-else class="bg-muted grid aspect-4/3 w-full place-items-center rounded-t-lg"><Box class="text-muted-foreground size-8" /></span>
        </button>
        <div class="flex items-center gap-1 p-2">
          <div class="min-w-0 flex-1">
            <Input v-if="editing === model.id" v-model="name" class="h-7 text-sm" aria-label="Nome do modelo" autofocus maxlength="120" @keydown.enter="saveName(model)" @keydown.esc.stop="editing = null" @blur="saveName(model)" />
            <template v-else>
              <p class="truncate text-sm">
                {{ model.name }}
              </p>
              <p class="text-muted-foreground truncate text-[11px] tabular-nums">
                {{ formatDims(model.width_mm, model.height_mm, model.depth_mm) }}
              </p>
            </template>
          </div>
          <Button size="icon-xs" variant="ghost" aria-label="Renomear modelo" title="Renomear" @click="rename(model)">
            <Pencil />
          </Button>
          <Button size="icon-xs" variant="ghost" class="text-destructive hover:text-destructive" aria-label="Excluir modelo" title="Excluir" @click="remove(model)">
            <Trash2 />
          </Button>
        </div>
      </div>
    </div>
    <div v-else class="text-muted-foreground space-y-3 py-12 text-center text-sm">
      <p>Nenhum modelo importado ainda.</p>
      <Button type="button" variant="outline" @click="emit('browse')">
        Procurar na Poly Haven
      </Button>
    </div>
  </div>
</template>
