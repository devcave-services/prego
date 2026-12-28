<script setup lang="ts">
import type { MechanismFrame, PoseStatics } from '@/engine/kinematics'
import type { PhysicsState } from '@/modules/furniture/designer/useFurnitureMotion'
import type { SimulationReadout } from '@/physics/simulation'
import type { Mounting } from '@/types'
import { Archive, Atom, CircleAlert, CircleCheck, DoorOpen, LoaderCircle, RotateCcw, TriangleAlert, X } from '@lucide/vue'
import { computed } from 'vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { formatNumber } from '@/lib/format'

const props = defineProps<{
  frames: MechanismFrame[]
  values: Map<string, number>
  blockers: Map<string, string>
  /** Mechanisms the engine inferred (not saved in the furniture). */
  auto: Set<string>
  focus: string | null
  statics: PoseStatics | null
  physicsState: PhysicsState
  readout: SimulationReadout | null
  mounting: Mounting
  loadKg: number
}>()

const emit = defineEmits<{
  move: [uid: string, value: number]
  openAll: []
  closeAll: []
  reset: []
  close: []
  focus: [uid: string]
}>()

const physics = defineModel<boolean>('physics', { required: true })
const loaded = defineModel<boolean>('loaded', { required: true })
const push = defineModel<boolean>('push', { required: true })
const hold = defineModel<boolean>('hold', { required: true })

const focusName = computed(() => props.frames.find(f => f.uid === props.focus)?.name)

const tilt = computed(() => {
  const readout = props.readout
  if (!readout)
    return null

  return {
    stable: { label: 'Estável', class: 'text-emerald-600 dark:text-emerald-400' },
    tilting: { label: 'Inclinando', class: 'text-amber-600 dark:text-amber-400' },
    fallen: { label: 'Tombou', class: 'text-destructive' },
  }[readout.status]
})

const stability = computed(() => {
  const statics = props.statics
  if (!statics)
    return null

  if (statics.tipping) {
    const { factor, edge } = statics.tipping
    const ok = factor >= 1
    return {
      ok,
      warn: ok && factor < 1.5,
      title: ok ? 'Não tomba' : `Tomba para ${edge === 'frente' ? 'a frente' : edge === 'trás' ? 'trás' : `a ${edge}`}`,
      detail: Number.isFinite(factor) ? `fator ${formatNumber(factor, 2)} sobre a borda da ${edge} (mínimo 1)` : 'peso todo dentro da base',
    }
  }

  if (statics.anchorKgf !== null) {
    return {
      ok: true,
      warn: false,
      title: props.mounting === 'wall' ? 'Pendurado na parede' : 'Preso na parede',
      detail: statics.anchorKgf < 0.1
        ? 'as fixações quase não trabalham nesta posição'
        : `puxão de ~${formatNumber(statics.anchorKgf, 1)} kgf nas fixações de cima`,
    }
  }

  return null
})

function unit(frame: MechanismFrame): string {
  return frame.kind === 'hinge' ? '°' : ' mm'
}

function swingHint(swing: MechanismFrame['swing']): string | null {
  return swing === 'lift' ? 'pistão a gás' : swing === 'drop' ? 'compasso' : null
}
</script>

