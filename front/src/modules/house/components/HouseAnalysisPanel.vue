<script setup lang="ts">
import type { FloorPlan, HouseAnalysis, HouseIssue } from '@/domain/house'
import { computed } from 'vue'
import AnalysisStatus from '@/components/editor/AnalysisStatus.vue'
import IssueCard from '@/components/editor/IssueCard.vue'
import { openingKindLabels } from '@/lib/format'

/** Every constraint the floor plan breaks, with links to the furniture, room or opening involved. */
const props = defineProps<{
  analysis: HouseAnalysis
  plan: FloorPlan
}>()

const emit = defineEmits<{
  selectPlacement: [uid: string]
  selectOpening: [uid: string, roomUid: string]
}>()

const statusTexts = {
  error: { title: '{n} problema(s) na planta', text: 'Móveis atravessando paredes, batendo em outros ou fora dos cômodos.' },
  warning: { title: 'Planta montada, com {n} ressalva(s)', text: 'Cabe tudo, mas algo atrapalha uma porta, janela ou passagem.' },
  ok: { title: 'Tudo no lugar', text: 'Móveis dentro dos cômodos, apoiados, sem bater em nada e com espaço para abrir.' },
}

const visible = computed(() => props.analysis.issues.filter(i => i.level !== 'info'))

function placementsOf(issue: HouseIssue) {
  return issue.placement_uids.map(uid => ({ uid, name: props.plan.find(uid)?.name ?? uid }))
}

function openingOf(issue: HouseIssue) {
  if (!issue.opening_uid)
    return null

  for (const room of props.plan.rooms) {
    const opening = room.openings.find(o => o.uid === issue.opening_uid)
    if (opening)
      return { uid: opening.uid, roomUid: room.uid, label: `${openingKindLabels[opening.kind]} · ${room.name}` }
  }

  return null
}
</script>

<template>
  <div class="grid gap-4">
    <AnalysisStatus :errors="analysis.errors" :warnings="analysis.warnings" :texts="statusTexts" />

    <ul class="grid gap-2" data-testid="house-issues">
      <IssueCard
        v-for="issue in visible"
        :key="issue.id"
        :level="issue.level"
        :title="issue.title"
        :message="issue.message"
        :hint="issue.hint"
      >
        <button
          v-for="p in placementsOf(issue)"
          :key="p.uid"
          type="button"
          class="bg-card hover:bg-muted rounded-md border px-2 py-0.5 text-[11px]"
          @click="emit('selectPlacement', p.uid)"
        >
          {{ p.name }}
        </button>
        <button
          v-if="openingOf(issue)"
          type="button"
          class="bg-card hover:bg-muted rounded-md border border-dashed px-2 py-0.5 text-[11px]"
          @click="emit('selectOpening', openingOf(issue)!.uid, openingOf(issue)!.roomUid)"
        >
          {{ openingOf(issue)!.label }}
        </button>
      </IssueCard>
    </ul>

    <div class="text-muted-foreground border-t pt-3 text-[11px] leading-relaxed">
      <p class="text-foreground mb-1 font-medium">
        O que é verificado
      </p>
      <ul class="list-disc space-y-0.5 pl-4">
        <li>Dentro de um cômodo, sem atravessar paredes.</li>
        <li>Sem bater em outro móvel na mesma altura (um aéreo pode ficar sobre um aparador).</li>
        <li>Abaixo do teto.</li>
        <li>Móvel de parede encostado numa parede; móvel de chão apoiado no piso.</li>
        <li>Fora do giro das portas, da passagem dos vãos e da frente das janelas baixas.</li>
        <li>Espaço na frente para abrir portas e gavetas.</li>
      </ul>
    </div>
  </div>
</template>
