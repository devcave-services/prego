<script setup lang="ts">
import type { PartAxis } from '@/domain/furniture'
import type { FurniturePart, PartRole, PartRotation } from '@/types'
import { BookmarkPlus, Copy, Frame, Layers, Link, Move3d, Pin, RotateCcwSquare, Ruler, Shapes, TriangleRight, Trash2, Wrench } from '@lucide/vue'
import { computed } from 'vue'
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
import TurnButtons from '@/modules/furniture/components/TurnButtons.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { faceCoordinate, featureAxis, oriented, refitted, settled, shifted, tilted, withFaceAt } from '@/domain/furniture'
import { MaterialSpec } from '@/domain/material'
import { AngledCuts, EdgeBanding } from '@/domain/production'
import { partBox, PartSolid } from '@/engine'
import { isTilted, NO_ROTATION } from '@/engine/rotation'
import { formatDecimal, formatDims, formatMm, formatNumber, partRoleHints, partRoleLabels } from '@/lib/format'
import { BAR_DIRECTION_OPTIONS, PART_ROLE_OPTIONS, SHEET_ORIENTATION_OPTIONS } from '@/lib/options'
import { materialMismatch } from '@/lib/parts'
import { useDesigner } from '@/modules/furniture/designer/Designer'
import { useMaterialsStore } from '@/stores'
import { round } from '@/lib/numbers'

/** Everything about the selected part, in collapsible sections: role, material, size, movement and joints. */
const part = defineModel<FurniturePart>({ required: true })

const designer = useDesigner()
const { selection, analysis, parts, catalog } = designer
const { jointId } = selection
const { report, names, mechanisms } = analysis
const materials = useMaterialsStore()

const SIZES = ['width_mm', 'height_mm', 'depth_mm'] as const
const ANGLES = ['x_deg', 'y_deg', 'z_deg'] as const
const AXIS_NAMES = ['X', 'Y', 'Z'] as const

const material = computed(() => materials.find(part.value.material_id))
const spec = computed(() => MaterialSpec.of(material.value))
const banding = computed(() => new EdgeBanding(part.value, material.value))
const cut = computed(() => banding.value.cut)
const weight = computed(() => spec.value.massKg([part.value.width_mm, part.value.height_mm, part.value.depth_mm]) * new PartSolid(part.value).fraction)
const mismatch = computed(() => (material.value ? materialMismatch(part.value, material.value) : null))
const ownJoints = computed(() => report.value.joints.filter(j => j.a === part.value.uid || j.b === part.value.uid))
const overridden = computed(() => ownJoints.value.filter(j => j.overridden).length)
const leaning = computed(() => isTilted(part.value))
/** "Z 45°": only the axes it's turned about. */
const angleSummary = computed(() => ANGLES
  .flatMap((field, axis) => (part.value.rotation[field] ? [`${AXIS_NAMES[axis]} ${formatDecimal(part.value.rotation[field])}°`] : []))
  .join(' · ') || 'Reta')
/** Where the part starts, on each axis: the corner of the box around it when it's tilted. */
const corner = computed(() => partBox(part.value).min.map(value => round(value)) as [number, number, number])
/** Bars turn by the direction of their length, sheets and boards by the side their thickness faces. */
const orientation = computed(() => {
  if (!material.value || !spec.value.isCuttable)
    return null

  const side = spec.value.isBar ? 'longest' : 'shortest'
  return {
    side,
    label: spec.value.isBar ? 'Direção da barra' : 'Posição da chapa',
    options: spec.value.isBar ? BAR_DIRECTION_OPTIONS : SHEET_ORIENTATION_OPTIONS,
    value: leaning.value ? null : String(featureAxis(part.value, side)) as '0' | '1' | '2',
  } as const
})

function orient(axis: PartAxis) {
  if (orientation.value)
    part.value = oriented(part.value, axis, orientation.value.side)
}

/** Right angles become a swap of sizes. */
function setAngle(field: keyof PartRotation, degrees: number) {
  part.value = settled(tilted(part.value, { ...part.value.rotation, [field]: degrees }))
}

function straighten() {
  part.value = tilted(part.value, NO_ROTATION)
}

const motionSummary = computed(() => {
  const mechanism = mechanisms.value.find(m => m.part_uids.includes(part.value.uid))
  return mechanism ? (mechanism.kind === 'hinge' ? 'Dobradiça' : 'Corrediça') : 'Fixa'
})

function set<K extends keyof FurniturePart>(field: K, value: FurniturePart[K]) {
  part.value = { ...part.value, [field]: value }
}

function moveTo(axis: PartAxis, value: number) {
  const offset: [number, number, number] = [0, 0, 0]
  offset[axis] = value - corner.value[axis]
  part.value = shifted(part.value, offset)
}

function setSize(axis: PartAxis, size: number) {
  // Tilted, it grows along itself, from the end that stays...
  part.value = leaning.value
    ? withFaceAt(part.value, axis, 1, faceCoordinate(part.value, axis, -1) + size)
    : refitted(part.value, { ...part.value, [SIZES[axis]]: size })
}

