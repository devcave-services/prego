<script setup lang="ts">
import type { Assembly, Recipe } from '@/types'
import { watchDebounced } from '@vueuse/core'
import { CircleAlert, Loader2 } from '@lucide/vue'
import { computed, ref, shallowRef, useId, watch } from 'vue'
import { api, ApiError, isBuilt } from '@/api'
import ShapeIcon from '@/components/ShapeIcon.vue'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { moduleShape } from '@/lib/shapes'

/** A recipe written as JSON, with a drawing of what the API makes of it at this size. */
const props = defineProps<{ size: [number, number, number] }>()
const recipe = defineModel<Recipe>({ required: true })
/** Whether what is written can be read as a recipe; until then the model keeps the last one that could. */
const valid = defineModel<boolean>('valid', { required: true })

const TYPING_MS = 400
/** What the formulas can use, besides the recipe's own params and variables. */
const NAMES = [
  { names: 'W, H, D', meaning: 'largura, altura e profundidade' },
  { names: 't, back, wood, glass', meaning: 'espessuras da chapa, do fundo, da madeira e do vidro' },
  { names: 'wood_width, tube_w, tube_h', meaning: 'largura da tábua e seção do tubo' },
  { names: 'gap, edge, clearance', meaning: 'folga entre portas, na borda e da corrediça' },
  { names: 'has_tube, has_glass, has_host', meaning: '1 quando existe, 0 quando não' },
  { names: 'own_w, own_h, own_d', meaning: 'medidas digitadas na peça, 0 em branco' },
  { names: 'i, n', meaning: 'número da repetição, desde 0 e desde 1' },
]

const id = useId()
const text = ref(written(recipe.value))
const buildError = ref<string | null>(null)
const assembly = shallowRef<Assembly | null>(null)
const building = ref(false)
let latest = 0

const typed = computed<{ recipe: Recipe | null, error: string | null }>(() => {
  try {
    return { recipe: JSON.parse(text.value), error: null }
  }
  catch (failure) {
    return { recipe: null, error: `Não é um JSON válido: ${(failure as Error).message}` }
  }
})
const error = computed(() => typed.value.error ?? buildError.value)
const shape = computed(() => (assembly.value && !error.value ? moduleShape(assembly.value, new Map()) : null))

watch(typed, ({ recipe: read }) => {
  valid.value = read !== null
  if (read)
    recipe.value = read
})
// Another record was opened...
watch(recipe, (opened) => {
  if (written(opened) !== written(typed.value.recipe))
    text.value = written(opened)
})
watchDebounced([recipe, () => props.size], preview, { debounce: TYPING_MS, immediate: true })

function written(value: Recipe | null): string {
  return JSON.stringify(value, null, 2)
}

async function preview() {
  const request = ++latest
  const [width_mm, height_mm, depth_mm] = props.size
  building.value = true
  try {
    const [build] = await api.builds.create([{ recipe: recipe.value, width_mm, height_mm, depth_mm, sketch: true }])
    if (request !== latest)
      return
    assembly.value = isBuilt(build!) ? build : null
    buildError.value = isBuilt(build!) ? null : build!.error
  }
  catch (failure) {
    if (request === latest)
      buildError.value = ApiError.from(failure).describe()
  }
  finally {
    building.value = false
  }
}
</script>

<template>
  <div class="grid gap-3 md:grid-cols-[1fr_13rem]" data-testid="recipe-editor">
    <div class="grid min-w-0 content-start gap-1.5">
      <Label :for="id">Receita</Label>
      <Textarea :id="id" v-model="text" spellcheck="false" rows="18" class="max-h-[50svh] font-mono text-xs leading-relaxed" :aria-invalid="error ? true : undefined" data-testid="recipe-text" />
      <p v-if="error" class="text-destructive flex gap-1.5 text-xs" data-testid="recipe-error">
        <CircleAlert class="mt-0.5 size-3.5 shrink-0" /> {{ error }}
      </p>
    </div>
    <div class="grid content-start gap-3">
      <div class="bg-card relative grid aspect-square place-items-center rounded-lg border p-3">
        <ShapeIcon v-if="shape" :shape="shape" class="size-full" data-testid="recipe-picture" />
        <Loader2 v-if="building" class="text-muted-foreground absolute top-2 right-2 size-4 animate-spin" />
      </div>
      <dl class="text-muted-foreground grid gap-1.5 text-[11px] leading-snug">
        <div v-for="item in NAMES" :key="item.names">
          <dt class="text-foreground font-mono">
            {{ item.names }}
          </dt>
          <dd>{{ item.meaning }}</dd>
        </div>
      </dl>
    </div>
  </div>
</template>
