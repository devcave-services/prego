<script setup lang="ts">
import { Building2, Check, ChevronsUpDown, MailOpen, Plus, Users } from '@lucide/vue'
import AppLogo from '@/components/AppLogo.vue'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { SidebarMenuButton, useSidebar } from '@/components/ui/sidebar'
import { useAuthStore } from '@/stores/auth'

/** The company the user is working for, and the way to another of theirs. */
const auth = useAuthStore()
const { isMobile } = useSidebar()
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <SidebarMenuButton size="lg" class="data-[state=open]:bg-sidebar-accent group-data-[collapsible=icon]:rounded-[22%]" :tooltip="auth.tenant?.name" data-testid="tenant-menu">
        <div class="relative">
          <AppLogo class="size-9!" />
          <span v-if="auth.invitations.length" class="border-sidebar absolute -top-1 -right-1 size-3 rounded-full border-2 bg-brand-tertiary" title="Você tem convites" />
        </div>
        <div class="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
          <span class="truncate text-lg leading-5 font-bold tracking-tight">Martellus</span>
          <span class="text-sidebar-foreground/70 truncate text-xs" data-testid="current-tenant">{{ auth.tenant?.name }}</span>
        </div>
        <ChevronsUpDown class="mr-1 ml-auto size-4 group-data-[collapsible=icon]:hidden" />
      </SidebarMenuButton>
    </DropdownMenuTrigger>
    <DropdownMenuContent class="min-w-60" :side="isMobile ? 'bottom' : 'right'" align="start" :side-offset="4">
      <DropdownMenuLabel class="text-muted-foreground text-xs font-normal">
        Suas empresas
      </DropdownMenuLabel>
      <DropdownMenuItem v-for="tenant in auth.tenants" :key="tenant.id" data-testid="switch-tenant" @select="auth.switchTo(tenant.id)">
        <Building2 />
        <span class="truncate">{{ tenant.name }}</span>
        <Check v-if="tenant.id === auth.tenant?.id" class="ml-auto" />
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem v-if="auth.invitations.length" as-child>
        <RouterLink to="/configuracoes/pessoas">
          <MailOpen /> {{ auth.invitations.length === 1 ? '1 convite para você' : `${auth.invitations.length} convites para você` }}
        </RouterLink>
      </DropdownMenuItem>
      <DropdownMenuItem as-child>
        <RouterLink to="/configuracoes/pessoas">
          <Users /> Pessoas e convites
        </RouterLink>
      </DropdownMenuItem>
      <DropdownMenuItem as-child>
        <RouterLink to="/configuracoes/empresa">
          <Plus /> Nova empresa
        </RouterLink>
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
