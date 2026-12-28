<script setup lang="ts" generic="T extends PieceDraft">
import type { HingeEdge, PartRole, PartTemplateInput, PieceCategory, TemplateBehavior, TemplatePlacement } from '@/types'
import { computed, useId } from 'vue'
import NumberField from '@/components/NumberField.vue'
import RoomPicker from '@/components/catalog/RoomPicker.vue'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { behaviorLabels, hingeEdgeLabels, placementLabels } from '@/domain/pieces'
import { RULES } from '@/engine'
import { formatNumber, partRoleLabels, pieceCategoryLabels } from '@/lib/format'

/** What the tenants' pieces and the shared ones have in common. */
export type PieceDraft = Omit<PartTemplateInput, 'material_id'>

/** The fields of a piece of the palette. What it's made of goes in the `material` slot, since it differs between them. */
const props = defineProps<{ nameError?: string }>()
const piece = defineModel<T>({ required: true })

const id = useId()
const AUTO = 'auto'

/** The front of a drawer brings the rest of it. */
const isDrawer = computed(() => piece.value.behavior === 'slide' && piece.value.role === 'drawer_front')

function patch(changes: Partial<PieceDraft>) {
  piece.value = { ...piece.value, ...changes }
}

function setBehavior(behavior: TemplateBehavior) {
  const { role, placement, limit, hinge_edge, clearance_mm } = piece.value
  const moves = role === 'door' || role === 'drawer_front'
  const roles: Record<TemplateBehavior, PartRole> = { none: moves ? 'structure' : role, hinge: 'door', slide: 'drawer_front' }
  // Doors go on the front and drawers in the free gap, unless the user already chose a spot (lids go on top)...
  const spots: Record<TemplateBehavior, TemplatePlacement> = { none: placement, hinge: placement === 'gap' ? 'front' : placement, slide: 'gap' }

  patch({
    behavior,
    role: roles[behavior],
    placement: placement === 'free' && behavior === 'hinge' ? 'front' : spots[behavior],
    hinge_edge: behavior === 'hinge' ? hinge_edge : null,
    limit: behavior === piece.value.behavior ? limit : null,
    clearance_mm: behavior === 'slide' ? clearance_mm : null,
  })
}
</script>

