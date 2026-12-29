<script setup lang="ts">
import type { MenuHandle } from '@/composables/EditorView'
import { computed } from 'vue'
import RenderDialog from '@/components/RenderDialog.vue'
import ModelDialog from '@/components/models/ModelDialog.vue'
import SceneObjectMenu from '@/components/models/SceneObjectMenu.vue'
import ModuleDialog from '@/components/catalog/ModuleDialog.vue'
import ProductionDialog from '@/components/production/ProductionDialog.vue'
import { BillOfMaterials } from '@/domain/production'
import { useDesigner } from '@/modules/furniture/designer/Designer'
import { useMaterialsStore } from '@/stores'
import { furnitureContent } from '@/three/render/content'
import JointDialog from './JointDialog.vue'
import PartContextMenu from './PartContextMenu.vue'
import PieceDialog from './PieceDialog.vue'
import PiecesManagerDialog from './PiecesManagerDialog.vue'

/** Everything that opens over the designer: right-click menus and dialogs. */
const designer = useDesigner()
const { draft, doc, view, selection, analysis, parts, models, catalog, editedJointKey } = designer
const { part, object } = selection
const { report, estimate, names, bounds } = analysis
const { moduleOpen, moduleDetails, moduleUids, pieceOpen, pieceDraft, editedPiece, managerOpen, saving } = catalog
const materials = useMaterialsStore()

const productionOpen = view.dialogState('production')
const renderOpen = view.dialogState('render')
const modelsOpen = view.dialogState('models')

/** What to buy and to cut, as the draft is now; only worked out while its dialog is open. */
const bom = computed(() => new BillOfMaterials({ furniture: draft.value, materials: materials.items, estimate: estimate.value, fasteners: report.value.fasteners }))

const joint = computed(() => report.value.joints.find(j => j.key === editedJointKey.value))
const jointOpen = computed({
  get: () => Boolean(joint.value),
  set: (open) => {
    if (!open)
      editedJointKey.value = null
  },
})
</script>

<template>
  <PartContextMenu :ref="menu => { designer.partMenu.value = menu as MenuHandle | null }" />
  <SceneObjectMenu :ref="menu => { designer.objectMenu.value = menu as MenuHandle | null }" :title="object?.name ?? 'Modelo 3D'" :actions="models" />

  <ModuleDialog
    v-model:open="moduleOpen"
    :title="moduleUids ? `Salvar ${moduleUids.length} peças como módulo` : 'Salvar como módulo'"
    description="Uma cópia fica guardada em Módulos, para usar em qualquer móvel. Este continua como está."
    :initial="moduleDetails"
    :busy="saving"
    @save="details => catalog.saveModule(details)"
  />
  <PieceDialog
    v-model:open="pieceOpen"
    :initial="pieceDraft"
    :origin="editedPiece?.origin ?? null"
    :materials="materials.cuttable"
    :busy="saving"
    @save="(input, addNow) => catalog.savePiece(input, addNow)"
  />
  <PiecesManagerDialog
    v-model:open="managerOpen"
    @create="catalog.newPiece()"
    @edit="piece => catalog.editPiece(piece)"
    @remove="piece => catalog.removePiece(piece)"
  />

  <ModelDialog v-model:open="modelsOpen" :hint="`Só decora o móvel: fica em cima ${part ? `de ${part.name}` : 'dele'} e não entra no custo nem no corte.`" @insert="model => designer.insertModel(model)" />
  <JointDialog
    v-if="joint"
    v-model:open="jointOpen"
    :joint="joint"
    :override="doc.override(joint.key)"
    :names="names"
    :fastening="draft.fastening"
    @update="patch => doc.setOverride(joint!.key!, patch)"
    @reset="doc.clearOverride(joint!.key!)"
  />
  <RenderDialog v-model:open="renderOpen" :name="draft.name" :build="() => furnitureContent(draft, materials.byId)" />
  <ProductionDialog
    v-if="productionOpen"
    v-model:open="productionOpen"
    :bom="bom"
    :name="draft.name"
    :size="bounds"
    @select-part="uid => selection.inspect(uid)"
    @apply-hardware="updates => parts.applyHardware(updates)"
  />
</template>
