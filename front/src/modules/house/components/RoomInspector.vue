<script setup lang="ts">
import type { AutoLightKind, HouseIssue, PlacedFurniture } from '@/domain/house'
import type { HouseLight, OpeningKind, Room } from '@/types'
import { Armchair, DoorOpen, Grid2x2, Grip, House, LampCeiling, Lightbulb, Ruler, Trash2 } from '@lucide/vue'
import { computed } from 'vue'
import NumberField from '@/components/NumberField.vue'
import TexturePicker from '@/components/TexturePicker.vue'
import { averageLux, recommendedLux } from '@/domain/house'
import { presetOf } from '@/domain/material'
import InspectorSection from '@/components/editor/InspectorSection.vue'
import OptionPicker from '@/components/editor/OptionPicker.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatNumber, lightKindLabels, openingKindLabels, roomPurposeLabels, wallSideLabels } from '@/lib/format'
import { LIGHT_KIND_OPTIONS, OPENING_KIND_OPTIONS, optionOf, ROOM_PURPOSE_OPTIONS } from '@/lib/options'

type RoomPatch = Partial<Omit<Room, 'uid' | 'openings'>>

/** The selected room: name, size and position, its doors and windows, and the furniture in it. */
const props = defineProps<{
  room: Room
  furniture: PlacedFurniture[]
  lights: HouseLight[]
  issues: HouseIssue[]
}>()

const emit = defineEmits<{
  update: [patch: RoomPatch]
  addOpening: [kind: OpeningKind]
  selectOpening: [uid: string]
  selectPlacement: [uid: string]
  /** Spreads ceiling lights over the room. */
  light: [kind: AutoLightKind]
  /** Put a lamp by hand, clicking on the plan. */
  placeLight: []
  selectLight: [uid: string]
  remove: []
}>()

const area = computed(() => (props.room.width_mm * props.room.depth_mm) / 1_000_000)
const lux = computed(() => averageLux(props.room, props.lights))
const wanted = computed(() => recommendedLux(props.room))
const blocked = computed(() => new Set(props.issues.flatMap(i => (i.opening_uid && i.level !== 'info' ? [i.opening_uid] : []))))

function setNumber(field: keyof Pick<Room, 'x_mm' | 'z_mm' | 'width_mm' | 'depth_mm' | 'height_mm'>, value: number | null, min: number) {
  emit('update', { [field]: Math.max(min, value ?? min) })
}
</script>