<template>
  <div class="bg-card/95 absolute top-14 right-3 bottom-3 flex w-76 flex-col overflow-hidden rounded-xl border shadow-lg backdrop-blur">
    <div class="flex items-start gap-2 border-b px-3 py-2.5">
      <div class="min-w-0 flex-1">
        <h3 class="text-sm font-semibold">
          Testar movimento
        </h3>
        <p class="text-muted-foreground text-[11px] leading-snug">
          Arraste portas e gavetas no 3D ou use os controles. A peça para quando bate em outra.
        </p>
      </div>
      <Button variant="ghost" size="icon-sm" aria-label="Voltar a editar" title="Voltar a editar (T)" @click="emit('close')">
        <X />
      </Button>
    </div>

    <div class="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
      <section class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <h4 class="text-xs font-medium">
            Portas e gavetas
          </h4>
          <div class="flex gap-1">
            <Button size="xs" variant="outline" :disabled="!frames.length" @click="emit('openAll')">
              Abrir tudo
            </Button>
            <Button size="xs" variant="outline" :disabled="!frames.length" @click="emit('closeAll')">
              Fechar
            </Button>
          </div>
        </div>

        <p v-if="!frames.length" class="text-muted-foreground rounded-md border border-dashed p-3 text-xs">
          Este móvel não tem portas nem gavetas. Ponha uma dobradiça ou corrediça na aba Peça, ou adicione uma porta ou gaveta pela aba Peças, à esquerda.
        </p>

        <div
          v-for="frame in frames"
          :key="frame.uid"
          class="space-y-1.5 rounded-md border px-2.5 py-2"
          :class="{ 'border-primary/50 bg-selected': frame.uid === focus }"
          @pointerdown="emit('focus', frame.uid)"
        >
          <div class="flex items-center gap-1.5 text-xs">
            <component :is="frame.kind === 'hinge' ? DoorOpen : Archive" class="text-muted-foreground size-3.5 shrink-0" />
            <span class="min-w-0 flex-1 truncate font-medium">{{ frame.name }}</span>
            <Badge v-if="auto.has(frame.uid)" variant="outline" class="h-4 px-1 text-[10px] font-normal" title="Inferida pela função da peça; fixe na aba Peça para editar">
              auto
            </Badge>
            <span class="tabular-nums">{{ formatNumber(values.get(frame.uid) ?? 0) }}{{ unit(frame) }}</span>
          </div>
          <Slider
            :model-value="[values.get(frame.uid) ?? 0]"
            :min="0"
            :max="frame.limit"
            :step="1"
            :aria-label="`Abertura de ${frame.name}`"
            @update:model-value="value => value && emit('move', frame.uid, value[0]!)"
          />
          <p v-if="blockers.get(frame.uid)" class="flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400">
            <TriangleAlert class="size-3 shrink-0" /> Parou: bate em {{ blockers.get(frame.uid) }}.
          </p>
          <p v-else class="text-muted-foreground text-[11px]">
            {{ frame.kind === 'hinge' ? `${frame.hinges} dobradiças · abre até ${formatNumber(frame.limit)}°` : `corrediça de ${formatNumber(frame.limit)} mm` }}<template v-if="swingHint(frame.swing)">
              · {{ swingHint(frame.swing) }}
            </template>
          </p>
        </div>
      </section>

      <section class="space-y-2.5">
        <h4 class="text-xs font-medium">
          Cargas
        </h4>
        <div class="flex items-center justify-between gap-2">
          <Label for="motion-load" class="text-xs font-normal">
            Pessoa apoiada ({{ formatNumber(loadKg) }} kg)
          </Label>
          <Switch id="motion-load" v-model="loaded" :disabled="!frames.length" />
        </div>
        <p v-if="loaded" class="text-muted-foreground -mt-1 text-[11px]">
          Na ponta de <strong class="text-foreground">{{ focusName ?? 'nenhuma peça' }}</strong>. Clique em outra porta ou gaveta para mudar.
        </p>
        <div class="flex items-center justify-between gap-2">
          <Label for="motion-push" class="text-xs font-normal" :class="{ 'text-muted-foreground': !physics }">
            Puxão no topo (5 kgf)
          </Label>
          <Switch id="motion-push" v-model="push" :disabled="!physics" />
        </div>
      </section>

      <section class="space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <Label for="motion-physics" class="flex items-center gap-1.5 text-xs font-medium">
            <Atom class="size-3.5" /> Física em tempo real
          </Label>
          <Switch id="motion-physics" v-model="physics" />
        </div>
        <p class="text-muted-foreground -mt-1 text-[11px]">
          Rapier (WebAssembly): gravidade, inércia, batidas e tombamento de verdade.
        </p>
        <template v-if="physics">
          <div v-if="physicsState === 'loading'" class="text-muted-foreground flex items-center gap-1.5 text-xs">
            <LoaderCircle class="size-3.5 animate-spin" /> Carregando o motor de física…
          </div>
          <template v-else>
            <div class="flex items-center justify-between gap-2">
              <Label for="motion-hold" class="text-xs font-normal">
                Segurar com a mão
              </Label>
              <Switch id="motion-hold" v-model="hold" />
            </div>
            <div v-if="readout && tilt" class="bg-muted/50 flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs">
              <span>Inclinação {{ formatNumber(readout.tiltDeg, 1) }}°</span>
              <span class="font-medium" :class="tilt.class">{{ tilt.label }}</span>
            </div>
            <Button size="xs" variant="outline" class="w-full" @click="emit('reset')">
              <RotateCcw /> Reiniciar (fechar e endireitar)
            </Button>
          </template>
        </template>
      </section>

      <section v-if="statics" class="space-y-2">
        <h4 class="text-xs font-medium">
          Nesta posição
        </h4>

        <div v-if="stability" class="flex gap-2 rounded-md border px-2.5 py-2 text-xs">
          <CircleCheck v-if="stability.ok && !stability.warn" class="mt-px size-3.5 shrink-0 text-emerald-600" />
          <TriangleAlert v-else-if="stability.ok" class="mt-px size-3.5 shrink-0 text-amber-500" />
          <CircleAlert v-else class="text-destructive mt-px size-3.5 shrink-0" />
          <div>
            <p class="font-medium">
              {{ stability.title }}
            </p>
            <p class="text-muted-foreground text-[11px]">
              {{ stability.detail }}
            </p>
          </div>
        </div>

        <div v-for="hinge in statics.hinges" :key="hinge.uid" class="flex gap-2 rounded-md border px-2.5 py-2 text-xs">
          <CircleCheck v-if="hinge.ok" class="mt-px size-3.5 shrink-0 text-emerald-600" />
          <CircleAlert v-else class="text-destructive mt-px size-3.5 shrink-0" />
          <div class="min-w-0">
            <p class="font-medium">
              {{ hinge.name }}: {{ hinge.ok ? 'dobradiças aguentam' : 'dobradiça arranca' }}
            </p>
            <p class="text-muted-foreground text-[11px]">
              A de cima é puxada com {{ formatNumber(hinge.pullKgf, 1) }} kgf (limite ~{{ formatNumber(hinge.capacityKgf, 1) }}); cada uma segura {{ formatNumber(hinge.shearKgf, 1) }} kg.
            </p>
            <p v-if="hinge.holdNm > 0.05" class="text-muted-foreground text-[11px]">
              A gravidade gira a porta com {{ formatNumber(hinge.holdNm, 1) }} N·m: precisa de {{ hinge.swing === 'drop' ? 'compasso' : 'pistão' }} para ficar aberta.
            </p>
          </div>
        </div>

        <div v-for="slide in statics.slides" :key="slide.uid" class="flex gap-2 rounded-md border px-2.5 py-2 text-xs">
          <CircleCheck v-if="slide.ok" class="mt-px size-3.5 shrink-0 text-emerald-600" />
          <TriangleAlert v-else class="mt-px size-3.5 shrink-0 text-amber-500" />
          <div>
            <p class="font-medium">
              {{ slide.name }}
            </p>
            <p class="text-muted-foreground text-[11px]">
              {{ formatNumber(slide.loadKg, 1) }} kg nas corrediças (aguentam ~{{ formatNumber(slide.ratingKg) }} kg o par).
            </p>
          </div>
        </div>

        <p class="text-muted-foreground text-[10px] leading-snug">
          Estimativas para conferir o projeto; não substituem teste com o móvel montado.
        </p>
      </section>
    </div>
  </div>
</template>
