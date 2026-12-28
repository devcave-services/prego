<script setup lang="ts">
import type { BuildTool, WallHeight } from '@/modules/house/buildTools'
import type { LightKind } from '@/types'
import { computed } from 'vue'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { LIGHT_KIND_OPTIONS } from '@/lib/options'
import { BUILD_TOOLS } from '@/modules/house/buildTools'

/** The building tools at the bottom of the plan, with what the chosen one does. */
const tool = defineModel<BuildTool>('tool', { required: true })
const wallHeight = defineModel<WallHeight>('wallHeight', { required: true })

const lightKind = defineModel<LightKind>('lightKind', { required: true })

const current = computed(() => BUILD_TOOLS.find(t => t.value === tool.value)!)
const HEIGHTS: Array<{ value: WallHeight, label: string }> = [
  { value: 'full', label: 'Inteira' },
  { value: 'half', label: 'Meia (1,1 m)' },
]
</script>

<template>
  <div class="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex flex-col items-center gap-1.5">
    <div v-if="tool !== 'select'" class="bg-card/90 pointer-events-auto flex max-w-full flex-wrap items-center gap-2 rounded-xl border px-3.5 py-1.5 text-xs shadow-sm backdrop-blur" data-testid="build-hint">
      <span>{{ current.hint }}</span>
      <span v-if="tool === 'wall'" class="flex items-center gap-0.5" role="radiogroup" aria-label="Altura da parede">
        <Button
          v-for="h in HEIGHTS"
          :key="h.value"
          size="xs"
          :variant="wallHeight === h.value ? 'selected' : 'ghost'"
          role="radio"
          :aria-checked="wallHeight === h.value"
          :data-testid="`wall-${h.value}`"
          @click="wallHeight = h.value"
        >{{ h.label }}</Button>
      </span>
      <span v-if="tool === 'light'" class="flex flex-wrap items-center gap-0.5" role="radiogroup" aria-label="Tipo de luminária">
        <Button
          v-for="option in LIGHT_KIND_OPTIONS"
          :key="option.value"
          size="xs"
          :variant="lightKind === option.value ? 'selected' : 'ghost'"
          role="radio"
          :aria-checked="lightKind === option.value"
          :title="option.hint"
          :data-testid="`light-kind-${option.value}`"
          @click="lightKind = option.value"
        ><component :is="option.icon" /> {{ option.short ?? option.label }}</Button>
      </span>
      <span class="text-muted-foreground"><template v-if="tool === 'light'">Shift solta do ímã · </template><template v-if="tool === 'room' || tool === 'wall'">Shift solta da grade · </template>botão direito move a vista · Esc sai</span>
    </div>
    <div class="bg-card/90 pointer-events-auto flex items-center gap-0.5 rounded-xl border p-1.5 shadow-lg backdrop-blur" role="toolbar" aria-label="Construir">
      <template v-for="t in BUILD_TOOLS" :key="t.value">
        <Tooltip>
          <TooltipTrigger as-child>
            <button
              type="button"
              class="flex w-15 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] transition-colors"
              :class="tool === t.value ? 'bg-primary text-primary-foreground' : 'hover:bg-muted text-foreground'"
              :aria-pressed="tool === t.value"
              :data-testid="`build-${t.value}`"
              @click="tool = t.value"
            >
              <component :is="t.icon" class="size-4" />
              {{ t.label }}
            </button>
          </TooltipTrigger>
          <TooltipContent side="top" class="max-w-64">{{ t.hint }} <kbd class="ml-1 opacity-70">{{ t.key }}</kbd></TooltipContent>
        </Tooltip>
        <div v-if="t.value === 'select' || t.value === 'passage' || t.value === 'light'" class="bg-border mx-0.5 h-8 w-px" />
      </template>
    </div>
  </div>
</template>
