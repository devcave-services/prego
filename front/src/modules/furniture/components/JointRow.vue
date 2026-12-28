<script setup lang="ts">
import type { Joint } from '@/engine'
import { CircleAlert, SlidersHorizontal, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import { Button } from '@/components/ui/button'
import { jointMethodLabels } from '@/lib/format'
import { FASTENER_COLORS } from '@/three/fasteners'

const props = defineProps<{
  joint: Joint
  names: Map<string, string>
  selected?: boolean
  /** Hide this part's name (the list is already about it). */
  from?: string
}>()

const emit = defineEmits<{
  select: [id: string]
  /** Open the joint editor (method, count, size). */
  edit: [key: string]
}>()

const name = (uid: string) => uid === 'floor' ? 'Chão' : uid === 'wall' ? 'Parede' : props.names.get(uid) ?? '?'
const title = computed(() => {
  if (props.from)
    return name(props.joint.a === props.from ? props.joint.b : props.joint.a)

  return `${name(props.joint.a)} → ${name(props.joint.b)}`
})
const color = computed(() => props.joint.fastener ? FASTENER_COLORS[props.joint.fastener.kind] : '#a1a1aa')
const detail = computed(() => props.joint.fastener
  ? `${props.joint.fastener.quantity}× ${props.joint.fastener.spec}`
  : jointMethodLabels[props.joint.method])
/** Only part-to-part joints with a choice of method can be edited (not hinges, slides or the floor). */
const editable = computed(() => Boolean(props.joint.key && props.joint.options?.length))
</script>

<template>
  <li class="group/joint relative">
    <button
      type="button"
      class="hover:bg-muted flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left"
      :class="[{ 'bg-selected ring-primary/30 ring-1': selected }, editable ? 'pr-9' : '']"
      @click="emit('select', joint.id)"
    >
      <span class="mt-1.5 size-2 shrink-0 rounded-full" :style="{ background: color }" />
      <span class="min-w-0 flex-1">
        <span class="flex items-center gap-1.5">
          <span class="truncate text-[13px]">{{ title }}</span>
          <span v-if="joint.overridden" class="bg-selected text-primary shrink-0 rounded-md px-2 text-[10px] font-medium">personalizada</span>
        </span>
        <span class="text-muted-foreground block text-[11px]">{{ detail }}</span>
        <ul v-if="selected && joint.notes.length" class="text-muted-foreground mt-1.5 list-disc space-y-0.5 pl-4 text-[11px]">
          <li v-for="note in joint.notes" :key="note">{{ note }}</li>
        </ul>
      </span>
      <CircleAlert v-if="joint.level === 'error'" class="text-destructive mt-0.5 size-3.5 shrink-0" />
      <TriangleAlert v-else-if="joint.level === 'warning'" class="mt-0.5 size-3.5 shrink-0 text-amber-500" />
    </button>
    <Button
      v-if="editable"
      size="icon-xs"
      variant="ghost"
      class="absolute top-1 right-1 opacity-60 group-hover/joint:opacity-100"
      :class="selected ? 'opacity-100' : ''"
      :aria-label="`Configurar ligação com ${title}`"
      title="Configurar ligação (método, quantidade, medida)"
      data-testid="joint-edit"
      @click="emit('edit', joint.key!)"
    >
      <SlidersHorizontal />
    </Button>
  </li>
</template>
