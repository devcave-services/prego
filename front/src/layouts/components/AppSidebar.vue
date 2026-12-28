<script setup lang="ts">
import { Armchair, Boxes, Building2, House, LayoutDashboard, LayoutGrid, Moon, PanelLeft, Plug, Settings, ShieldCheck, Sun } from '@lucide/vue'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import { useTheme } from '@/composables/useTheme'
import { useAuthStore } from '@/stores/auth'
import TenantMenu from './TenantMenu.vue'
import UserMenu from './UserMenu.vue'

const route = useRoute()
const auth = useAuthStore()
const { isDark, toggle: toggleDark } = useTheme()
const { isMobile, state, toggleSidebar } = useSidebar()

const projectItems = [
  { title: 'Painel', to: '/', icon: LayoutDashboard },
  { title: 'Materiais', to: '/materiais', icon: Boxes },
  { title: 'Móveis', to: '/moveis', icon: Armchair },
  { title: 'Módulos', to: '/modulos', icon: LayoutGrid },
  { title: 'Montagem da casa', to: '/montagem', icon: House },
]
const tenantItems = [
  { title: 'Pessoas e convites', to: '/empresa', icon: Building2 },
  { title: 'Conectar via MCP', to: '/mcp', icon: Plug },
  { title: 'Configurações', to: '/configuracoes', icon: Settings },
]
const adminItems = [{ title: 'Catálogo compartilhado', to: '/administracao', icon: ShieldCheck }]

const groups = computed(() => [
  { title: 'Projeto', items: projectItems },
  { title: 'Empresa', items: tenantItems },
  ...(auth.isAdmin ? [{ title: 'Administração', items: adminItems }] : []),
])

function isActive(to: string): boolean {
  return to === '/' ? route.path === '/' : route.path.startsWith(to)
}
</script>

<template>
  <Sidebar collapsible="icon" variant="floating">
    <SidebarHeader>
      <SidebarMenu>
        <SidebarMenuItem>
          <TenantMenu />
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarHeader>

    <SidebarContent>
      <SidebarGroup v-for="group in groups" :key="group.title">
        <SidebarGroupLabel>{{ group.title }}</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarMenuItem v-for="item in group.items" :key="item.to">
              <SidebarMenuButton as-child :is-active="isActive(item.to)" :tooltip="item.title">
                <RouterLink :to="item.to">
                  <component :is="item.icon" />
                  <span>{{ item.title }}</span>
                </RouterLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>

    <SidebarFooter>
      <SidebarMenu>
        <SidebarMenuItem v-if="!isMobile">
          <SidebarMenuButton :tooltip="state === 'collapsed' ? 'Abrir menu' : 'Recolher menu'" data-testid="toggle-menu" @click="toggleSidebar()">
            <PanelLeft />
            <span>Recolher menu</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
        <SidebarMenuItem>
          <SidebarMenuButton :tooltip="isDark ? 'Tema claro' : 'Tema escuro'" @click="toggleDark()">
            <Sun v-if="isDark" />
            <Moon v-else />
            <span>{{ isDark ? 'Tema claro' : 'Tema escuro' }}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
        <SidebarMenuItem>
          <UserMenu />
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarFooter>
    <SidebarRail />
  </Sidebar>
</template>
