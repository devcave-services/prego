<script setup lang="ts">
import { Bolt, Home, Layers, Package, Plus, Tag, X } from '@lucide/vue'
import { computed } from 'vue'
import NumberField from '@/components/NumberField.vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import InspectorSection from '@/components/editor/InspectorSection.vue'
import OptionPicker from '@/components/editor/OptionPicker.vue'
import PropertyField from '@/components/editor/PropertyField.vue'
import FasteningDefaults from '@/modules/furniture/components/FasteningDefaults.vue'
import MaterialPicker from '@/modules/furniture/components/MaterialPicker.vue'
import UsedMaterials from '@/modules/furniture/components/UsedMaterials.vue'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { formatDims, formatNumber, loadProfileLabels, mountingHints, mountingLabels } from '@/lib/format'
import { FURNITURE_CATEGORY_OPTIONS, LOAD_PROFILE_OPTIONS, MOUNTING_OPTIONS } from '@/lib/options'
import { boundingBox } from '@/lib/parts'
import { useDesigner } from '@/modules/furniture/designer/Designer'
import { useMaterialsStore, useSettingsStore } from '@/stores'

/** The furniture as a whole: category, how it is installed, its default joinery and loose hardware. */
const { draft: furniture, doc, subject, parts } = useDesigner()
const materials = useMaterialsStore()
const settings = useSettingsStore()

const size = computed(() => boundingBox(furniture.value.parts))
const overridden = computed(() => furniture.value.joint_overrides.length)

function addAccessory() {
  const material = materials.accessories[0]
  if (material)
    furniture.value.accessories.push({ material_id: material.id, quantity: 1 })
}
</script>

<template>
  <div class="grid">
    <InspectorSection id="furniture-identity" title="Identificação" :icon="Tag" :summary="formatDims(size.width_mm, size.height_mm, size.depth_mm)">
      <PropertyField v-if="!subject.isModule" label="Categoria">
        <OptionPicker
          :model-value="furniture.category"
          :options="FURNITURE_CATEGORY_OPTIONS"
          title="Categoria do móvel"
          @update:model-value="value => value && (furniture.category = value)"
        />
      </PropertyField>
      <PropertyField label="Descrição" for="furniture-description">
        <Textarea
          id="furniture-description"
          rows="2"
          :model-value="furniture.description ?? ''"
          @update:model-value="value => furniture.description = String(value) || null"
        />
      </PropertyField>
      <p class="text-muted-foreground text-[11px]">
        O nome fica na barra de cima. As medidas totais vêm das peças.<template v-if="subject.isModule"> A seção e os cômodos mudam na página Módulos.</template>
      </p>
    </InspectorSection>

    <InspectorSection v-if="furniture.parts.length" id="furniture-materials" title="Materiais das peças" :icon="Layers">
      <UsedMaterials :parts="furniture.parts" :materials="materials.cuttable" @swap="(from, to) => parts.swapMaterial(furniture.parts, from, to)" />
    </InspectorSection>

    <InspectorSection id="furniture-install" title="Instalação" :icon="Home" :summary="mountingLabels[furniture.mounting]">
      <PropertyField label="Fixação no ambiente" :hint="mountingHints[furniture.mounting]">
        <IconToggleGroup v-model="furniture.mounting" :options="MOUNTING_OPTIONS" labels="below" label="Fixação no ambiente" data-testid="mounting" />
      </PropertyField>
      <PropertyField label="Carga nas prateleiras" :hint="`${loadProfileLabels[furniture.load_profile]}, ${formatNumber(settings.analysis.loads[furniture.load_profile])} kg/m²`">
        <IconToggleGroup v-model="furniture.load_profile" :options="LOAD_PROFILE_OPTIONS" labels label="Carga nas prateleiras" />
      </PropertyField>
    </InspectorSection>

    <InspectorSection id="furniture-fastening" title="Fixação padrão" :icon="Bolt" :summary="overridden ? `${overridden} personalizada${overridden > 1 ? 's' : ''}` : undefined">
      <FasteningDefaults v-model="furniture.fastening" :overridden="overridden" @clear-overrides="doc.clearOverrides()" />
    </InspectorSection>

    <InspectorSection id="furniture-accessories" title="Ferragens e acabamentos" :icon="Package" :summary="String(furniture.accessories.length)">
      <div v-for="(accessory, i) in furniture.accessories" :key="i" class="flex items-end gap-2">
        <div class="min-w-0 flex-1">
          <MaterialPicker
            :model-value="accessory.material_id"
            :materials="materials.accessories"
            title="Ferragem ou acabamento"
            @update:model-value="value => value !== null && (accessory.material_id = value)"
          />
        </div>
        <div class="w-20">
          <NumberField v-model="accessory.quantity" :min="1" />
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Remover" class="mb-1" @click="furniture.accessories.splice(i, 1)">
          <X />
        </Button>
      </div>
      <p v-if="!furniture.accessories.length" class="text-muted-foreground text-xs">
        Dobradiças, corrediças, puxadores, fita de borda… As ferragens previstas na aba Fixação podem ser trazidas para cá.
      </p>
      <Button size="xs" variant="outline" class="justify-self-start" :disabled="!materials.accessories.length" @click="addAccessory">
        <Plus /> Adicionar
      </Button>
    </InspectorSection>
  </div>
</template>
