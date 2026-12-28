<script setup lang="ts">
import type { ModuleBuild } from '@/composables/useModuleBuild'
import type { Material, Param } from '@/types'
import { refDebounced } from '@vueuse/core'
import { Loader2, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import ColorSwatch from '@/components/ColorSwatch.vue'
import NumberField from '@/components/NumberField.vue'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { SIZE_FIELDS } from '@/composables/useModuleBuild'
import { MaterialSpec } from '@/domain/material'
import { MODULE_SIZE_LIMITS } from '@/domain/modules'
import { useMaterialsStore } from '@/stores'
import { moduleThumbnail } from '@/three/thumbnail'

/** Size, options and materials of a module, with a picture of how it comes out and what the analysis finds. */
const props = defineProps<{ build: ModuleBuild }>()

const AUTO = 'auto'
const MOST_PROBLEMS = 3

const { choice, params, result, error, problems, building, least } = props.build
const materials = useMaterialsStore()

const panels = computed(() => materials.cuttable.filter(m => MaterialSpec.of(m).suitsCarcass))
const backs = computed(() => materials.cuttable.filter(m => m.kind === 'sheet' && !MaterialSpec.of(m).isGlass))
const slots = computed<Array<{ key: 'material_id' | 'back_material_id', label: string, options: Material[] }>>(() => [
  { key: 'material_id', label: 'Material principal', options: panels.value },
  { key: 'back_material_id', label: 'Fundo', options: backs.value },
])

const shown = refDebounced(result, 100)
const picture = computed(() => (shown.value ? moduleThumbnail(shown.value, materials.byId) : null))

function isSwitch({ min, max }: Param): boolean {
  return min === 0 && max === 1
}

function setParam({ key }: Param, value: number) {
  choice.value = { ...choice.value, params: { ...choice.value.params, [key]: value } }
}
</script>

<template>
  <div class="grid content-start gap-4">
    <div class="bg-muted/60 relative aspect-4/3 overflow-hidden rounded-lg border">
      <img v-if="picture && !error" :src="picture" alt="" class="size-full object-contain" data-testid="customize-picture">
      <p v-else-if="error" class="text-muted-foreground grid size-full place-content-center p-6 text-center text-sm" data-testid="customize-error">
        {{ error }}
      </p>
      <Loader2 v-if="building" class="text-muted-foreground absolute top-2 right-2 size-4 animate-spin" />
    </div>

    <div class="grid grid-cols-3 gap-2">
      <NumberField
        v-for="field in SIZE_FIELDS"
        :key="field.key"
        :model-value="choice[field.key]"
        :label="field.label"
        suffix="mm"
        :min="least(field.key)"
        :max="MODULE_SIZE_LIMITS.max"
        :data-testid="`customize-${field.key}`"
        @update:model-value="value => choice = { ...choice, [field.key]: value ?? 0 }"
      />
    </div>

    <div v-if="params.length" class="grid grid-cols-2 gap-x-3 gap-y-2">
      <template v-for="param in params" :key="param.key">
        <Label v-if="isSwitch(param)" class="flex items-center gap-2 self-end py-2 text-xs font-normal">
          <Switch :model-value="(choice.params[param.key] ?? param.default) > 0" :data-testid="`param-${param.key}`" @update:model-value="on => setParam(param, on ? 1 : 0)" />
          {{ param.label }}
        </Label>
        <NumberField
          v-else
          :model-value="choice.params[param.key] ?? param.default"
          :label="param.label"
          :min="param.min"
          :max="param.max"
          :data-testid="`param-${param.key}`"
          @update:model-value="value => setParam(param, Math.min(param.max, Math.max(param.min, Math.round(value ?? param.default))))"
        />
      </template>
    </div>

    <div class="grid gap-3 sm:grid-cols-2">
      <div v-for="slot in slots" :key="slot.key" class="grid min-w-0 gap-1.5">
        <Label class="text-muted-foreground text-xs">{{ slot.label }}</Label>
        <Select :model-value="choice[slot.key] === null ? AUTO : String(choice[slot.key])" @update:model-value="value => choice = { ...choice, [slot.key]: value === AUTO ? null : Number(value) }">
          <SelectTrigger class="w-full min-w-0" :data-testid="`customize-${slot.key}`">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem :value="AUTO">
              Automático
            </SelectItem>
            <SelectItem v-for="m in slot.options" :key="m.id" :value="String(m.id)">
              <ColorSwatch :color="m.color" :texture="m.texture" /> {{ m.name }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>

    <div v-if="problems.length" class="grid gap-1 rounded-lg border border-amber-500/40 bg-amber-500/5 p-2.5 text-xs" data-testid="customize-problems">
      <p class="flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-400">
        <TriangleAlert class="size-3.5" /> A análise aponta com estas medidas:
      </p>
      <p v-for="(problem, i) in problems.slice(0, MOST_PROBLEMS)" :key="i" class="text-muted-foreground leading-snug">
        {{ problem.message }}
      </p>
      <p v-if="problems.length > MOST_PROBLEMS" class="text-muted-foreground">
        E mais {{ problems.length - MOST_PROBLEMS }}.
      </p>
    </div>
  </div>
</template>
