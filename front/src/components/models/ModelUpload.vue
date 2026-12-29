<script setup lang="ts">
import type { SceneModel } from '@/types'
import { FileUp, Loader2, RotateCw, TriangleAlert } from '@lucide/vue'
import { computed, ref, shallowRef } from 'vue'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api'
import NumberField from '@/components/NumberField.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatDims } from '@/lib/format'
import { useSceneModelsStore } from '@/stores'
import { ACCEPTED_FILES, ModelBundle } from '@/three/importing/ModelBundle'
import { guessUnit, ModelImport, UNITS } from '@/three/importing/ModelImporter'
import { round } from '@/lib/numbers'

/** Imports a model from the user's files: reads it, lets them check size and position, and keeps it. */
const emit = defineEmits<{ insert: [model: SceneModel] }>()

const store = useSceneModelsStore()
const input = ref<HTMLInputElement | null>(null)
const over = ref(false)
const busy = ref<string | null>(null)
const error = ref<string | null>(null)
const bundle = shallowRef<ModelBundle | null>(null)
const path = ref('')
const model = shallowRef<ModelImport | null>(null)
const name = ref('')
const mmPerUnit = ref(1000)

const size = computed(() => model.value?.size.map(v => round(v * mmPerUnit.value)) as [number, number, number] | undefined)
const unit = computed(() => UNITS.find(u => u.mm === mmPerUnit.value)?.value ?? null)
const tooBig = computed(() => Math.max(...size.value ?? [0]) > 20000)

async function work(label: string, task: () => Promise<void>) {
  busy.value = label
  error.value = null
  try {
    await task()
  }
  catch (e) {
    error.value = e instanceof Error && e.message ? e.message : 'Não foi possível ler o modelo.'
  }
  finally {
    busy.value = null
  }
}

function read(files: FileList | null | undefined) {
  if (!files?.length)
    return
  const picked = [...files]
  void work('Lendo os arquivos…', async () => {
    model.value = null
    bundle.value = await ModelBundle.from(picked)
    const first = bundle.value.models[0]
    if (!first)
      throw new Error('Nenhum modelo encontrado. Envie GLB, glTF, OBJ, FBX, STL ou um ZIP com um deles.')
    await open(first)
  })
}

async function open(next: string) {
  path.value = next
  model.value = null
  const ready = await ModelImport.prepare(await bundle.value!.convert(next))
  model.value = ready
  mmPerUnit.value = guessUnit(Math.max(...ready.size))
  name.value = next.split('/').at(-1)!.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim().slice(0, 120) || 'Modelo'
}

function turn(axis: 'x' | 'y' | 'z') {
  void work('Girando…', async () => {
    model.value = await model.value!.turned(axis)
  })
}

function setHeight(height: number) {
  if (model.value)
    mmPerUnit.value = height / model.value.size[1]
}

function save() {
  void work('Enviando…', async () => {
    try {
      emit('insert', await store.create(model.value!.toInput(name.value.trim() || 'Modelo', mmPerUnit.value)))
    }
    catch (e) {
      toast.error('Não foi possível guardar o modelo.', { description: ApiError.from(e).describe() })
    }
  })
}
</script>

<template>
  <div class="grid gap-4">
    <button
      type="button"
      class="hover:bg-muted/50 focus-visible:ring-ring/50 flex flex-col items-center gap-2 rounded-lg border border-dashed p-6 text-center outline-none focus-visible:ring-2"
      :class="{ 'border-primary bg-muted': over }"
      :disabled="busy !== null"
      @click="input?.click()"
      @dragover.prevent="over = true"
      @dragleave="over = false"
      @drop.prevent="event => { over = false; read(event.dataTransfer?.files) }"
    >
      <Loader2 v-if="busy" class="text-muted-foreground size-6 animate-spin" />
      <FileUp v-else class="text-muted-foreground size-6" />
      <span class="text-sm font-medium">{{ busy ?? 'Escolha ou arraste os arquivos do modelo' }}</span>
      <span class="text-muted-foreground text-xs">GLB, glTF, OBJ, FBX, STL ou um ZIP. Se as texturas vierem separadas, selecione tudo junto.</span>
    </button>
    <input ref="input" type="file" multiple class="hidden" :accept="ACCEPTED_FILES" data-testid="model-files" @change="event => { const el = event.target as HTMLInputElement; read(el.files); el.value = '' }">

    <p v-if="error" class="text-destructive text-sm" role="alert" data-testid="model-error">
      {{ error }}
    </p>

    <div v-if="bundle && bundle.models.length > 1" class="grid gap-1.5">
      <Label>Modelo ({{ bundle.models.length }} no arquivo)</Label>
      <Select :model-value="path" :disabled="busy !== null" @update:model-value="value => work('Abrindo…', () => open(String(value)))">
        <SelectTrigger class="w-full" data-testid="model-pick">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem v-for="option in bundle.models" :key="option" :value="option">
            {{ option.split('/').at(-1) }}
          </SelectItem>
        </SelectContent>
      </Select>
    </div>

    <form v-if="model && size" class="grid gap-5 md:grid-cols-[1fr_1fr]" @submit.prevent="save">
      <div class="grid content-start gap-2">
        <img :src="model.picture" alt="Prévia do modelo" class="bg-muted aspect-4/3 w-full rounded-lg object-contain" data-testid="model-preview">
        <div class="flex items-center gap-1.5 text-sm">
          <span class="text-muted-foreground mr-auto">Está deitado? Gire 90°</span>
          <Button v-for="axis in (['x', 'y', 'z'] as const)" :key="axis" type="button" size="xs" variant="outline" :disabled="busy !== null" :aria-label="`Girar em torno de ${axis.toUpperCase()}`" :data-testid="`model-turn-${axis}`" @click="turn(axis)">
            <RotateCw /> {{ axis.toUpperCase() }}
          </Button>
        </div>
      </div>
      <div class="grid content-start gap-4">
        <div class="grid gap-1.5">
          <Label for="model-name">Nome</Label>
          <Input id="model-name" v-model="name" maxlength="120" required data-testid="model-name" />
        </div>
        <div class="grid gap-1.5">
          <Label>Unidade do arquivo</Label>
          <div class="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Unidade do arquivo">
            <Button v-for="u in UNITS" :key="u.value" type="button" size="sm" :variant="unit === u.value ? 'selected' : 'outline'" role="radio" :aria-checked="unit === u.value" :data-testid="`model-unit-${u.value}`" @click="mmPerUnit = u.mm">
              {{ u.label }}
            </Button>
          </div>
        </div>
        <NumberField :model-value="size[1]" label="Altura" suffix="mm" :min="1" :max="20000" data-testid="model-height" @update:model-value="setHeight" />
        <p class="text-sm" :class="tooBig ? 'text-destructive' : 'text-muted-foreground'">
          Tamanho final: <span class="tabular-nums" data-testid="model-size">{{ formatDims(...size) }}</span>. {{ tooBig ? 'Passa do limite de 20 m: troque a unidade.' : 'Confira se faz sentido; dá para mudar depois.' }}
        </p>
        <p v-if="model.missing.length" class="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400">
          <TriangleAlert class="mt-0.5 size-4 shrink-0" />
          <span>Faltaram {{ model.missing.length }} texturas ({{ model.missing.slice(0, 3).join(', ') }}{{ model.missing.length > 3 ? '…' : '' }}). Envie-as junto para o modelo ficar completo.</span>
        </p>
        <Button type="submit" :disabled="busy !== null || tooBig" data-testid="model-save">
          Guardar e inserir
        </Button>
      </div>
    </form>
  </div>
</template>
