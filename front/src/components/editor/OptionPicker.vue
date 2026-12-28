<script setup lang="ts" generic="T extends string">
import type { Option } from '@/lib/options'
import { ChevronsUpDown, Search, Sparkles } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import OptionGrid from '@/components/editor/OptionGrid.vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { matches } from '@/lib/text'

/**
 * Many choices behind a button: the button shows the current one, and a dialog
 * lists them all as cards (grouped, searchable when the list is long).
 */
const props = withDefaults(defineProps<{
  options: Option<T>[]
  title: string
  description?: string
  /** Offers a first card that clears the choice (model becomes null), e.g. "Automático". */
  emptyLabel?: string
  emptyHint?: string
  /** Shown on the button when nothing is picked and there's no `emptyLabel`. */
  placeholder?: string
  disabled?: boolean
  /** Small text after the current label on the button (e.g. what "Automático" resolves to). */
  detail?: string
}>(), {
  placeholder: 'Escolher…',
})

const model = defineModel<T | null>({ required: true })
const open = ref(false)
const query = ref('')

const current = computed(() => props.options.find(o => o.value === model.value))
const searchable = computed(() => props.options.length > 8)
const visible = computed(() => props.options.filter(o => matches(`${o.label} ${o.hint ?? ''} ${o.group ?? ''}`, query.value)))
watch(open, (isOpen) => {
  if (isOpen)
    query.value = ''
})

function pick(value: T | null) {
  model.value = value
  open.value = false
}

defineExpose({ open: () => (open.value = true) })
</script>

<template>
  <Button type="button" variant="outline" class="w-full justify-between px-3.5 font-normal" :disabled="disabled" @click="open = true">
    <span class="flex min-w-0 items-center gap-2">
      <component :is="current?.icon ?? Sparkles" class="text-muted-foreground size-4 shrink-0" />
      <span class="truncate">{{ current?.label ?? emptyLabel ?? placeholder }}</span>
      <span v-if="detail" class="text-muted-foreground truncate text-xs">{{ detail }}</span>
    </span>
    <ChevronsUpDown class="text-muted-foreground size-3.5 shrink-0" />
  </Button>

  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription v-if="description">
          {{ description }}
        </DialogDescription>
      </DialogHeader>

      <div v-if="searchable" class="relative">
        <Search class="text-muted-foreground absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
        <Input v-model="query" placeholder="Buscar…" class="pl-10" autofocus />
      </div>

      <div class="-mx-1 grid max-h-[60vh] gap-4 overflow-y-auto px-1 pb-1">
        <OptionGrid
          :model-value="model"
          :options="visible"
          :empty-label="query ? undefined : emptyLabel"
          :empty-hint="emptyHint"
          @picked="pick"
        />
        <p v-if="!visible.length" class="text-muted-foreground py-6 text-center text-sm">
          Nada encontrado.
        </p>
      </div>
    </DialogContent>
  </Dialog>
</template>
