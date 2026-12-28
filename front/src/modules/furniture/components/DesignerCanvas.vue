<script setup lang="ts">
import type { ViewportHandle } from '@/modules/furniture/designer/DesignerView'
import type { FurniturePart, PartFastener } from '@/types'
import { computed } from 'vue'
import { useDesigner } from '@/modules/furniture/designer/Designer'
import { TEST_LOAD_KG } from '@/modules/furniture/designer/useFurnitureMotion'
import { useMaterialsStore } from '@/stores'
import FurnitureViewport from './FurnitureViewport.vue'
import MotionPanel from './MotionPanel.vue'

/** The 3D view of the designer, with the panel that opens doors and drawers over it. */
const designer = useDesigner()
const { draft, doc, objects, view, selection, analysis, parts, motion } = designer
const { fasteners, dimensions, xray, magnet, gizmo } = view
const { uids: selectedUids } = selection.parts
const { objectUid, highlighted } = selection
const { report, levels, markers, mechanisms, fixingDesigner } = analysis
const { active: testing, physics, loaded, push, hold, frames, values, transforms, simulation, statics, blockers, focus, physicsState, readout } = motion
const materials = useMaterialsStore()

const automatic = computed(() => new Set(mechanisms.value.filter(m => m.auto).map(m => m.uid)))

function designFixing(uid: string, fastener: PartFastener) {
  const part = doc.value.part(uid)
  return part ? fixingDesigner.value.design(part, fastener) : null
}

function replaceParts(changed: FurniturePart[]) {
  doc.value.replaceParts(changed)
}
</script>

<template>
  <FurnitureViewport
    :ref="handle => { view.viewport.value = handle as ViewportHandle | null }"
    v-model:fasteners="fasteners"
    v-model:dimensions="dimensions"
    v-model:xray="xray"
    v-model:magnet="magnet"
    v-model:testing="testing"
    v-model:gizmo="gizmo"
    :parts="draft.parts"
    :materials="materials.byId"
    :objects="draft.decorations"
    :selected-object-uid="objectUid"
    :selected-uids="selectedUids"
    :levels="levels"
    :mounting="draft.mounting"
    :markers="markers"
    :highlighted="highlighted"
    :fixings="report.fixings"
    :design-fixing="designFixing"
    :rails="report.rails"
    :frames="frames"
    :values="values"
    :transforms="transforms"
    :simulation="simulation"
    :load-at="statics?.load?.at ?? null"
    :load-kg="TEST_LOAD_KG"
    @select="(uid, add) => selection.pick(uid, add)"
    @menu="(uid, x, y) => designer.openPartMenu(uid, x, y)"
    @select-object="uid => selection.selectObject(uid)"
    @object-menu="(uid, x, y) => designer.openObjectMenu(uid, x, y)"
    @change-object="(uid, patch) => objects.update(uid, patch)"
    @move="offset => parts.move(offset)"
    @rotate="matrix => doc.rotateParts(selectedUids, matrix)"
    @resize="replaceParts"
    @put-fixing="(uid, fastener) => parts.putFixing(uid, fastener)"
    @select-fixing="uid => selection.selectFixing(uid)"
    @gesture="active => designer.gesture(active)"
    @drag="motion.move"
  >
    <template #overlay>
      <MotionPanel
        v-if="testing"
        v-model:physics="physics"
        v-model:loaded="loaded"
        v-model:push="push"
        v-model:hold="hold"
        :frames="frames"
        :values="values"
        :blockers="blockers"
        :auto="automatic"
        :focus="focus"
        :statics="statics"
        :physics-state="physicsState"
        :readout="readout"
        :mounting="draft.mounting"
        :load-kg="TEST_LOAD_KG"
        @move="motion.move"
        @open-all="motion.openAll"
        @close-all="motion.closeAll"
        @reset="motion.reset"
        @focus="uid => focus = uid"
        @close="testing = false"
      />
    </template>
  </FurnitureViewport>
</template>
