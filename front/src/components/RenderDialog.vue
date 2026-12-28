<script setup lang="ts">
import type { LightMood } from '@/three/environment'
import type { RenderContent } from '@/three/render/content'
import type { RenderMode } from '@/three/render/SceneRenderer'
import type { TexturePreset } from '@/types'
import { Aperture, Download, Lamp, Loader2, Sun, Zap } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'
import { toast } from 'vue-sonner'
import TexturePicker from '@/components/TexturePicker.vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { SceneRenderer } from '@/three/render/SceneRenderer'

/** Pictures of a furniture or a house: pick the light, the floor and the angle, let it refine, and save it. */
const props = defineProps<{
  /** Builds what will be photographed; called again when the walls option changes. */
  build: (options: { fullWalls: boolean }) => Promise<RenderContent>
  /** File name, without extension. */
  name: string
}>()

const open = defineModel<boolean>('open', { required: true })

const MOODS: Array<{ value: LightMood, label: string, icon: typeof Sun }> = [
  { value: 'studio', label: 'Estúdio', icon: Aperture },
  { value: 'day', label: 'Dia', icon: Sun },
  { value: 'evening', label: 'Noite', icon: Lamp },
]
const QUALITIES = [
  { value: '60', label: 'Rascunho' },
  { value: '250', label: 'Boa' },
  { value: '1000', label: 'Máxima' },
]
const SIZES = [
  { value: '1280x720', label: 'HD · 1280 × 720' },
  { value: '1920x1080', label: 'Full HD · 1920 × 1080' },
  { value: '2560x1440', label: '2K · 2560 × 1440' },
  { value: '1440x1440', label: 'Quadrada · 1440 × 1440' },
  { value: '1080x1350', label: 'Retrato · 1080 × 1350' },
]

const canvas = ref<HTMLCanvasElement | null>(null)
const renderer = shallowRef<SceneRenderer | null>(null)
const content = shallowRef<RenderContent | null>(null)
const loading = ref(false)
const samples = ref(0)
const mode = ref<RenderMode>('fast')
const quality = ref('250')
const size = ref('1280x720')
const view = ref('')
const fullWalls = ref(false)
const stage = reactive({ mood: 'studio' as LightMood, floor: 'light_oak' as TexturePreset | null, wall: '#e7e4de', lamps: true })

const target = computed(() => Number(quality.value))
const progress = computed(() => Math.round((samples.value / target.value) * 100))
const dimensions = computed(() => size.value.split('x').map(Number) as [number, number])

watch(open, async (isOpen) => {
  if (!isOpen) {
    close()
    return
  }
  await nextTick()
  if (!canvas.value)
    return

  mode.value = 'fast'
  const created = new SceneRenderer(canvas.value)
  created.onProgress = value => (samples.value = value)
  created.onError = () => {
    mode.value = 'fast'
    toast.error('O modo realista não funciona neste navegador ou placa de vídeo.', { description: 'O modo rápido continua disponível.' })
  }
  created.setSize(...dimensions.value)
  created.setSamples(target.value)
  renderer.value = created
  await load(true)
})

async function load(resetView: boolean) {
  const current = renderer.value
  if (!current)
    return

  loading.value = true
  try {
    const built = await props.build({ fullWalls: fullWalls.value })
    if (renderer.value !== current)
      return
    content.value = built
    current.setContent(built)
    await current.setStage(stage)
    if (resetView || !built.views.some(v => v.id === view.value))
      view.value = built.views[0]!.id
    if (resetView)
      look()
  }
  finally {
    loading.value = false
  }
}

function look() {
  const picked = content.value?.views.find(v => v.id === view.value)
  if (picked)
    renderer.value?.look(picked)
}

function close() {
  renderer.value?.dispose()
  renderer.value = null
  content.value = null
  samples.value = 0
}

async function pickView(id: string) {
  view.value = id
  // A corner of a room only makes sense with its walls up...
  if (id !== content.value?.views[0]?.id && content.value?.views.find(v => v.id === id)?.label.startsWith('Dentro') && !fullWalls.value)
    fullWalls.value = true
  look()
}

watch(stage, () => void renderer.value?.setStage(stage))
watch(fullWalls, () => void load(false))
watch(mode, value => renderer.value?.setMode(value))
watch(target, value => renderer.value?.setSamples(value))
watch(size, () => renderer.value?.setSize(...dimensions.value))
onBeforeUnmount(close)

