<script setup lang="ts">
import { ChevronLeft, ChevronRight } from '@lucide/vue'
import { useStorage } from '@vueuse/core'
import { computed, ref } from 'vue'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useShortcuts } from '@/composables/useShortcuts'

/**
 * The screen of the full-screen editors: the header, a side panel on each side
 * of the viewport, and a line with totals and shortcuts at the bottom. The
 * panels can be resized by their border (never below a usable minimum) and
 * hidden; sizes and visibility are remembered per editor in this browser.
 */
const props = withDefaults(defineProps<{
  /** Name the sizes are stored under. */
  id: string
  leftSize?: number
  leftMin?: number
  rightSize?: number
  rightMin?: number
  /** Listed at the bottom, when there is room. */
  shortcuts: string
}>(), {
  leftSize: 256,
  leftMin: 208,
  rightSize: 384,
  rightMin: 320,
})

type Side = 'left' | 'right'
type Panel = InstanceType<typeof ResizablePanel>

const MAX_PX = 640
const MAIN_MIN_PX = 360

const saved = useStorage(`designeron:layout:${props.id}`, {
  left: { size: props.leftSize, open: true },
  right: { size: props.rightSize, open: true },
}, undefined, { mergeDefaults: true })
// Only where the panels start: the splitter owns the sizes from then on...
const initial = {
  left: saved.value.left.open ? saved.value.left.size : 0,
  right: saved.value.right.open ? saved.value.right.size : 0,
}

const leftPanel = ref<Panel | null>(null)
const rightPanel = ref<Panel | null>(null)
/** While a border is dragged, the 3D canvas must not take the pointer. */
const dragging = ref(false)

const sides = computed(() => ({
  left: { label: saved.value.left.open ? 'Esconder painel esquerdo' : 'Mostrar painel esquerdo', icon: saved.value.left.open ? ChevronLeft : ChevronRight },
  right: { label: saved.value.right.open ? 'Esconder painel direito' : 'Mostrar painel direito', icon: saved.value.right.open ? ChevronRight : ChevronLeft },
}))

function onResize(side: Side, size: number) {
  const open = size > 1
  saved.value[side] = { size: open ? Math.round(size) : saved.value[side].size, open }
}

function toggle(side: Side) {
  const panel = side === 'left' ? leftPanel.value : rightPanel.value
  if (saved.value[side].open)
    panel?.collapse()
  else
    panel?.resize(saved.value[side].size)
}

/** Opens a panel that is hidden, e.g. to show something that was just asked for. */
function reveal(side: Side) {
  if (!saved.value[side].open)
    toggle(side)
}

useShortcuts({ plain: { '[': () => toggle('left'), ']': () => toggle('right') } })

defineExpose({ toggle, reveal, isOpen: (side: Side) => saved.value[side].open })
</script>

<template>
  <TooltipProvider :delay-duration="300">
    <div class="bg-background flex h-svh flex-col gap-2 p-2 pb-0">
      <slot name="header" />
      <ResizablePanelGroup :id="`editor-${id}`" direction="horizontal" class="min-h-0 flex-1">
        <ResizablePanel
          ref="leftPanel"
          as="aside"
          size-unit="px"
          collapsible
          :collapsed-size="0"
          :default-size="initial.left"
          :min-size="leftMin"
          :max-size="MAX_PX"
          :order="1"
          class="min-h-0"
          data-testid="panel-left"
          @resize="size => onResize('left', size)"
        >
          <div v-show="saved.left.open" class="bg-card ring-foreground/8 flex h-full min-h-0 flex-col overflow-hidden rounded-xl ring-1 ring-inset">
            <slot name="left" />
          </div>
        </ResizablePanel>

        <ResizableHandle aria-label="Largura do painel esquerdo" data-testid="handle-left" @dragging="value => dragging = value" />

        <ResizablePanel as="main" size-unit="px" :min-size="MAIN_MIN_PX" :order="2" class="ring-foreground/8 relative min-h-0 min-w-0 rounded-xl ring-1">
          <div class="size-full" :class="{ 'pointer-events-none': dragging }">
            <slot />
          </div>
          <button
            v-for="(side, name) in sides"
            :key="name"
            type="button"
            class="bg-card text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:ring-ring/50 absolute top-1/2 z-10 flex h-12 w-4.5 -translate-y-1/2 items-center justify-center rounded-lg border shadow-sm outline-none focus-visible:ring-2"
            :class="name === 'left' ? 'left-1.5' : 'right-1.5'"
            :title="`${side.label} (${name === 'left' ? '[' : ']'})`"
            :aria-label="side.label"
            :data-testid="`toggle-${name}`"
            @click="toggle(name)"
          >
            <component :is="side.icon" class="size-3.5" />
          </button>
        </ResizablePanel>

        <ResizableHandle aria-label="Largura do painel direito" data-testid="handle-right" @dragging="value => dragging = value" />

        <ResizablePanel
          ref="rightPanel"
          as="aside"
          size-unit="px"
          collapsible
          :collapsed-size="0"
          :default-size="initial.right"
          :min-size="rightMin"
          :max-size="MAX_PX"
          :order="3"
          class="min-h-0"
          data-testid="panel-right"
          @resize="size => onResize('right', size)"
        >
          <div v-show="saved.right.open" class="bg-card ring-foreground/8 flex h-full min-h-0 flex-col overflow-hidden rounded-xl ring-1 ring-inset">
            <slot name="right" />
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>
      <footer class="text-muted-foreground -mt-1 flex h-7 shrink-0 items-center gap-4 overflow-hidden px-3 text-[11px] whitespace-nowrap tabular-nums">
        <slot name="status" />
        <span class="ml-auto hidden 2xl:inline">{{ shortcuts }} · [ ] painéis · Ctrl+Z desfazer · Ctrl+S salvar</span>
      </footer>
    </div>
    <slot name="dialogs" />
  </TooltipProvider>
</template>
