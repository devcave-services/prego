<script setup lang="ts">
import type { ResolvedMechanism } from '@/engine'
import type { FurniturePart, HingeEdge, Mechanism } from '@/types'
import { Archive, DoorOpen, Link2, Play, Trash2, X } from '@lucide/vue'
import { computed } from 'vue'
import NumberField from '@/components/NumberField.vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import PropertyField from '@/components/editor/PropertyField.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { defaultHingeLimit, EDGE_LABELS, hingeEdges, partBox, RULES } from '@/engine'
import { formatNumber, uid } from '@/lib/format'
import { HINGE_EDGE_OPTIONS } from '@/lib/options'
import { hingeEdgeLabels } from '@/domain/pieces'

const props = defineProps<{
  part: FurniturePart
  parts: FurniturePart[]
  /** Mechanisms as the engine resolved them (explicit + inferred). */
  resolved: ResolvedMechanism[]
}>()

const emit = defineEmits<{
  /** The part takes the door/drawer role when it gets a hinge/slide. */
  role: [role: FurniturePart['role']]
  test: [mechanismUid: string]
}>()

const mechanisms = defineModel<Mechanism[]>('mechanisms', { required: true })

const AUTO = '__auto__'

const own = computed(() => mechanisms.value.find(m => m.part_uids.includes(props.part.uid)))
const resolved = computed(() => props.resolved.find(m => m.part_uids.includes(props.part.uid)))
const edges = computed(() => hingeEdges(partBox(props.part)))
const edgeOptions = computed(() => HINGE_EDGE_OPTIONS.filter(o => edges.value.includes(o.value)))
const byUid = computed(() => new Map(props.parts.map(p => [p.uid, p])))
const moving = computed(() => new Set(props.resolved.flatMap(m => m.part_uids)))

/** Fixed parts a hinge could be screwed to. */
const anchors = computed(() => props.parts.filter(p => !moving.value.has(p.uid) && p.role !== 'back'))
/** Parts that could ride along (a handle, a second panel). */
const riders = computed(() => props.parts.filter(p => !moving.value.has(p.uid) && p.uid !== props.part.uid))

function update(patch: Partial<Mechanism>) {
  const current = own.value
  if (!current)
    return

  mechanisms.value = mechanisms.value.map(m => (m.uid === current.uid ? { ...m, ...patch } : m))
}

function add(kind: Mechanism['kind']) {
  const auto = resolved.value?.kind === kind ? resolved.value : undefined
  const mechanism: Mechanism = {
    uid: uid(),
    kind,
    part_uids: auto?.part_uids ?? [props.part.uid],
    anchor_uid: null,
    edge: kind === 'hinge' ? auto?.edge ?? null : null,
    limit: auto?.limit ?? (kind === 'hinge' ? defaultHingeLimit(partBox(props.part), edges.value[0]!) : Math.max(250, Math.round(props.part.depth_mm))),
    count: null,
    clearance_mm: null,
  }

  mechanisms.value = [...mechanisms.value.filter(m => !m.part_uids.some(u => mechanism.part_uids.includes(u))), mechanism]
  if (kind === 'hinge' && props.part.role !== 'door')
    emit('role', 'door')
  if (kind === 'slide' && props.part.role !== 'drawer')
    emit('role', 'drawer')
}

function remove() {
  const current = own.value
  if (current)
    mechanisms.value = mechanisms.value.filter(m => m.uid !== current.uid)
}

function setEdge(edge: HingeEdge | null) {
  update({ edge, limit: edge ? defaultHingeLimit(partBox(props.part), edge) : own.value!.limit })
}

function addRider(partUid: string) {
  update({ part_uids: [...own.value!.part_uids, partUid] })
}

function removeRider(partUid: string) {
  update({ part_uids: own.value!.part_uids.filter(u => u !== partUid) })
}

const summary = computed(() => {
  const m = resolved.value
  if (!m)
    return null

  if (m.kind === 'slide')
    return `Corrediça de ${m.limit} mm${m.anchor_uid ? ` em "${byUid.value.get(m.anchor_uid)?.name}"` : ''}.`

  const anchor = m.anchor_uid ? byUid.value.get(m.anchor_uid)?.name : null
  return `${m.hinges} dobradiças ${m.edge ? EDGE_LABELS[m.edge] : ''}${anchor ? ` em "${anchor}"` : ''}, abre até ${m.limit}°.`
})
</script>

