<script setup lang="ts">
import { Armchair, Box, LayoutGrid } from '@lucide/vue'
import EditorTabs from '@/components/editor/EditorTabs.vue'
import { ScrollArea } from '@/components/ui/scroll-area'
import { TabsContent } from '@/components/ui/tabs'
import { useHouseSession } from '@/modules/house/editor/HouseSession'
import FurnitureCatalog from './FurnitureCatalog.vue'
import ModelCatalog from './ModelCatalog.vue'
import RoomList from './RoomList.vue'

/** The left side of the house editor: furniture and models to insert, and the rooms. */
const { sidebarTab } = useHouseSession().view

const tabs = [
  { value: 'furniture', label: 'Móveis', icon: Armchair },
  { value: 'models', label: 'Modelos 3D', icon: Box },
  { value: 'rooms', label: 'Cômodos', icon: LayoutGrid },
] as const
</script>

<template>
  <EditorTabs v-model="sidebarTab" :tabs="tabs">
    <ScrollArea class="min-h-0 flex-1">
      <TabsContent value="furniture" class="mt-0">
        <FurnitureCatalog />
      </TabsContent>
      <TabsContent value="models" class="mt-0">
        <ModelCatalog />
      </TabsContent>
      <TabsContent value="rooms" class="mt-0">
        <RoomList />
      </TabsContent>
    </ScrollArea>
  </EditorTabs>
</template>