async function save() {
  const blob = await renderer.value?.toBlob()
  if (!blob) {
    toast.error('Não foi possível gerar a imagem.')
    return
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `${props.name.trim().replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() || 'render'}.png`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="flex h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[96vw]" data-testid="render-dialog">
      <DialogHeader class="border-b px-4 py-3">
        <DialogTitle>Renderizar</DialogTitle>
        <DialogDescription>Arraste para girar, use a roda para aproximar. A imagem é salva como está na tela.</DialogDescription>
      </DialogHeader>

      <div class="flex min-h-0 flex-1 flex-col md:flex-row">
        <div class="bg-muted relative flex min-h-0 min-w-0 flex-1 items-center justify-center p-3">
          <canvas ref="canvas" class="max-h-full max-w-full rounded-md shadow-lg outline-none" :style="{ aspectRatio: dimensions.join(' / ') }" data-testid="render-canvas" />
          <div v-if="loading" class="absolute inset-0 flex items-center justify-center">
            <span class="bg-card flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm shadow"><Loader2 class="size-4 animate-spin" /> Preparando a cena…</span>
          </div>
          <div v-if="mode === 'traced' && !loading" class="bg-card/90 absolute bottom-5 left-1/2 flex w-72 -translate-x-1/2 items-center gap-3 rounded-xl border px-4 py-2 text-xs shadow" data-testid="render-progress" :data-samples="samples">
            <div class="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
              <div class="bg-primary h-full transition-[width]" :style="{ width: `${progress}%` }" />
            </div>
            <span class="tabular-nums">{{ progress >= 100 ? 'Pronta' : samples ? `${progress}%` : 'Iniciando…' }}</span>
          </div>
        </div>

        <aside class="grid w-full shrink-0 content-start gap-5 overflow-y-auto border-t p-4 md:w-72 md:border-t-0 md:border-l">
          <div class="grid gap-1.5">
            <Label>Modo</Label>
            <div class="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Modo">
              <Button :variant="mode === 'fast' ? 'selected' : 'outline'" role="radio" :aria-checked="mode === 'fast'" data-testid="render-fast" @click="mode = 'fast'">
                <Zap /> Rápido
              </Button>
              <Button :variant="mode === 'traced' ? 'selected' : 'outline'" role="radio" :aria-checked="mode === 'traced'" data-testid="render-traced" @click="mode = 'traced'">
                <Aperture /> Realista
              </Button>
            </div>
            <p class="text-muted-foreground text-xs">
              {{ mode === 'fast' ? 'Instantâneo, com luz aproximada.' : 'Segue os raios de luz: começa granulado e vai limpando. Mexer na câmera recomeça.' }}
            </p>
          </div>

          <div v-if="mode === 'traced'" class="grid gap-1.5">
            <Label>Qualidade</Label>
            <Select v-model="quality">
              <SelectTrigger class="w-full" data-testid="render-quality">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="q in QUALITIES" :key="q.value" :value="q.value">
                  {{ q.label }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div class="grid gap-1.5">
            <Label>Luz</Label>
            <div class="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Luz">
              <Button v-for="m in MOODS" :key="m.value" size="sm" :variant="stage.mood === m.value ? 'selected' : 'outline'" class="h-auto flex-col gap-1 py-2" role="radio" :aria-checked="stage.mood === m.value" :data-testid="`render-${m.value}`" @click="stage.mood = m.value">
                <component :is="m.icon" /> {{ m.label }}
              </Button>
            </div>
          </div>

          <div v-if="content" class="grid gap-1.5">
            <Label>Ângulo</Label>
            <Select :model-value="view" @update:model-value="value => pickView(String(value))">
              <SelectTrigger class="w-full" data-testid="render-view">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="v in content.views" :key="v.id" :value="v.id">
                  {{ v.label }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <template v-if="content?.studio">
            <div class="grid gap-1.5">
              <Label>Piso</Label>
              <TexturePicker v-model="stage.floor" title="Piso da cena" empty-label="Liso" empty-color="#d9d5cd" />
            </div>
            <div class="flex items-center justify-between">
              <Label for="render-wall">Cor da parede</Label>
              <input id="render-wall" v-model.lazy="stage.wall" type="color" class="border-input h-8 w-10 cursor-pointer rounded-lg border bg-transparent p-0.5">
            </div>
          </template>
          <template v-else-if="content">
            <label class="flex items-center justify-between text-sm">
              Paredes inteiras <Switch v-model="fullWalls" data-testid="render-walls" />
            </label>
            <label v-if="content.lamps" class="flex items-center justify-between text-sm">
              Luminárias acesas <Switch v-model="stage.lamps" data-testid="render-lamps" />
            </label>
          </template>

          <div class="grid gap-1.5">
            <Label>Tamanho</Label>
            <Select v-model="size">
              <SelectTrigger class="w-full" data-testid="render-size">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="s in SIZES" :key="s.value" :value="s.value">
                  {{ s.label }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Button :disabled="loading" data-testid="render-save" @click="save">
            <Download /> Salvar PNG
          </Button>
        </aside>
      </div>
    </DialogContent>
  </Dialog>
</template>
