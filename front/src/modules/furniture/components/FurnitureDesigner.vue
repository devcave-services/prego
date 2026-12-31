<script setup lang="ts">
import type { LayoutHandle } from '@/composables/EditorView'
import type { DesignSubject } from '@/modules/furniture/designer/DesignSubject'
import type { FurnitureInput } from '@/types'
import EditorLayout from '@/components/editor/EditorLayout.vue'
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
  <EditorLayout
    id="furniture"
    :ref="handle => { designer.view.layout.value = handle as LayoutHandle | null }"
    :left-size="288"
    shortcuts="1–4 vistas · G mover · E girar · S esticar · P fixar · R 90° · T testar · A avisos · Ctrl+clique várias · Ctrl+C/V copiar e colar · Ctrl+Shift+V no mesmo lugar · Ctrl+D clonar"
  >
    <template #header>
      <DesignerHeader />
    </template>
    <template #left>
      <DesignerSidebar />
    </template>
    <DesignerCanvas />
    <AssistantDock v-if="!subject.isModule" :furniture-id="furnitureId" />
    <template #right>
      <DesignerInspector />
    </template>
    <template #status>
      <DesignerStatusBar />
    </template>
    <template #dialogs>
      <DesignerDialogs />
    </template>
  </EditorLayout>
</template>
