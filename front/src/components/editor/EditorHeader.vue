<script setup lang="ts">
import { ArrowLeft, Loader2, Redo2, Save, Undo2 } from '@lucide/vue'
import AppLogo from '@/components/AppLogo.vue'
import ThemeToggle from '@/components/ThemeToggle.vue'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

export type SaveState = 'new' | 'dirty' | 'saving' | 'saved'

/**
 * The top bar shared by the full-screen editors: back link, editable name,
 * save state, undo/redo, theme, and save/discard. Extra controls go in the
 * `actions` slot (before the save buttons), and a "more" menu in `menu`, at the
 * far right.
 */
defineProps<{
  backTo: string
  backLabel: string
  state: SaveState
  canUndo: boolean
  canRedo: boolean
  namePlaceholder?: string
}>()

const emit = defineEmits<{
  undo: []
  redo: []
  save: []
  discard: []
}>()

const name = defineModel<string>('name', { required: true })

const stateLabels: Record<SaveState, string> = {
  new: 'Novo, não salvo',
  dirty: 'Não salvo',
  saving: 'Salvando…',
  saved: 'Salvo',
}
</script>

<template>
  <header class="bg-card ring-foreground/8 flex h-13 shrink-0 items-center gap-2 rounded-xl px-2.5 shadow-sm ring-1">
    <RouterLink to="/" aria-label="Ir para o painel" title="Ir para o painel" class="focus-visible:ring-ring/50 rounded-[22%] outline-none focus-visible:ring-3 max-md:hidden">
      <AppLogo class="size-8 transition-transform hover:-rotate-6" />
    </RouterLink>
    <Tooltip>
      <TooltipTrigger as-child>
        <Button variant="ghost" size="icon-sm" as-child :aria-label="`Voltar para ${backLabel}`">
          <RouterLink :to="backTo">
            <ArrowLeft />
          </RouterLink>
        </Button>
      </TooltipTrigger>
      <TooltipContent>Voltar para {{ backLabel }}</TooltipContent>
    </Tooltip>
    <div class="flex min-w-0 items-center gap-2">
      <RouterLink :to="backTo" class="text-muted-foreground hover:text-foreground hidden text-sm md:inline">
        {{ backLabel }}
      </RouterLink>
      <span class="text-muted-foreground hidden md:inline">/</span>
      <input
        v-model="name"
        :aria-label="namePlaceholder ?? 'Nome'"
        :placeholder="namePlaceholder ?? 'Sem nome'"
        class="hover:bg-muted focus:bg-muted focus:ring-ring/40 w-56 min-w-0 truncate rounded-lg bg-transparent px-2.5 py-1 text-sm font-bold outline-none focus:ring-2"
      >
      <span class="text-muted-foreground flex shrink-0 items-center gap-1.5 text-xs" data-testid="save-state">
        <Loader2 v-if="state === 'saving'" class="size-3 animate-spin" />
        <span v-else class="size-1.5 rounded-full" :class="state === 'saved' ? 'bg-emerald-500' : 'bg-amber-500'" />
        {{ stateLabels[state] }}
      </span>
    </div>

    <div class="ml-2 flex items-center gap-0.5">
      <Tooltip>
        <TooltipTrigger as-child>
          <Button variant="ghost" size="icon-sm" aria-label="Desfazer" :disabled="!canUndo" @click="emit('undo')">
            <Undo2 />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Desfazer <kbd class="ml-1 opacity-70">Ctrl+Z</kbd></TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger as-child>
          <Button variant="ghost" size="icon-sm" aria-label="Refazer" :disabled="!canRedo" @click="emit('redo')">
            <Redo2 />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Refazer <kbd class="ml-1 opacity-70">Ctrl+Shift+Z</kbd></TooltipContent>
      </Tooltip>
    </div>

    <div class="ml-auto flex items-center gap-2">
      <slot name="actions" />
      <ThemeToggle />
      <Separator orientation="vertical" class="h-5! self-center!" />
      <Button variant="ghost" size="sm" :disabled="state === 'saved' || state === 'saving'" @click="emit('discard')">
        Descartar
      </Button>
      <Button size="sm" :disabled="state === 'saved' || state === 'saving'" data-testid="save" @click="emit('save')">
        <Save /> Salvar
      </Button>
      <slot name="menu" />
    </div>
  </header>
</template>
