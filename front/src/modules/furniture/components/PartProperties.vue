<script setup lang="ts">
import type { PartAxis } from '@/domain/furniture'
import type { Joint, ManualFixing, ResolvedMechanism } from '@/engine'
import type { FurniturePart, Material, Mechanism, PartRole } from '@/types'
import { BookmarkPlus, Copy, Frame, Layers, Link, Move3d, Pin, RotateCw, Ruler, Shapes, TriangleRight, Trash2, Wrench } from '@lucide/vue'
import { computed, ref } from 'vue'
import NumberField from '@/components/NumberField.vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import InspectorSection from '@/components/editor/InspectorSection.vue'
import PropertyField from '@/components/editor/PropertyField.vue'
import EdgeBandingFields from '@/modules/furniture/components/EdgeBandingFields.vue'
import JointRow from '@/modules/furniture/components/JointRow.vue'
import MaterialPicker from '@/modules/furniture/components/MaterialPicker.vue'
import PartCuts from '@/modules/furniture/components/PartCuts.vue'
import PartFixings from '@/modules/furniture/components/PartFixings.vue'
import PartMotion from '@/modules/furniture/components/PartMotion.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { featureAxis, oriented, quarterTurn, refitted } from '@/domain/furniture'
import { MaterialSpec } from '@/domain/material'
import { AngledCuts, EdgeBanding } from '@/domain/production'
import { PartSolid } from '@/engine'
import { formatDims, formatMm, formatNumber, partRoleHints, partRoleLabels } from '@/lib/format'
import { BAR_DIRECTION_OPTIONS, PART_ROLE_OPTIONS, SHEET_ORIENTATION_OPTIONS } from '@/lib/options'
import { materialMismatch } from '@/lib/parts'

/** Everything about the selected part, in collapsible sections: role, material, size, movement and joints. */
const props = defineProps<{
  /** Sheets, boards, tubes and profiles a part can be made of. */
  materials: Material[]
  joints: Joint[]
  names: Map<string, string>
  selectedJointId: string | null
  parts: FurniturePart[]
  resolved: ResolvedMechanism[]
  currency: string
  /** Every fastener put by hand in the furniture. */
  fixings: ManualFixing[]
  selectedFixing: string | null
}>()

const emit = defineEmits<{
  selectJoint: [id: string]
  editJoint: [key: string]
  selectFixing: [uid: string | null]
  placeFixing: []
  test: [mechanismUid: string]
  saveTemplate: []
  duplicate: []
  remove: []
  fitMaterial: []
}>()

const part = defineModel<FurniturePart>({ required: true })
const mechanisms = defineModel<Mechanism[]>('mechanisms', { required: true })

type NumericField = 'width_mm' | 'height_mm' | 'depth_mm' | 'x_mm' | 'y_mm' | 'z_mm'

const material = computed(() => props.materials.find(m => m.id === part.value.material_id))
const spec = computed(() => MaterialSpec.of(material.value))
const banding = computed(() => new EdgeBanding(part.value, material.value))
const cut = computed(() => banding.value.cut)
const weight = computed(() => spec.value.massKg([part.value.width_mm, part.value.height_mm, part.value.depth_mm]) * new PartSolid(part.value).fraction)
const mismatch = computed(() => (material.value ? materialMismatch(part.value, material.value) : null))
const ownJoints = computed(() => props.joints.filter(j => j.a === part.value.uid || j.b === part.value.uid))
const overridden = computed(() => ownJoints.value.filter(j => j.overridden).length)
/** Bars turn by the direction of their length, sheets and boards by the side their thickness faces. */
const orientation = computed(() => {
  if (!material.value || !spec.value.isCuttable)
    return null

  const side = spec.value.isBar ? 'longest' : 'shortest'
  return {
    side,
    label: spec.value.isBar ? 'Direção da barra' : 'Posição da chapa',
    options: spec.value.isBar ? BAR_DIRECTION_OPTIONS : SHEET_ORIENTATION_OPTIONS,
    value: String(featureAxis(part.value, side)) as '0' | '1' | '2',
  } as const
})
const AXIS_NAMES = ['X', 'Y', 'Z'] as const

function orient(axis: PartAxis) {
  if (orientation.value)
    part.value = oriented(part.value, axis, orientation.value.side)
}

function turn(axis: PartAxis) {
  part.value = quarterTurn(part.value, axis)
}

const motionSummary = computed(() => {
  const mechanism = props.resolved.find(m => m.part_uids.includes(part.value.uid))
  return mechanism ? (mechanism.kind === 'hinge' ? 'Dobradiça' : 'Corrediça') : 'Fixa'
})

function set<K extends keyof FurniturePart>(field: K, value: FurniturePart[K]) {
  part.value = { ...part.value, [field]: value }
}

function setNumber(field: NumericField, value: number | null, min = 0) {
  set(field, Math.max(min, value ?? 0))
}

/** The part before its sizes were typed: fasteners are placed from there, not from each digit on the way. */
const sizedFrom = ref<FurniturePart | null>(null)