<template>
  <div>
    <div class="flex items-center gap-2 border-b px-3 py-3">
      <input
        :value="room.floor_color"
        type="color"
        class="border-input size-8 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5"
        aria-label="Cor do piso"
        @input="event => emit('update', { floor_color: (event.target as HTMLInputElement).value })"
      >
      <Input
        :model-value="room.name"
        class="h-8 font-medium"
        aria-label="Nome do cômodo"
        maxlength="120"
        data-testid="room-name-input"
        @update:model-value="value => emit('update', { name: String(value) })"
      />
      <Tooltip>
        <TooltipTrigger as-child>
          <Button size="icon-sm" variant="ghost" class="text-destructive hover:text-destructive shrink-0" aria-label="Excluir cômodo" data-testid="room-remove" @click="emit('remove')">
            <Trash2 />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Excluir cômodo (os móveis ficam na planta)</TooltipContent>
      </Tooltip>
    </div>

    <InspectorSection id="room-purpose" title="Uso" :icon="House" :summary="roomPurposeLabels[room.purpose]">
      <OptionPicker :model-value="room.purpose" :options="ROOM_PURPOSE_OPTIONS" title="Uso do cômodo" description="Define quanta luz o cômodo pede." data-testid="room-purpose" @update:model-value="value => value && emit('update', { purpose: value })" />
    </InspectorSection>

    <InspectorSection id="room-size" title="Medidas" :icon="Ruler" :summary="`${formatNumber(area, 1)} m²`">
      <div class="grid grid-cols-2 gap-2">
        <NumberField :model-value="room.width_mm" label="Largura" suffix="mm" :step="50" :min="500" @update:model-value="v => setNumber('width_mm', v, 500)" />
        <NumberField :model-value="room.depth_mm" label="Profundidade" suffix="mm" :step="50" :min="500" @update:model-value="v => setNumber('depth_mm', v, 500)" />
        <NumberField :model-value="room.x_mm" label="Posição X" suffix="mm" :step="50" @update:model-value="v => setNumber('x_mm', v, -100000)" />
        <NumberField :model-value="room.z_mm" label="Posição Z" suffix="mm" :step="50" @update:model-value="v => setNumber('z_mm', v, -100000)" />
        <NumberField :model-value="room.height_mm" label="Pé-direito" suffix="mm" :step="50" :min="2000" @update:model-value="v => setNumber('height_mm', v, 2000)" />
      </div>
      <p class="text-muted-foreground text-[11px] leading-snug">
        Medidas internas, de parede a parede. Cômodos lado a lado dividem a parede (encoste os retângulos).
      </p>
    </InspectorSection>

    <InspectorSection id="room-floor" title="Piso" :icon="Grid2x2" :summary="presetOf(room.floor_texture)?.label ?? 'Cor lisa'">
      <TexturePicker :model-value="room.floor_texture" title="Piso do cômodo" empty-label="Cor lisa" :empty-color="room.floor_color" data-testid="room-floor" @update:model-value="value => emit('update', { floor_texture: value })" />
    </InspectorSection>

    <InspectorSection id="room-openings" title="Portas e janelas" :icon="DoorOpen" :summary="String(room.openings.length)">
      <div class="grid grid-cols-3 gap-1.5">
        <Button
          v-for="option in OPENING_KIND_OPTIONS"
          :key="option.value"
          variant="outline"
          size="sm"
          class="h-auto flex-col gap-1 py-2"
          :data-testid="`add-opening-${option.value}`"
          @click="emit('addOpening', option.value)"
        >
          <component :is="option.icon" class="size-4" />
          <span class="text-[11px]">+ {{ option.label }}</span>
        </Button>
      </div>
      <ul v-if="room.openings.length" class="grid gap-1">
        <li v-for="opening in room.openings" :key="opening.uid">
          <button
            type="button"
            class="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left"
            :data-testid="`opening-${opening.uid}`"
            @click="emit('selectOpening', opening.uid)"
          >
            <component :is="optionOf(OPENING_KIND_OPTIONS, opening.kind)?.icon" class="text-muted-foreground size-4 shrink-0" />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm">{{ openingKindLabels[opening.kind] }}</span>
              <span class="text-muted-foreground block text-xs tabular-nums">
                {{ wallSideLabels[opening.wall] }} · {{ formatNumber(opening.width_mm) }} mm
              </span>
            </span>
            <span v-if="blocked.has(opening.uid)" class="size-2 shrink-0 rounded-full bg-amber-500" title="Algo está no caminho" />
          </button>
        </li>
      </ul>
      <p v-else class="text-muted-foreground text-xs">
        Sem aberturas. Portas e janelas entram na parede mais livre; depois dá para mudar a parede e a posição.
      </p>
    </InspectorSection>

    <InspectorSection id="room-lights" title="Iluminação" :icon="Lightbulb" :summary="lights.length ? `~${formatNumber(lux)} lux` : 'sem luz'">
      <div class="grid grid-cols-3 gap-1.5">
        <Button variant="outline" size="sm" class="h-auto flex-col gap-1 py-2" title="Distribuir plafons automaticamente" data-testid="auto-light-ceiling" @click="emit('light', 'ceiling')">
          <LampCeiling class="size-4" /><span class="text-[11px]">Auto: plafons</span>
        </Button>
        <Button variant="outline" size="sm" class="h-auto flex-col gap-1 py-2" title="Distribuir spots automaticamente" data-testid="auto-light-spot" @click="emit('light', 'spot')">
          <Grip class="size-4" /><span class="text-[11px]">Auto: spots</span>
        </Button>
        <Button variant="outline" size="sm" class="h-auto flex-col gap-1 py-2" title="Clicar na planta para colocar (I)" data-testid="place-light" @click="emit('placeLight')">
          <Lightbulb class="size-4" /><span class="text-[11px]">Manual</span>
        </Button>
      </div>
      <p class="text-xs" :class="lights.length && lux < wanted * 0.8 ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground'" data-testid="room-lux">
        {{ lights.length ? `Cerca de ${formatNumber(lux)} lux em média` : 'Nenhuma luminária' }}; o usual aqui é ~{{ formatNumber(wanted) }} lux.
      </p>
      <ul v-if="lights.length" class="grid gap-1">
        <li v-for="light in lights" :key="light.uid">
          <button type="button" class="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm" :class="{ 'opacity-50': !light.on }" @click="emit('selectLight', light.uid)">
            <component :is="optionOf(LIGHT_KIND_OPTIONS, light.kind)?.icon" class="text-muted-foreground size-4 shrink-0" />
            <span class="flex-1 truncate">{{ lightKindLabels[light.kind] }}</span>
            <span class="text-muted-foreground text-xs tabular-nums">{{ formatNumber(light.lumens) }} lm</span>
          </button>
        </li>
      </ul>
    </InspectorSection>

    <InspectorSection id="room-furniture" title="Móveis" :icon="Armchair" :summary="String(furniture.length)">
      <ul v-if="furniture.length" class="grid gap-1">
        <li v-for="item in furniture" :key="item.uid">
          <button type="button" class="hover:bg-muted flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm" @click="emit('selectPlacement', item.uid)">
            <span class="truncate">{{ item.name }}</span>
            <span class="text-muted-foreground shrink-0 text-xs tabular-nums">{{ formatNumber(item.placement.rotation_deg) }}°</span>
          </button>
        </li>
      </ul>
      <p v-else class="text-muted-foreground text-xs">
        Nenhum móvel neste cômodo.
      </p>
    </InspectorSection>
  </div>
</template>
