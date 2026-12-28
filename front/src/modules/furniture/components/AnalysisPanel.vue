<script setup lang="ts">
import type { Analysis, Check, FaceShift } from '@/engine'
import type { LoadProfile, Mounting } from '@/types'
import { ChevronDown, Wand2 } from '@lucide/vue'
import { computed, ref } from 'vue'
import AnalysisStatus from '@/components/editor/AnalysisStatus.vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import IssueCard from '@/components/editor/IssueCard.vue'
import PropertyField from '@/components/editor/PropertyField.vue'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/lib/format'
import { LOAD_PROFILE_OPTIONS, MOUNTING_OPTIONS } from '@/lib/options'

const props = defineProps<{
  analysis: Analysis
  names: Map<string, string>
}>()

const emit = defineEmits<{
  selectPart: [uid: string]
  /** Move these faces to solve one or more of the problems. */
  fix: [shifts: FaceShift[]]
}>()

const mounting = defineModel<Mounting>('mounting', { required: true })
const loadProfile = defineModel<LoadProfile>('loadProfile', { required: true })

const showPassed = ref(false)

const errors = computed(() => props.analysis.checks.filter(c => c.level === 'error'))
const warnings = computed(() => props.analysis.checks.filter(c => c.level === 'warning'))
const passed = computed(() => props.analysis.checks.filter(c => c.level === 'info'))
const fixable = computed(() => [...errors.value, ...warnings.value].filter(c => c.fix))
const structural = computed(() => props.analysis.joints.filter(j => j.structural && j.b !== 'floor').length)

const statusTexts = {
  error: { title: '{n} problema(s) impede(m) a montagem', text: 'Corrija os itens em vermelho antes de produzir.' },
  warning: { title: 'Monta, com {n} ressalva(s)', text: 'Funciona, mas vale rever os alertas.' },
  ok: { title: 'Tudo preso e dentro dos limites', text: 'Nenhum problema encontrado nas verificações.' },
}

function partsOf(check: Check) {
  return check.part_uids.slice(0, 6).map(uid => ({ uid, name: props.names.get(uid) ?? uid }))
}
</script>

<template>
  <div class="grid gap-4">
    <AnalysisStatus :errors="errors.length" :warnings="warnings.length" :texts="statusTexts" />

    <dl class="grid grid-cols-2 gap-2 text-xs">
      <div class="bg-muted/50 rounded-lg px-3 py-2">
        <dt class="text-muted-foreground">
          Peso do móvel
        </dt>
        <dd class="text-base font-semibold tabular-nums">
          ~{{ formatNumber(analysis.stats.weight_kg, 1) }} kg
        </dd>
      </div>
      <div class="bg-muted/50 rounded-lg px-3 py-2">
        <dt class="text-muted-foreground">
          Carga prevista
        </dt>
        <dd class="text-base font-semibold tabular-nums">
          ~{{ formatNumber(analysis.stats.content_kg) }} kg
        </dd>
      </div>
      <div class="bg-muted/50 rounded-lg px-3 py-2">
        <dt class="text-muted-foreground">
          Juntas
        </dt>
        <dd class="text-base font-semibold tabular-nums">
          {{ structural }}
        </dd>
      </div>
      <div class="bg-muted/50 rounded-lg px-3 py-2">
        <dt class="text-muted-foreground">
          Ferragens
        </dt>
        <dd class="text-base font-semibold tabular-nums">
          {{ formatNumber(analysis.stats.fasteners) }}
        </dd>
      </div>
    </dl>

    <div class="grid grid-cols-[1fr_auto] items-end gap-2">
      <PropertyField label="Fixação">
        <IconToggleGroup v-model="mounting" :options="MOUNTING_OPTIONS" label="Fixação no ambiente" />
      </PropertyField>
      <PropertyField label="Carga">
        <IconToggleGroup v-model="loadProfile" :options="LOAD_PROFILE_OPTIONS" label="Carga nas prateleiras" />
      </PropertyField>
    </div>

    <Button
      v-if="fixable.length > 1"
      size="sm"
      variant="outline"
      data-testid="fix-all"
      @click="emit('fix', fixable.flatMap(c => c.fix!.shifts))"
    >
      <Wand2 /> Ajustar todas as folgas ({{ fixable.length }})
    </Button>

    <ul class="grid gap-2">
      <IssueCard
        v-for="check in [...errors, ...warnings]"
        :key="check.id"
        :level="check.level"
        :title="check.title"
        :message="check.message"
        :metric="check.metric"
        :hint="check.hint"
      >
        <button
          v-for="p in partsOf(check)"
          :key="p.uid"
          type="button"
          class="bg-card hover:bg-muted rounded-md border px-2 py-0.5 text-[11px]"
          @click="emit('selectPart', p.uid)"
        >
          {{ p.name }}
        </button>
        <Button v-if="check.fix" size="xs" class="ml-auto" data-testid="fix-check" @click="emit('fix', check.fix.shifts)">
          <Wand2 /> {{ check.fix.label }}
        </Button>
      </IssueCard>
    </ul>

    <section v-if="passed.length">
      <button type="button" class="text-muted-foreground hover:text-foreground flex w-full items-center gap-1 text-xs font-medium" @click="showPassed = !showPassed">
        <ChevronDown class="size-3.5 transition-transform" :class="{ '-rotate-90': !showPassed }" />
        Cálculos aprovados ({{ passed.length }})
      </button>
      <ul v-if="showPassed" class="mt-2 grid gap-1.5">
        <li v-for="check in passed" :key="check.id" class="bg-muted/30 rounded-lg border px-3 py-2 text-xs">
          <p class="font-medium">
            {{ check.title }}
          </p>
          <p class="text-muted-foreground">
            {{ check.message }}
          </p>
          <p v-if="check.metric" class="mt-1 font-mono text-[11px]">
            {{ check.metric }}
          </p>
        </li>
      </ul>
    </section>

    <p class="text-muted-foreground border-t pt-3 text-[11px] leading-relaxed">
      Estimativas de oficina: prateleiras como vigas biapoiadas (fluência do MDF incluída), capacidades médias de catálogo
      e margem de segurança 3. Servem para comparar opções e achar pontos fracos. Não substituem teste físico nem projeto
      de engenheiro para cargas altas ou móveis suspensos pesados.
    </p>
  </div>
</template>
