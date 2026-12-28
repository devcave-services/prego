<script setup lang="ts">
import type { Component } from 'vue'
import { Bolt, House, Layers, LayoutGrid, Shapes, ShieldCheck } from '@lucide/vue'
import PageHeader from '@/components/PageHeader.vue'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import MaterialFamilies from './components/MaterialFamilies.vue'
import SharedHardware from './components/SharedHardware.vue'
import SharedModules from './components/SharedModules.vue'
import SharedPieces from './components/SharedPieces.vue'
import SharedRoomTypes from './components/SharedRoomTypes.vue'

/** The administrators' side of the catalog: what every company starts with. */
const sections: Array<{ value: string, label: string, icon: Component, content: Component }> = [
  { value: 'modules', label: 'Módulos', icon: LayoutGrid, content: SharedModules },
  { value: 'pieces', label: 'Peças', icon: Shapes, content: SharedPieces },
  { value: 'rooms', label: 'Cômodos', icon: House, content: SharedRoomTypes },
  { value: 'hardware', label: 'Ferragens', icon: Bolt, content: SharedHardware },
  { value: 'families', label: 'Materiais', icon: Layers, content: MaterialFamilies },
]
</script>

<template>
  <div class="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
    <PageHeader title="Catálogo compartilhado" :icon="ShieldCheck" tone="secondary" description="O que vem pronto para todas as empresas. Quem já mudou alguma coisa continua com a versão própria." />
    <Tabs :default-value="sections[0]!.value" class="gap-4">
      <TabsList class="w-full">
        <TabsTrigger v-for="section in sections" :key="section.value" :value="section.value" :data-testid="`admin-${section.value}`">
          <component :is="section.icon" /> {{ section.label }}
        </TabsTrigger>
      </TabsList>
      <TabsContent v-for="section in sections" :key="section.value" :value="section.value">
        <component :is="section.content" />
      </TabsContent>
    </Tabs>
  </div>
</template>