const actions: Array<{ icon: typeof Copy, label: string, shortcut?: string, run: () => void, destructive?: boolean }> = [
  { icon: Copy, label: 'Clonar', shortcut: 'Ctrl+D', run: () => parts.duplicate() },
  { icon: BookmarkPlus, label: 'Salvar na paleta de peças', run: () => catalog.pieceFromSelected() },
  { icon: Trash2, label: 'Excluir', shortcut: 'Delete', run: () => parts.remove(), destructive: true },
]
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
            @click="action.run()"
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
        :materials="materials.cuttable"
        title="Material da peça"
        @update:model-value="value => value !== null && parts.setMaterial(part.uid, value)"
      />
      <div
        v-if="mismatch"
        class="flex items-center justify-between gap-2 rounded-md bg-amber-500/10 px-2 py-1.5 text-xs text-amber-700 dark:text-amber-400"
        data-testid="material-mismatch"
      >
        <span>
          {{ spec.isBar ? 'Seção' : 'Espessura' }} {{ mismatch.actual }}; o material tem {{ mismatch.expected }}.
        </span>
        <Button size="xs" variant="outline" @click="parts.fitToMaterial(part.uid)">
          Ajustar
        </Button>
      </div>
      <p v-if="spec.isBar" class="text-muted-foreground text-[11px] leading-snug">
        {{ spec.props.label }}{{ spec.weldable ? ', soldável' : '' }}. A peça é um pedaço de barra: o comprimento é a maior medida.
      </p>
      <p class="text-muted-foreground text-[11px] leading-snug">
        Ao trocar, a peça fica com a {{ spec.isBar ? 'seção' : 'espessura' }} do material novo e as vizinhas acompanham.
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
      <div class="grid grid-cols-3 gap-2">
        <NumberField :model-value="part.width_mm" :label="leaning ? 'Largura' : 'Largura (X)'" suffix="mm" :min="1" @update:model-value="value => setSize(0, value)" />
        <NumberField :model-value="part.height_mm" :label="leaning ? 'Altura' : 'Altura (Y)'" suffix="mm" :min="1" @update:model-value="value => setSize(1, value)" />
        <NumberField :model-value="part.depth_mm" :label="leaning ? 'Prof.' : 'Prof. (Z)'" suffix="mm" :min="1" @update:model-value="value => setSize(2, value)" />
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
      </p>
    </InspectorSection>

    <InspectorSection id="part-angle" title="Giro e inclinação" :icon="RotateCcwSquare" :summary="angleSummary">
      <TurnButtons subject="a peça" @turn="(axis, degrees) => parts.turn(axis, degrees)" />
      <div class="grid grid-cols-3 gap-2">
        <NumberField
          v-for="(field, axis) in ANGLES"
          :key="field"
          :model-value="part.rotation[field]"
          :label="`Ângulo ${AXIS_NAMES[axis]}`"
          suffix="°"
          :min="-180"
          :max="180"
          :decimals="2"
          :data-testid="`part-angle-${AXIS_NAMES[axis]!.toLowerCase()}`"
          @update:model-value="value => setAngle(field, value)"
        />
      </div>
      <div v-if="leaning" class="flex flex-wrap gap-1.5">
        <Button size="xs" variant="outline" data-testid="trim-ends" @click="parts.trimEnds(part.uid)">
          <TriangleRight /> Ajustar pontas às vizinhas
        </Button>
        <Button size="xs" variant="ghost" data-testid="straighten" @click="straighten">
          Endireitar
        </Button>
      </div>
      <p class="text-muted-foreground text-[11px] leading-snug">
        <template v-if="leaning">
          Inclinada, a peça tem as medidas dela mesma, ao longo do próprio comprimento. Ajustar as pontas leva cada uma até a
          peça para onde aponta e faz o corte no ângulo certo.
        </template>
        <template v-else>
          Qualquer ângulo vale: Z inclina vista de frente, X vista de lado e Y vista de cima. A cada 90° a peça só troca as
          medidas. No 3D, <kbd>E</kbd> mostra os anéis para girar.
        </template>
      </p>
    </InspectorSection>

    <InspectorSection
      id="part-cuts"
      title="Cortes em ângulo"
      :icon="TriangleRight"
      :summary="part.cuts.length ? new AngledCuts(part).label.replace(/ \(.*/, '') : 'Retos'"
      :default-open="false"
    >
      <PartCuts :part="part" :material="material" @update="cuts => set('cuts', cuts)" @trim="parts.trimEnds(part.uid)" />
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

    <InspectorSection id="part-position" title="Posição" :icon="Move3d" :summary="corner.map(formatMm).join(' · ')" :default-open="false">
      <div class="grid grid-cols-3 gap-2">
        <NumberField v-for="(name, axis) in AXIS_NAMES" :key="name" :model-value="corner[axis]!" :label="name" suffix="mm" :min="axis === 1 ? 0 : -100000" @update:model-value="value => moveTo(axis as PartAxis, value)" />
      </div>
      <p class="text-muted-foreground text-[11px]">
        Canto esquerdo, de baixo, de trás. A frente do móvel olha para +Z; o chão é Y = 0.
      </p>
    </InspectorSection>

    <InspectorSection id="part-motion" title="Movimento" :icon="Wrench" :summary="motionSummary">
      <PartMotion
        :part="part"
        @role="role => set('role', role)"
      />
    </InspectorSection>

    <InspectorSection id="part-fixings" title="Fixações manuais" :icon="Pin" :summary="part.fasteners.length ? String(part.fasteners.length) : 'Nenhuma'">
      <PartFixings
        :part="part"
        @update="fasteners => set('fasteners', fasteners)"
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
          :selected="joint.id === jointId"
          @select="id => selection.toggleJoint(id)"
          @edit="key => designer.editJoint(key)"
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
