<script setup lang="ts">
import type { Material, MaterialTexture, TexturePreset } from '@/types'
import { ImagePlus, Loader2, X } from '@lucide/vue'
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'
import { api, ApiError } from '@/api'
import NumberField from '@/components/NumberField.vue'
import TexturePicker from '@/components/TexturePicker.vue'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { blankTexture, isTextured, presetOf, textureWidth } from '@/domain/material'
import { averageColor, shrinkImage } from '@/lib/images'
import { surfaceThumb } from '@/three/surfaces'
import { materialPreview } from '@/three/thumbnail'

/** How the material looks: a photographed texture or the user's own image, its real size, direction and shine, with a picture of the result. */
const props = defineProps<{
  /** The material being edited, for the picture. */
  sample: Material
  error?: string
}>()

const texture = defineModel<MaterialTexture | null>({ required: true })
const color = defineModel<string>('color', { required: true })

const MAX_IMAGE_PX = 2048
const DEFAULT_IMAGE_WIDTH_MM = 600

const preview = computed(() => materialPreview(props.sample))
const textured = computed(() => isTextured(texture.value))
const uploading = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

/** Without an image or a shine there's nothing to keep. */
function patch(changes: Partial<MaterialTexture>) {
  const next = { ...(texture.value ?? blankTexture()), ...changes }
  texture.value = next.image || next.preset || next.gloss != null ? next : null
}

const preset = computed({
  get: () => (texture.value?.image ? null : texture.value?.preset ?? null),
  set: (value: TexturePreset | null) => {
    patch({ preset: value, image: null, width_mm: null })
    const picked = presetOf(value)
    // Flat drawings (cut plan, lists) use the colour, so it follows the photo...
    if (picked)
      color.value = picked.color
  },
})

const gloss = computed({
  get: () => [Math.round((texture.value?.gloss ?? 0.4) * 100)],
  set: ([value]: number[]) => patch({ gloss: (value ?? 0) / 100 }),
})

async function upload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file)
    return

  uploading.value = true
  try {
    const image = await api.textures.upload(await shrinkImage(file, MAX_IMAGE_PX))
    patch({ image, preset: null, width_mm: texture.value?.width_mm ?? DEFAULT_IMAGE_WIDTH_MM })
    color.value = await averageColor(file) ?? color.value
  }
  catch (error) {
    toast.error('Não foi possível enviar a imagem.', { description: ApiError.from(error).describe() })
  }
  finally {
    uploading.value = false
  }
}
</script>

<template>
  <div class="grid gap-4 rounded-lg border p-3 sm:grid-cols-[13rem_1fr]" data-testid="texture-fields">
    <img :src="preview" alt="Como o material fica" class="bg-muted aspect-4/3 w-full rounded-md object-contain" data-testid="material-picture">

    <div class="grid content-start gap-3">
      <div class="grid gap-1.5">
        <Label>Textura</Label>
        <div class="flex gap-2">
          <div v-if="texture?.image" class="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg border px-2.5 text-sm">
            <img :src="surfaceThumb(texture) ?? undefined" alt="" class="size-5 rounded-full border border-black/10 object-cover">
            <span class="flex-1 truncate">Imagem própria</span>
            <button type="button" class="text-muted-foreground hover:text-foreground" aria-label="Remover imagem" @click="patch({ image: null, width_mm: null })">
              <X class="size-3.5" />
            </button>
          </div>
          <TexturePicker v-else v-model="preset" :empty-color="color" empty-label="Cor lisa" class="min-w-0 flex-1" data-testid="texture-picker" />
          <Button type="button" variant="outline" :disabled="uploading" @click="fileInput?.click()">
            <Loader2 v-if="uploading" class="animate-spin" /><ImagePlus v-else /> Enviar foto
          </Button>
          <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/webp" class="hidden" data-testid="texture-file" @change="upload">
        </div>
        <p v-if="error" class="text-destructive text-xs">
          {{ error }}
        </p>
      </div>

      <div v-if="textured && texture" class="grid grid-cols-2 items-end gap-3">
        <NumberField :model-value="texture.width_mm" label="Largura real da foto" suffix="mm" nullable :placeholder="String(textureWidth({ ...texture, width_mm: null }))" :min="10" :max="10000" @update:model-value="value => patch({ width_mm: value })" />
        <div class="grid gap-2 pb-1 text-xs">
          <label class="flex items-center gap-2">
            <Switch :model-value="texture.rotated" data-testid="texture-rotated" @update:model-value="value => patch({ rotated: value })" /> Veio atravessado
          </label>
          <label class="flex items-center gap-2">
            <Switch :model-value="texture.tint" @update:model-value="value => patch({ tint: value })" /> Tingir com a cor
          </label>
        </div>
      </div>

      <div class="grid gap-2">
        <div class="flex items-center justify-between text-xs">
          <span class="text-muted-foreground">Brilho</span>
          <button v-if="texture?.gloss != null" type="button" class="text-primary hover:underline" @click="patch({ gloss: null })">
            {{ Math.round(texture.gloss * 100) }}% · voltar ao natural
          </button>
          <span v-else class="text-muted-foreground">natural</span>
        </div>
        <Slider v-model="gloss" :min="0" :max="100" :step="5" aria-label="Brilho" data-testid="texture-gloss" />
        <div class="text-muted-foreground flex justify-between text-[10px]">
          <span>Fosco</span><span>Acetinado</span><span>Alto brilho</span>
        </div>
      </div>
    </div>
  </div>
</template>
