<script setup lang="ts">
import type { PartAxis } from '@/domain/furniture'
import { RotateCcw, RotateCw } from '@lucide/vue'
import { useLocalStorage } from '@vueuse/core'
import { Button } from '@/components/ui/button'

/** Turns the selection about each axis, by the step picked here (kept for the next time). */
defineProps<{
  /** "a peça", "o conjunto". */
  subject: string
}>()

const emit = defineEmits<{ turn: [axis: PartAxis, degrees: number] }>()

const STEPS = [15, 30, 45, 90]
const AXES = ['X', 'Y', 'Z'] as const
const step = useLocalStorage('designeron:turn-step', 90)
</script>

<template>
  <div class="grid gap-1.5" data-testid="turn-buttons">
    <div class="flex items-center gap-1" role="radiogroup" aria-label="Quanto girar por clique">
      <span class="text-muted-foreground mr-auto text-xs">Girar de</span>
      <Button
        v-for="degrees in STEPS"
        :key="degrees"
        size="xs"
        role="radio"
        :variant="step === degrees ? 'selected' : 'ghost'"
        :aria-checked="step === degrees"
        :data-testid="`turn-step-${degrees}`"
        @click="step = degrees"
      >
        {{ degrees }}°
      </Button>
    </div>
    <div class="grid grid-cols-3 gap-2">
      <div v-for="(name, axis) in AXES" :key="name" class="flex items-center justify-between rounded-lg border p-0.5">
        <Button
          size="icon-xs"
          variant="ghost"
          :aria-label="`Girar ${subject} ${step}° em torno de ${name}, no sentido horário`"
          :title="`${step}° em torno de ${name}, no sentido horário`"
          :data-testid="`turn-${name.toLowerCase()}-back`"
          @click="emit('turn', axis as PartAxis, -step)"
        >
          <RotateCw />
        </Button>
        <span class="text-xs font-medium">{{ name }}</span>
        <Button
          size="icon-xs"
          variant="ghost"
          :aria-label="`Girar ${subject} ${step}° em torno de ${name}, no sentido anti-horário`"
          :title="`${step}° em torno de ${name}, no sentido anti-horário`"
          :data-testid="`turn-${name.toLowerCase()}`"
          @click="emit('turn', axis as PartAxis, step)"
        >
          <RotateCcw />
        </Button>
      </div>
    </div>
  </div>
</template>
