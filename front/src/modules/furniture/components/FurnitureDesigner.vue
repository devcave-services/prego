<script setup lang="ts">
import type { LayoutHandle } from '@/modules/furniture/designer/DesignerView'
import type { DesignSubject } from '@/modules/furniture/designer/DesignSubject'
import type { FurnitureInput } from '@/types'
import EditorLayout from '@/components/editor/EditorLayout.vue'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Designer, provideDesigner } from '@/modules/furniture/designer/Designer'
import { useDesignerShortcuts } from '@/modules/furniture/designer/useDesignerShortcuts'
import AssistantDock from './AssistantDock.vue'
import DesignerCanvas from './DesignerCanvas.vue'
import DesignerDialogs from './DesignerDialogs.vue'
import DesignerHeader from './DesignerHeader.vue'
import DesignerInspector from './DesignerInspector.vue'
import DesignerSidebar from './DesignerSidebar.vue'
import DesignerStatusBar from './DesignerStatusBar.vue'

/**
 * The full-screen furniture designer: what can be added on the left, the 3D view
 * in the middle and the inspector on the right. The panels share one `Designer`
 * session, on a furniture or on the parts of a module ("módulo").
 */
const props = withDefaults(defineProps<{
  source: FurnitureInput
  subject: DesignSubject
  /** Null for a furniture not saved yet, and for a module. */
  furnitureId?: number | null
}>(), { furnitureId: null })

const designer = provideDesigner(new Designer(props.source, props.subject))

useDesignerShortcuts(designer)
</script>

<template>
  <TooltipProvider :delay-duration="300">
    <div class="bg-background flex h-svh flex-col gap-2 p-2 pb-0">
      <DesignerHeader />
      <EditorLayout id="furniture" :ref="handle => { designer.view.layout.value = handle as LayoutHandle | null }" :left-size="288">
        <template #left>
          <DesignerSidebar />
        </template>
        <DesignerCanvas />
        <AssistantDock v-if="!subject.isModule" :furniture-id="furnitureId" />
        <template #right>
          <DesignerInspector />
        </template>
      </EditorLayout>
      <DesignerStatusBar />
    </div>
    <DesignerDialogs />
  </TooltipProvider>
</template>