function setSize(field: NumericField, value: number | null) {
  const next = { ...part.value, [field]: Math.max(1, value ?? 0) }
  const from = sizedFrom.value?.uid === next.uid ? { ...sizedFrom.value } : part.value
  part.value = refitted(from, next)
}

type Action = 'duplicate' | 'saveTemplate' | 'remove'

const actions: Array<{ icon: typeof Copy, label: string, shortcut?: string, event: Action, destructive?: boolean }> = [
  { icon: Copy, label: 'Clonar', shortcut: 'Ctrl+D', event: 'duplicate' },
  { icon: BookmarkPlus, label: 'Salvar na paleta de peças', event: 'saveTemplate' },
  { icon: Trash2, label: 'Excluir', shortcut: 'Delete', event: 'remove', destructive: true },
]

function run(event: Action) {
  if (event === 'duplicate')
    emit('duplicate')
  else if (event === 'saveTemplate')
    emit('saveTemplate')
  else
    emit('remove')
}
</script>

<template>
  <div class="grid">
    <div class="flex items-center gap-1 border-b px-3 py-2.5">
      <Input
        :model-value="part.name"
        aria-label="Nome da peça"
        class="h-8 min-w-0 flex-1 font-medium"
        data-testid="part-name"
        @update:model-value="value => set('name', String(value))"
      />
      <Tooltip v-for="action in actions" :key="action.label">
        <TooltipTrigger as-child>
          <Button
            size="icon-sm"
            variant="ghost"
            :aria-label="action.label"
            :class="action.destructive ? 'text-destructive hover:text-destructive' : ''"
            @click="run(action.event)"
          >
            <component :is="action.icon" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          {{ action.label }}<kbd v-if="action.shortcut" class="ml-1 opacity-70">{{ action.shortcut }}</kbd>
        </TooltipContent>
      </Tooltip>
    </div>

    <InspectorSection id="part-role" title="Função" :icon="Shapes" :summary="partRoleLabels[part.role]">
      <IconToggleGroup
        :model-value="part.role"
        :options="PART_ROLE_OPTIONS"
        labels="below"
        label="Função da peça"
        data-testid="part-role"
        @update:model-value="value => value && set('role', value as PartRole)"
      />
      <p class="text-muted-foreground text-[11px] leading-snug">
        {{ partRoleHints[part.role] }}
      </p>
    </InspectorSection>

    <InspectorSection id="part-material" title="Material" :icon="Layers" :summary="spec.isBar ? spec.sizeLabel : material?.thickness_mm ? `${formatNumber(material.thickness_mm)} mm` : undefined">
      <MaterialPicker
        :model-value="part.material_id"
        :materials="materials"
        :currency="currency"
        title="Material da peça"
        @update:model-value="value => value !== null && set('material_id', value)"
      />
      <div
        v-if="mismatch"
        class="flex items-center justify-between gap-2 rounded-md bg-amber-500/10 px-2 py-1.5 text-xs text-amber-700 dark:text-amber-400"
        data-testid="material-mismatch"
      >
        <span>
          {{ spec.isBar ? 'Seção' : 'Espessura' }} {{ mismatch.actual }}; o material tem {{ mismatch.expected }}.
        </span>
        <Button size="xs" variant="outline" @click="emit('fitMaterial')">
          Ajustar
        </Button>
      </div>
      <p v-if="spec.isBar" class="text-muted-foreground text-[11px] leading-snug">
        {{ spec.props.label }}{{ spec.weldable ? ', soldável' : '' }}. A peça é um pedaço de barra: o comprimento é a maior medida.
      </p>
    </InspectorSection>

    <InspectorSection id="part-size" title="Medidas" :icon="Ruler" :summary="formatDims(part.width_mm, part.height_mm, part.depth_mm)">
      <PropertyField v-if="orientation" :label="orientation.label">
        <IconToggleGroup
          :model-value="orientation.value"
          :options="orientation.options"
          labels="below"
          :label="orientation.label"
          data-testid="part-orientation"
          @update:model-value="value => value !== null && orient(Number(value) as PartAxis)"
        />
      </PropertyField>
      <div class="flex items-center gap-1">
        <span class="text-muted-foreground mr-auto text-xs">Girar 90° em torno de</span>
        <Tooltip v-for="(name, axis) in AXIS_NAMES" :key="name">
          <TooltipTrigger as-child>
            <Button size="xs" variant="outline" :aria-label="`Girar 90° em torno de ${name}`" :data-testid="`turn-${name.toLowerCase()}`" @click="turn(axis as PartAxis)">
              <RotateCw /> {{ name }}
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Gira a peça 90° em torno do eixo {{ name }}, pelo centro<template v-if="name === 'Y'">
              <kbd class="ml-1 opacity-70">R</kbd>
            </template><template v-else-if="name === 'X'">
              <kbd class="ml-1 opacity-70">Shift+R</kbd>
            </template>
          </TooltipContent>
        </Tooltip>
      </div>
      <div class="grid grid-cols-3 gap-2" @focusin="sizedFrom = part">
        <NumberField :model-value="part.width_mm" label="Largura (X)" suffix="mm" :min="1" @update:model-value="value => setSize('width_mm', value)" />
        <NumberField :model-value="part.height_mm" label="Altura (Y)" suffix="mm" :min="1" @update:model-value="value => setSize('height_mm', value)" />
        <NumberField :model-value="part.depth_mm" label="Prof. (Z)" suffix="mm" :min="1" @update:model-value="value => setSize('depth_mm', value)" />
      </div>
      <dl class="bg-muted/50 grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-xs">
        <dt class="text-muted-foreground">
          {{ spec.isBar ? 'Corte da barra' : 'Corte' }}
        </dt>
        <dd class="text-right tabular-nums">
          {{ spec.isBar ? `${formatMm(cut.length)} mm` : formatDims(cut.length, cut.width, cut.thickness) }}
        </dd>
        <dt class="text-muted-foreground">
          Peso estimado
        </dt>
        <dd class="text-right tabular-nums">
          ~{{ formatNumber(weight, 1) }} kg
        </dd>
      </dl>
      <p class="text-muted-foreground text-[11px] leading-snug">
        No 3D, <kbd>S</kbd> mostra setas nas faces: puxe uma para esticar ou encurtar a peça{{ spec.isBar ? ' (num tubo, só nas pontas)' : '' }}.
        <kbd>E</kbd> mostra os anéis para girar.
      </p>
    </InspectorSection>

    <InspectorSection
      id="part-cuts"
      title="Cortes em ângulo"
      :icon="TriangleRight"
      :summary="part.cuts.length ? new AngledCuts(part).label.replace(/ \(.*/, '') : 'Retos'"
      :default-open="false"
    >
      <PartCuts :part="part" :material="material" @update="cuts => set('cuts', cuts)" />
    </InspectorSection>

    <InspectorSection
      v-if="EdgeBanding.accepts(material)"
      id="part-banding"
      title="Fita de borda"
      :icon="Frame"
      :summary="banding.edges.length ? banding.code : 'Sem fita'"
      :default-open="false"
    >
      <EdgeBandingFields :part="part" :material="material" @update="edges => set('banded_edges', edges)" />
    </InspectorSection>

    <InspectorSection id="part-position" title="Posição" :icon="Move3d" :summary="[part.x_mm, part.y_mm, part.z_mm].map(formatMm).join(' · ')" :default-open="false">
      <div class="grid grid-cols-3 gap-2">
        <NumberField :model-value="part.x_mm" label="X" suffix="mm" @update:model-value="value => setNumber('x_mm', value, -100000)" />
        <NumberField :model-value="part.y_mm" label="Y" suffix="mm" :min="0" @update:model-value="value => setNumber('y_mm', value)" />
        <NumberField :model-value="part.z_mm" label="Z" suffix="mm" @update:model-value="value => setNumber('z_mm', value, -100000)" />
      </div>
      <p class="text-muted-foreground text-[11px]">
        Canto esquerdo, de baixo, de trás. A frente do móvel olha para +Z; o chão é Y = 0.
      </p>
    </InspectorSection>

    <InspectorSection id="part-motion" title="Movimento" :icon="Wrench" :summary="motionSummary">
      <PartMotion
        v-model:mechanisms="mechanisms"
        :part="part"
        :parts="parts"
        :resolved="resolved"
        @role="role => set('role', role)"
        @test="uid => emit('test', uid)"
      />
    </InspectorSection>

    <InspectorSection id="part-fixings" title="Fixações manuais" :icon="Pin" :summary="part.fasteners.length ? String(part.fasteners.length) : 'Nenhuma'">
      <PartFixings
        :part="part"
        :fixings="fixings"
        :selected="selectedFixing"
        @update="fasteners => set('fasteners', fasteners)"
        @select="uid => emit('selectFixing', uid)"
        @place="emit('placeFixing')"
      />
    </InspectorSection>

    <InspectorSection
      id="part-joints"
      title="Ligações"
      :icon="Link"
      :summary="`${ownJoints.length}${overridden ? ` · ${overridden} personalizada${overridden > 1 ? 's' : ''}` : ''}`"
    >
      <ul v-if="ownJoints.length" class="-mx-2" data-testid="part-joints">
        <JointRow
          v-for="joint in ownJoints"
          :key="joint.id"
          :joint="joint"
          :names="names"
          :from="part.uid"
          :selected="joint.id === selectedJointId"
          @select="id => emit('selectJoint', id)"
          @edit="key => emit('editJoint', key)"
        />
      </ul>
      <p v-else class="text-destructive text-xs">
        Esta peça não encosta em nada: ela precisa tocar outra peça, o chão ou a parede.
      </p>
      <p v-if="ownJoints.some(j => j.key)" class="text-muted-foreground text-[11px]">
        Use o ícone de ajuste numa ligação para escolher o método, a quantidade e a medida dos parafusos.
      </p>
    </InspectorSection>
  </div>
</template>
