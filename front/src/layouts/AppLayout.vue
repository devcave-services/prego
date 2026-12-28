<script setup lang="ts">
import { useRoute } from 'vue-router'
import AppLogo from '@/components/AppLogo.vue'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import AppSidebar from '@/layouts/components/AppSidebar.vue'

const route = useRoute()
</script>

<template>
  <SidebarProvider>
    <AppSidebar />
    <SidebarInset class="h-svh min-w-0 overflow-hidden">
      <!-- Only on small screens: elsewhere the menu is always at hand... -->
      <header class="flex shrink-0 items-center gap-2.5 px-4 pt-3 md:hidden">
        <SidebarTrigger class="-ml-1" />
        <AppLogo class="size-8" />
        <span class="text-lg font-bold tracking-tight">Prego</span>
      </header>
      <div class="min-h-0 flex-1 overflow-y-auto">
        <RouterView v-slot="{ Component }">
          <component :is="Component" :key="route.fullPath" />
        </RouterView>
      </div>
    </SidebarInset>
  </SidebarProvider>
</template>