<template>
  <div class="grid gap-3">
    <div class="grid grid-cols-2 gap-3">
      <div class="col-span-2 grid gap-1.5">
        <Label :for="`${id}-name`" class="text-muted-foreground text-xs">Nome</Label>
        <Input
          :id="`${id}-name`"
          :model-value="piece.name"
          placeholder="Ex.: Porta de vidro, Rodapé, Tampa…"
          maxlength="120"
          :aria-invalid="props.nameError ? true : undefined"
          data-testid="piece-name"
          @update:model-value="value => patch({ name: String(value) })"
        />
        <p v-if="props.nameError" class="text-destructive text-xs">
          {{ props.nameError }}
        </p>
      </div>
      <div class="col-span-2 grid gap-1.5">
        <Label :for="`${id}-description`" class="text-muted-foreground text-xs">Descrição (opcional)</Label>
        <Input :id="`${id}-description`" :model-value="piece.description ?? ''" @update:model-value="value => patch({ description: String(value) || null })" />
      </div>

      <div class="grid gap-1.5">
        <Label class="text-muted-foreground text-xs">Grupo na aba Peças</Label>
        <Select :model-value="piece.category" @update:model-value="value => patch({ category: value as PieceCategory })">
          <SelectTrigger class="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem v-for="(label, value) in pieceCategoryLabels" :key="value" :value="value">
              {{ label }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="grid gap-1.5" :class="{ 'col-span-2': !piece.recipe }">
        <slot name="material" />
      </div>

      <template v-if="!piece.recipe">
        <div class="grid gap-1.5">
          <Label class="text-muted-foreground text-xs">Função</Label>
          <Select :model-value="piece.role" @update:model-value="value => patch({ role: value as PartRole })">
            <SelectTrigger class="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="(label, value) in partRoleLabels" :key="value" :value="value">
                {{ label }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div class="grid gap-1.5">
          <Label class="text-muted-foreground text-xs">Onde entra</Label>
          <Select :model-value="piece.placement" @update:model-value="value => patch({ placement: value as TemplatePlacement })">
            <SelectTrigger class="w-full" data-testid="piece-placement">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="(info, value) in placementLabels" :key="value" :value="value">
                {{ info.label }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <p class="text-muted-foreground col-span-2 -mt-1.5 text-[11px]">
          {{ placementLabels[piece.placement].hint }}
        </p>
      </template>
      <p v-else class="text-muted-foreground col-span-2 text-[11px]">
        É montada com várias partes, calculadas para o lugar em que entra: {{ placementLabels[piece.placement].hint.toLowerCase() }}.
      </p>
    </div>

    <fieldset class="grid grid-cols-3 gap-2">
      <legend class="mb-2 text-xs font-medium">
        Medidas
      </legend>
      <NumberField :model-value="piece.width_mm" label="Largura (X)" suffix="mm" placeholder="auto" nullable :min="1" @update:model-value="value => patch({ width_mm: value })" />
      <NumberField :model-value="piece.height_mm" label="Altura (Y)" suffix="mm" placeholder="auto" nullable :min="1" @update:model-value="value => patch({ height_mm: value })" />
      <NumberField :model-value="piece.depth_mm" label="Prof. (Z)" suffix="mm" placeholder="auto" nullable :min="1" @update:model-value="value => patch({ depth_mm: value })" />
    </fieldset>

    <fieldset v-if="!piece.recipe" class="grid grid-cols-2 gap-2">
      <legend class="mb-2 text-xs font-medium">
        Movimento
      </legend>
      <div class="grid gap-1.5" :class="{ 'col-span-2': piece.behavior === 'none' }">
        <Label class="text-muted-foreground text-xs">Tipo</Label>
        <Select :model-value="piece.behavior" @update:model-value="value => setBehavior(value as TemplateBehavior)">
          <SelectTrigger class="w-full" data-testid="piece-behavior">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem v-for="(label, value) in behaviorLabels" :key="value" :value="value">
              {{ label }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <template v-if="piece.behavior === 'hinge'">
        <div class="grid gap-1.5">
          <Label class="text-muted-foreground text-xs">Lado das dobradiças</Label>
          <Select :model-value="piece.hinge_edge ?? AUTO" @update:model-value="value => patch({ hinge_edge: value === AUTO ? null : value as HingeEdge })">
            <SelectTrigger class="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem :value="AUTO">
                Automático
              </SelectItem>
              <SelectItem v-for="(label, value) in hingeEdgeLabels" :key="value" :value="value">
                {{ label }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <NumberField :model-value="piece.limit" label="Abre até" suffix="°" :placeholder="String(RULES.hinge_limit_deg)" nullable :min="5" :max="180" @update:model-value="value => patch({ limit: value })" />
      </template>
      <template v-else-if="piece.behavior === 'slide'">
        <NumberField :model-value="piece.limit" label="Curso" suffix="mm" placeholder="auto" nullable :min="10" @update:model-value="value => patch({ limit: value })" />
        <NumberField
          :model-value="piece.clearance_mm"
          label="Folga mínima horizontal"
          suffix="mm"
          :placeholder="formatNumber(RULES.slide_clearance_mm, 1)"
          nullable
          :min="0"
          :max="40"
          :step="0.1"
          data-testid="template-clearance"
          @update:model-value="value => patch({ clearance_mm: value })"
        />
        <p class="text-muted-foreground col-span-2 text-[11px] leading-snug">
          Espaço da corrediça de cada lado da caixa: {{ formatNumber(RULES.slide_clearance_mm, 1) }} mm na telescópica.
          <template v-if="isDrawer">
            A peça monta a gaveta completa (frente, caixa e fundo); largura e altura são as da frente.
          </template>
        </p>
      </template>
    </fieldset>

    <div class="grid gap-1.5">
      <Label class="text-muted-foreground text-xs">Cômodos</Label>
      <RoomPicker :model-value="piece.rooms" @update:model-value="rooms => patch({ rooms })" />
    </div>
  </div>
</template>
