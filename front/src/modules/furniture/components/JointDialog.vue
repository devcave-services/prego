<script setup lang="ts">
import type { Joint } from '@/engine'
import type { OverridePatch } from '@/domain/furniture'
import type { FasteningSettings, JoinMethod, JointOverride } from '@/types'
import { CircleAlert, CircleCheck, RotateCcw, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import NumberField from '@/components/NumberField.vue'
import OptionGrid from '@/components/editor/OptionGrid.vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formatNumber, jointMethodLabels } from '@/lib/format'
import { JOIN_METHOD_OPTIONS } from '@/lib/options'
import { FASTENER_COLORS } from '@/three/fasteners'

type Field = 'count' | 'diameter' | 'length'

/**
 * Forces how one joint is made: the method (or back to automatic), how many
 * fasteners and their size. Changes apply live, so the result below (and the
 * 3D markers) always shows what the engine designed with them.
 */
const props = defineProps<{
  joint: Joint
  override: JointOverride | undefined
  names: Map<string, string>
  fastening: FasteningSettings
}>()

const emit = defineEmits<{
  update: [patch: OverridePatch]
  reset: []
}>()

const open = defineModel<boolean>('open', { required: true })

/** What can be sized for each method, and the diameters sold. */
const FIELDS: Partial<Record<Joint['method'], { fields: Field[], diameters?: number[], unit?: string }>> = {
  screws: { fields: ['count', 'diameter', 'length'], diameters: [3.5, 4, 4.5, 5] },
  minifix: { fields: ['count'] },
  dowels: { fields: ['count', 'diameter', 'length'], diameters: [6, 8, 10] },
  nails: { fields: ['count', 'length'] },
  brackets: { fields: ['count'] },
  weld: { fields: ['count'], unit: 'cordões' },
  bolts: { fields: ['count', 'diameter', 'length'], diameters: [6, 8, 10] },
}

const COUNT_LABELS: Partial<Record<Joint['method'], string>> = {
  screws: 'Parafusos',
  minifix: 'Minifix',
  dowels: 'Cavilhas',
  nails: 'Pregos',
  brackets: 'Cantoneiras',
  weld: 'Cordões de solda',
  bolts: 'Parafusos com porca',
}

const name = (uid: string) => props.names.get(uid) ?? uid
const options = computed(() => JOIN_METHOD_OPTIONS.filter(o => props.joint.options?.includes(o.value)))
const sizing = computed(() => FIELDS[props.joint.method] ?? { fields: [] as Field[] })
const autoLabel = computed(() => (props.joint.auto ? jointMethodLabels[props.joint.auto] : ''))

const method = computed<JoinMethod | null>({
  get: () => props.override?.method ?? null,
  // A size typed for screws means nothing for dowels: switching method starts the sizes over...
  set: value => emit('update', { method: value, diameter_mm: null, length_mm: null }),
})

const tone = computed(() => ({
  error: { icon: CircleAlert, class: 'border-destructive/40 bg-destructive/5', iconClass: 'text-destructive' },
  warning: { icon: TriangleAlert, class: 'border-amber-500/40 bg-amber-500/5', iconClass: 'text-amber-500' },
  info: { icon: CircleCheck, class: 'border-emerald-500/30 bg-emerald-500/5', iconClass: 'text-emerald-500' },
  ok: { icon: CircleCheck, class: 'border-emerald-500/30 bg-emerald-500/5', iconClass: 'text-emerald-500' },
})[props.joint.level])

const spacingHint = computed(() => {
  switch (props.joint.method) {
    case 'screws':
    case 'weld':
      return `a cada ~${formatNumber(props.fastening.screw_spacing_mm)} mm`
    case 'nails':
      return `a cada ~${formatNumber(props.fastening.nail_spacing_mm)} mm`
    case 'bolts':
      return `a cada ~${formatNumber(props.fastening.screw_spacing_mm * 2)} mm`
    default:
      return 'pelo comprimento da junta'
  }
})

/** What the API accepts for a custom joint (the count is kept to a sensible 60). */
const LIMITS = { count: [1, 60], diameter_mm: [1, 30], length_mm: [5, 400] } as const

function setNumber(field: keyof typeof LIMITS, value: number | null) {
  const rounded = value === null ? null : field === 'count' ? Math.round(value) : Math.round(value * 10) / 10
  const [min, max] = LIMITS[field]
  emit('update', { [field]: rounded === null ? null : Math.min(max, Math.max(min, rounded)) })
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-2xl" data-testid="joint-dialog">
      <DialogHeader>
        <DialogTitle>Ligação: {{ name(joint.a) }} ↔ {{ name(joint.b) }}</DialogTitle>
        <DialogDescription>
          Escolha como estas duas peças se prendem. "Automático" segue a fixação padrão do móvel (aba Móvel) e o
          tipo de material.
        </DialogDescription>
      </DialogHeader>

      <div class="-mx-1 grid max-h-[65vh] gap-5 overflow-y-auto px-1 pb-1">
        <section class="grid gap-2">
          <h3 class="text-sm font-medium">
            Método
          </h3>
          <p v-if="joint.method === 'manual'" class="text-muted-foreground -mt-1 text-xs">
            Esta ligação usa as fixações que você pôs à mão. Escolha um método para somar os dois.
          </p>
          <OptionGrid
            v-model="method"
            :options="options"
            empty-label="Automático"
            :empty-hint="autoLabel ? `Agora: ${autoLabel}.` : undefined"
          />
        </section>

        <section v-if="sizing.fields.length" class="grid gap-2">
          <h3 class="text-sm font-medium">
            Quantidade e medidas
          </h3>
          <p class="text-muted-foreground -mt-1 text-xs">
            Em branco, o Martello decide: quantidade {{ spacingHint }}, medida pela espessura das peças.
          </p>
          <div class="grid gap-3 sm:grid-cols-3">
            <NumberField
              :model-value="override?.count ?? null"
              :label="COUNT_LABELS[joint.method] ?? 'Quantidade'"
              :placeholder="joint.fastener ? `auto (${joint.fastener.quantity})` : 'auto'"
              :suffix="sizing.unit"
              nullable
              :min="LIMITS.count[0]"
              :max="LIMITS.count[1]"
              data-testid="joint-count"
              @update:model-value="value => setNumber('count', value)"
            />
            <div v-if="sizing.fields.includes('diameter')" class="grid gap-1.5">
              <span class="text-muted-foreground text-xs">Diâmetro</span>
              <div class="bg-muted inline-flex h-9 rounded-lg p-0.5" role="radiogroup" aria-label="Diâmetro">
                <button
                  v-for="d in [null, ...(sizing.diameters ?? [])]"
                  :key="String(d)"
                  type="button"
                  role="radio"
                  :aria-checked="(override?.diameter_mm ?? null) === d"
                  class="text-muted-foreground hover:text-foreground flex-1 rounded-md px-1.5 text-xs font-medium tabular-nums"
                  :class="(override?.diameter_mm ?? null) === d ? 'bg-card text-foreground dark:bg-input/60 shadow-sm' : ''"
                  @click="setNumber('diameter_mm', d)"
                >
                  {{ d === null ? 'auto' : joint.method === 'bolts' ? `M${d}` : formatNumber(d, d % 1 ? 1 : 0) }}
                </button>
              </div>
            </div>
            <NumberField
              v-if="sizing.fields.includes('length')"
              :model-value="override?.length_mm ?? null"
              label="Comprimento"
              placeholder="auto"
              suffix="mm"
              nullable
              :min="LIMITS.length_mm[0]"
              :max="LIMITS.length_mm[1]"
              @update:model-value="value => setNumber('length_mm', value)"
            />
          </div>
        </section>

        <section class="grid gap-2">
          <h3 class="text-sm font-medium">
            Resultado
          </h3>
          <div class="flex gap-3 rounded-lg border px-3 py-2.5" :class="tone.class" data-testid="joint-result">
            <component :is="tone.icon" class="mt-0.5 size-4 shrink-0" :class="tone.iconClass" />
            <div class="min-w-0 flex-1 text-sm">
              <p class="font-medium">
                {{ jointMethodLabels[joint.method] }}
                <span v-if="joint.overridden" class="text-muted-foreground text-xs font-normal">· personalizado</span>
              </p>
              <ul class="mt-1 grid gap-0.5 text-xs">
                <li v-for="line in [joint.fastener, ...joint.extras].filter(l => l !== null)" :key="line!.spec" class="flex items-center gap-1.5 tabular-nums">
                  <span class="size-2 shrink-0 rounded-full" :style="{ background: FASTENER_COLORS[line!.kind] }" />
                  {{ formatNumber(line!.quantity) }} × {{ line!.spec }}
                </li>
              </ul>
              <ul v-if="joint.notes.length" class="text-muted-foreground mt-1.5 list-disc space-y-0.5 pl-4 text-xs">
                <li v-for="note in joint.notes" :key="note">
                  {{ note }}
                </li>
              </ul>
            </div>
          </div>
        </section>
      </div>

      <DialogFooter class="sm:justify-between">
        <Button variant="ghost" :disabled="!override" data-testid="joint-reset" @click="emit('reset')">
          <RotateCcw /> Voltar ao automático
        </Button>
        <Button @click="open = false">
          Concluir
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