<template>
  <div class="grid gap-3">
    <div class="flex items-center gap-2">
      <Badge v-if="own" variant="secondary" class="gap-1 font-normal">
        <component :is="own.kind === 'hinge' ? DoorOpen : Archive" class="size-3" />
        {{ own.kind === 'hinge' ? 'Dobradiça' : 'Corrediça' }}
      </Badge>
      <Badge v-else-if="resolved" variant="outline" class="font-normal" title="Deduzida pela função da peça">
        {{ resolved.kind === 'hinge' ? 'Dobradiça' : 'Corrediça' }} automática
      </Badge>
      <span v-else class="text-muted-foreground text-xs">Peça fixa</span>
      <Button v-if="resolved" size="xs" variant="ghost" class="ml-auto" data-testid="test-mechanism" @click="emit('test', resolved.uid)">
        <Play /> Testar
      </Button>
    </div>

    <template v-if="own">
      <template v-if="own.kind === 'hinge'">
        <PropertyField
          label="Lado das dobradiças"
          :hint="!own.edge && resolved?.edge ? `Automático: ${hingeEdgeLabels[resolved.edge].toLowerCase()}. Clique no lado ativo para voltar ao automático.` : undefined"
        >
          <IconToggleGroup :model-value="own.edge" :options="edgeOptions" labels clearable label="Lado das dobradiças" @update:model-value="setEdge" />
        </PropertyField>
        <div class="grid grid-cols-2 gap-2">
          <NumberField
            :model-value="own.limit"
            label="Abre até"
            suffix="°"
            :min="5"
            :max="180"
            @update:model-value="value => update({ limit: Math.min(Math.max(value ?? 0, 5), 180) })"
          />
          <NumberField
            :model-value="own.count"
            label="Dobradiças"
            nullable
            :min="1"
            :max="8"
            :placeholder="resolved ? `auto (${resolved.hinges})` : 'auto'"
            @update:model-value="value => update({ count: value === null ? null : Math.min(Math.max(Math.round(value), 1), 8) })"
          />
        </div>
        <PropertyField label="Presa em">
          <Select :model-value="own.anchor_uid ?? AUTO" @update:model-value="value => update({ anchor_uid: value === AUTO ? null : String(value) })">
            <SelectTrigger class="w-full min-w-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem :value="AUTO">
                Automático{{ resolved?.anchor_uid && !own.anchor_uid ? ` (${byUid.get(resolved.anchor_uid)?.name})` : '' }}
              </SelectItem>
              <SelectItem v-for="p in anchors" :key="p.uid" :value="p.uid">
                {{ p.name }}
              </SelectItem>
            </SelectContent>
          </Select>
        </PropertyField>
      </template>

      <template v-else>
        <div class="grid grid-cols-2 gap-2">
          <NumberField
            :model-value="own.limit"
            label="Curso"
            suffix="mm"
            :min="10"
            @update:model-value="value => update({ limit: Math.max(value ?? 0, 10) })"
          />
          <NumberField
            :model-value="own.clearance_mm"
            label="Folga mín. horizontal"
            suffix="mm"
            nullable
            :min="0"
            :max="40"
            :step="0.1"
            :placeholder="formatNumber(RULES.slide_clearance_mm, 1)"
            data-testid="slide-clearance"
            @update:model-value="value => update({ clearance_mm: value === null ? null : Math.min(Math.max(value, 0), 40) })"
          />
        </div>
        <p class="text-muted-foreground text-[11px] leading-snug">
          Espaço que a corrediça ocupa de cada lado da caixa. Telescópica: 12,7 mm; para outras, veja a ficha do fabricante.
          Se a caixa não couber, a aba Análise ajusta.
        </p>
      </template>

      <PropertyField label="Peças que se movem juntas" hint="Puxadores e frentes juntados aqui são parafusados na peça e abrem com ela.">
        <div class="flex flex-wrap gap-1">
          <Badge v-for="u in own.part_uids" :key="u" variant="secondary" class="gap-1 font-normal">
            {{ byUid.get(u)?.name ?? '—' }}
            <button
              v-if="u !== part.uid"
              type="button"
              class="hover:text-destructive -mr-0.5"
              :aria-label="`Tirar ${byUid.get(u)?.name}`"
              @click="removeRider(u)"
            >
              <X class="size-3" />
            </button>
          </Badge>
          <Select v-if="riders.length" :model-value="undefined" @update:model-value="value => value && addRider(String(value))">
            <SelectTrigger size="sm" class="h-5.5 gap-1 border-dashed px-1.5 text-[11px]" aria-label="Juntar peça">
              <Link2 class="size-3" /> Juntar
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="p in riders" :key="p.uid" :value="p.uid">
                {{ p.name }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </PropertyField>

      <Button size="xs" variant="ghost" class="text-destructive hover:text-destructive justify-self-start" @click="remove">
        <Trash2 /> Remover {{ own.kind === 'hinge' ? 'dobradiça' : 'corrediça' }}
      </Button>
    </template>

    <template v-else>
      <p class="text-muted-foreground text-xs">
        <template v-if="summary">
          {{ summary }} Fixe para escolher o lado, a abertura e a quantidade.
        </template>
        <template v-else>
          Dê um movimento para a peça abrir no modo Testar.
        </template>
      </p>
      <div class="flex flex-wrap gap-1.5">
        <Button size="xs" variant="outline" :disabled="edges.length === 0" data-testid="add-hinge" @click="add('hinge')">
          <DoorOpen /> {{ resolved?.kind === 'hinge' ? 'Fixar dobradiça' : 'Dobradiça' }}
        </Button>
        <Button size="xs" variant="outline" data-testid="add-slide" @click="add('slide')">
          <Archive /> {{ resolved?.kind === 'slide' ? 'Fixar corrediça' : 'Corrediça' }}
        </Button>
      </div>
    </template>
  </div>
</template>
