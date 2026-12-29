<script setup lang="ts" generic="T extends { name: string }">
import type { DocumentEditor, SaveState } from '@/composables/DocumentEditor'
import type { LayoutHandle } from '@/composables/EditorView'
import { ArrowLeft, CircleAlert, EllipsisVertical, Loader2, PanelLeft, PanelRight, Redo2, Save, TriangleAlert, Undo2 } from '@lucide/vue'
import { computed } from 'vue'
import AppLogo from '@/components/AppLogo.vue'
import ThemeToggle from '@/components/ThemeToggle.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Separator } from '@/components/ui/separator'
import { useMoney } from '@/composables/useMoney'
import ToolButton from './ToolButton.vue'

/**
 * The top bar shared by the full-screen editors: back link, editable name, save
 * state, undo/redo, problems, cost, theme, and save/discard. What only one of
 * them has goes in the "more" menu, in the slot.
 */
const props = defineProps<{
  editor: DocumentEditor<T>
  layout: LayoutHandle | null
  back: { path: string, label: string }
  namePlaceholder: string
  problems: { errors: number, warnings: number }
  problemsTitle: string
  cost: { label: string, title: string, total: number }
}>()

const emit = defineEmits<{ save: [], discard: [], problems: [], cost: [] }>()

const { draft, state, history: { canUndo, canRedo } } = props.editor
const { money } = useMoney()
const nothingToSave = computed(() => state.value === 'saved' || state.value === 'saving')

const stateLabels: Record<SaveState, string> = {
  new: 'Novo, não salvo',
  dirty: 'Não salvo',
  saving: 'Salvando…',
  saved: 'Salvo',
}
const SIDES = [
  { side: 'left', icon: PanelLeft, label: 'painel esquerdo', key: '[' },
  { side: 'right', icon: PanelRight, label: 'painel direito', key: ']' },
] as const
</script>

<template>
  <header class="bg-card ring-foreground/8 flex h-13 shrink-0 items-center gap-2 rounded-xl px-2.5 shadow-sm ring-1">
    <RouterLink to="/" aria-label="Ir para o painel" title="Ir para o painel" class="focus-visible:ring-ring/50 rounded-[22%] outline-none focus-visible:ring-3 max-md:hidden">
      <AppLogo class="size-8 transition-transform hover:-rotate-6" />
    </RouterLink>
    <Button variant="ghost" size="icon-sm" as-child :aria-label="`Voltar para ${back.label}`" :title="`Voltar para ${back.label}`">
      <RouterLink :to="back.path">
        <ArrowLeft />
      </RouterLink>
    </Button>
    <div class="flex min-w-0 items-center gap-2">
      <RouterLink :to="back.path" class="text-muted-foreground hover:text-foreground hidden text-sm md:inline">
        {{ back.label }}
      </RouterLink>
      <span class="text-muted-foreground hidden md:inline">/</span>
      <input
        v-model="draft.name"
        :aria-label="namePlaceholder"
        :placeholder="namePlaceholder"
        class="hover:bg-muted focus:bg-muted focus:ring-ring/40 w-56 min-w-0 truncate rounded-lg bg-transparent px-2.5 py-1 text-sm font-bold outline-none focus:ring-2"
      >
      <span class="text-muted-foreground flex shrink-0 items-center gap-1.5 text-xs" data-testid="save-state">
        <Loader2 v-if="state === 'saving'" class="size-3 animate-spin" />
        <span v-else class="size-1.5 rounded-full" :class="state === 'saved' ? 'bg-emerald-500' : 'bg-amber-500'" />
        {{ stateLabels[state] }}
      </span>
    </div>

    <div class="ml-2 flex items-center gap-0.5">
      <ToolButton :icon="Undo2" label="Desfazer" shortcut="Ctrl+Z" :disabled="!canUndo" @click="editor.history.undo()" />
      <ToolButton :icon="Redo2" label="Refazer" shortcut="Ctrl+Shift+Z" :disabled="!canRedo" @click="editor.history.redo()" />
    </div>

    <div class="ml-auto flex items-center gap-2">
      <button
        v-if="problems.errors || problems.warnings"
        type="button"
        class="hover:bg-muted flex items-center gap-1.5 rounded-lg px-1.5 py-1"
        :title="problemsTitle"
        data-testid="problems"
        @click="emit('problems')"
      >
        <Badge v-if="problems.errors" variant="destructive" class="gap-1">
          <CircleAlert class="size-3" /> {{ problems.errors }}
        </Badge>
        <Badge v-if="problems.warnings" variant="outline" class="gap-1 border-amber-500/50 text-amber-700 dark:text-amber-400">
          <TriangleAlert class="size-3" /> {{ problems.warnings }}
        </Badge>
      </button>
      <button type="button" class="hover:bg-muted rounded-lg px-3 py-0.5 text-right" :title="cost.title" @click="emit('cost')">
        <span class="text-muted-foreground block text-[10px] leading-tight">{{ cost.label }}</span>
        <span class="block text-sm leading-tight font-semibold tabular-nums" data-testid="total-cost">{{ money(cost.total) }}</span>
      </button>
      <Separator orientation="vertical" class="h-5! self-center!" />
      <ThemeToggle />
      <Separator orientation="vertical" class="h-5! self-center!" />
      <Button variant="ghost" size="sm" :disabled="nothingToSave" @click="emit('discard')">
        Descartar
      </Button>
      <Button size="sm" :disabled="nothingToSave" data-testid="save" @click="emit('save')">
        <Save /> Salvar
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <Button variant="ghost" size="icon-sm" aria-label="Mais opções" title="Mais opções" data-testid="more-menu">
            <EllipsisVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" class="w-64">
          <slot />
          <DropdownMenuSeparator />
          <DropdownMenuItem v-for="{ side, icon, label, key } in SIDES" :key="side" @select="layout?.toggle(side)">
            <component :is="icon" /> {{ layout?.isOpen(side) ? 'Esconder' : 'Mostrar' }} {{ label }}
            <DropdownMenuShortcut>{{ key }}</DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  </header>
</template>
