<script setup lang="ts">
import type { Analysis, Joint } from '@/engine'
import type { Material } from '@/types'
import { MousePointerClick, PackageCheck } from '@lucide/vue'
import { computed, ref } from 'vue'
import JointRow from '@/modules/furniture/components/JointRow.vue'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { hardwareUpdates, matchHardware } from '@/engine/hardware'
import { formatNumber, materialUnitLabels } from '@/lib/format'
import { FASTENER_COLORS } from '@/three/fasteners'

const props = defineProps<{
  analysis: Analysis
  materials: Material[]
  names: Map<string, string>
  selectedJointId: string | null
}>()

const emit = defineEmits<{
  selectJoint: [id: string]
  editJoint: [key: string]
  selectFixing: [uid: string]
  placeFixing: []
  apply: [updates: ReturnType<typeof hardwareUpdates>]
}>()

const showAll = ref(false)

const matches = computed(() => matchHardware(props.analysis.fasteners, props.materials))
const updates = computed(() => hardwareUpdates(matches.value))
const unmatched = computed(() => matches.value.filter(m => !m.material).length)

const groups: Array<{ title: string, methods: Joint['method'][] }> = [
  { title: 'Fixadas à mão', methods: ['manual'] },
  { title: 'Parafusos, minifix e cavilhas', methods: ['screws', 'minifix', 'dowels', 'brackets', 'bolts'] },
  { title: 'Solda', methods: ['weld'] },
  { title: 'Pregos, encaixes e cola', methods: ['nails', 'groove', 'glue'] },
  { title: 'Portas, gavetas e prateleiras', methods: ['hinges', 'slides', 'pins'] },
  { title: 'Chão e parede', methods: ['wall_anchors', 'bearing'] },
  { title: 'Só encostam', methods: ['contact'] },
]

const grouped = computed(() => groups
  .map(g => ({
    ...g,
    joints: props.analysis.joints.filter(j =>
      g.methods.includes(j.method)
      && (showAll.value || (j.method !== 'contact' && !(j.method === 'bearing' && j.b === 'floor')))),
  }))
  .filter(g => g.joints.length))
</script>

<template>
  <div class="grid gap-5">
    <section class="grid gap-2">
      <div class="flex items-baseline justify-between">
        <h3 class="text-sm font-semibold">
          Ferragens previstas
        </h3>
        <span class="text-muted-foreground text-xs tabular-nums">{{ formatNumber(analysis.stats.fasteners) }} itens</span>
      </div>
      <ul v-if="matches.length" class="divide-y rounded-lg border">
        <li v-for="{ line, material } in matches" :key="`${line.kind}${line.spec}`" class="flex items-center gap-2 px-3 py-1.5">
          <span class="size-2 shrink-0 rounded-full" :style="{ background: FASTENER_COLORS[line.kind] }" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-[13px]">{{ line.spec }}</span>
            <span class="block truncate text-[11px]" :class="material ? 'text-muted-foreground' : 'text-amber-600 dark:text-amber-400'">
              {{ material ? `→ ${material.name}` : 'Sem material cadastrado' }}
            </span>
          </span>
          <span class="text-sm font-medium tabular-nums">{{ formatNumber(line.quantity) }}</span>
        </li>
      </ul>
      <p v-else class="text-muted-foreground text-xs">
        Encoste as peças umas nas outras para o Martello prever as fixações.
      </p>
      <Button v-if="updates.length" variant="outline" size="sm" @click="emit('apply', updates)">
        <PackageCheck /> Levar {{ updates.length }} {{ updates.length === 1 ? 'item' : 'itens' }} para o orçamento
      </Button>
      <p v-if="updates.length" class="text-muted-foreground text-[11px]">
        Atualiza em "Ferragens e acabamentos":
        {{ updates.map(u => `${formatNumber(u.quantity)} ${materialUnitLabels[u.material.unit]} de ${u.material.name}`).join('; ') }}.
      </p>
      <p v-if="unmatched" class="text-muted-foreground text-[11px]">
        Cadastre em Materiais (tipo Ferragem) os itens sem correspondência para entrarem no orçamento.
      </p>
    </section>

    <section class="grid gap-2">
      <h3 class="text-sm font-semibold">
        Fixações manuais
      </h3>
      <ul v-if="analysis.fixings.length" class="divide-y rounded-lg border" data-testid="fixing-list">
        <li v-for="f in analysis.fixings" :key="f.uid">
          <button type="button" class="hover:bg-muted flex w-full items-center gap-2 px-3 py-1.5 text-left" @click="emit('selectFixing', f.uid)">
            <span class="size-2 shrink-0 rounded-full" :style="{ background: FASTENER_COLORS[f.kind] }" />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-[13px]">{{ f.spec }}</span>
              <span class="block truncate text-[11px]" :class="{ 'text-muted-foreground': f.level === 'ok', 'text-amber-600 dark:text-amber-400': f.level === 'warning', 'text-destructive': f.level === 'error' }">
                {{ f.level === 'ok' ? f.part_uids.map(uid => names.get(uid)).join(' + ') : f.title }}
              </span>
            </span>
          </button>
        </li>
      </ul>
      <Button variant="outline" size="sm" data-testid="fastening-place" @click="emit('placeFixing')">
        <MousePointerClick /> Pôr fixação no 3D
      </Button>
    </section>

    <section class="grid gap-2">
      <div class="flex items-center justify-between">
        <h3 class="text-sm font-semibold">
          Juntas
        </h3>
        <label class="text-muted-foreground flex items-center gap-2 text-xs">
          Mostrar encostos
          <Switch v-model="showAll" />
        </label>
      </div>
      <div v-for="group in grouped" :key="group.title">
        <h4 class="text-muted-foreground px-0.5 pb-0.5 text-[11px] font-medium">
          {{ group.title }} · {{ group.joints.length }}
        </h4>
        <ul class="-mx-2">
          <JointRow
            v-for="joint in group.joints"
            :key="joint.id"
            :joint="joint"
            :names="names"
            :selected="joint.id === selectedJointId"
            @select="id => emit('selectJoint', id)"
            @edit="key => emit('editJoint', key)"
          />
        </ul>
      </div>
    </section>
  </div>
</template>
