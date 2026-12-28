<script setup lang="ts">
import type { PresetInfo } from '@/domain/material'
import type { TexturePreset } from '@/types'
import { ChevronsUpDown } from '@lucide/vue'
import { computed, ref } from 'vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { presetOf, TEXTURE_PRESETS } from '@/domain/material'
import { surfaceThumb } from '@/three/surfaces'

/** Picks one of the photographed surfaces, or none, from a dialog of pictures. */
const props = withDefaults(defineProps<{
  title?: string
  emptyLabel?: string
  /** Colour shown on the "none" card. */
  emptyColor?: string
}>(), {
  title: 'Texturas',
  emptyLabel: 'Sem textura',
})

defineOptions({ inheritAttrs: false })

const model = defineModel<TexturePreset | null>({ required: true })
const open = ref(false)

const current = computed(() => presetOf(model.value))
const groups = computed(() => {
  const found = new Map<string, PresetInfo[]>()
  for (const preset of TEXTURE_PRESETS)
    found.set(preset.group, [...found.get(preset.group) ?? [], preset])

  return [...found]
})

function pick(value: TexturePreset | null) {
  model.value = value
  open.value = false
}

const thumb = (preset: TexturePreset) => surfaceThumb({ preset, image: null }) ?? undefined
</script>

<template>
  <Button type="button" variant="outline" class="w-full justify-between px-2.5 font-normal" v-bind="$attrs" @click="open = true">
    <span class="flex min-w-0 items-center gap-2">
      <img v-if="current" :src="thumb(current.value)" alt="" class="size-5 shrink-0 rounded-full border border-black/10 object-cover">
      <span v-else class="size-5 shrink-0 rounded-full border border-black/10" :style="{ backgroundColor: props.emptyColor }" />
      <span class="truncate">{{ current?.label ?? emptyLabel }}</span>
    </span>
    <ChevronsUpDown class="text-muted-foreground size-3.5" />
  </Button>

  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription>Fotos em escala real: o desenho mantém o tamanho verdadeiro em qualquer medida.</DialogDescription>
      </DialogHeader>
      <div class="grid max-h-[65vh] gap-4 overflow-y-auto p-0.5">
        <button
          type="button"
          class="hover:bg-accent flex items-center gap-3 rounded-lg border p-2 text-left text-sm"
          :class="!model && 'ring-primary ring-2'"
          data-testid="texture-none"
          @click="pick(null)"
        >
          <span class="size-8 rounded-full border border-black/10" :style="{ backgroundColor: props.emptyColor }" />
          {{ emptyLabel }}
        </button>
        <section v-for="[group, presets] in groups" :key="group" class="grid gap-2">
          <h3 class="text-muted-foreground text-xs font-medium">
            {{ group }}
          </h3>
          <div class="grid grid-cols-3 gap-2 sm:grid-cols-5">
            <button
              v-for="preset in presets"
              :key="preset.value"
              type="button"
              class="hover:border-primary focus-visible:ring-ring overflow-hidden rounded-lg border text-left outline-none focus-visible:ring-2"
              :class="model === preset.value && 'ring-primary ring-2'"
              :aria-pressed="model === preset.value"
              :data-testid="`texture-${preset.value}`"
              @click="pick(preset.value)"
            >
              <img :src="thumb(preset.value)" :alt="preset.label" class="aspect-square w-full object-cover" loading="lazy">
              <span class="block truncate px-2 py-1 text-xs">{{ preset.label }}</span>
            </button>
          </div>
        </section>
      </div>
    </DialogContent>
  </Dialog>
</template>
