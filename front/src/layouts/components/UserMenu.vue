<script setup lang="ts">
import { Check, ChevronsUpDown, LogOut } from '@lucide/vue'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useTheme } from '@/composables/useTheme'
import { THEME_OPTIONS } from '@/lib/options'
import { SidebarMenuButton, useSidebar } from '@/components/ui/sidebar'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const { isMobile } = useSidebar()
const { preference } = useTheme()

const initials = computed(() => {
  const words = auth.user?.name.trim().split(/\s+/) ?? []

  return words.slice(0, 2).map(word => word[0]?.toUpperCase()).join('') || '?'
})

async function logout() {
  await auth.logout()
  await router.replace({ name: 'login' })
}
</script>

<template>
  <DropdownMenu v-if="auth.user">
    <DropdownMenuTrigger as-child>
      <SidebarMenuButton size="lg" class="data-[state=open]:bg-sidebar-accent" :tooltip="auth.user.name">
        <div class="bg-brand-secondary text-brand-dark flex aspect-square size-9 items-center justify-center rounded-lg text-xs font-bold">
          {{ initials }}
        </div>
        <div class="grid flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
          <span class="truncate font-medium">{{ auth.user.name }}</span>
          <span class="text-sidebar-foreground/70 truncate text-xs">{{ auth.user.email }}</span>
        </div>
        <ChevronsUpDown class="mr-1 ml-auto size-4 group-data-[collapsible=icon]:hidden" />
      </SidebarMenuButton>
    </DropdownMenuTrigger>
    <DropdownMenuContent class="min-w-56" :side="isMobile ? 'bottom' : 'right'" align="end" :side-offset="4">
      <DropdownMenuLabel class="font-normal">
        <div class="grid text-sm leading-tight">
          <span class="truncate font-medium">{{ auth.user.name }}</span>
          <span class="text-muted-foreground truncate text-xs">{{ auth.user.email }}</span>
        </div>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuLabel class="text-muted-foreground text-xs font-normal">
        Tema
      </DropdownMenuLabel>
      <DropdownMenuItem v-for="option in THEME_OPTIONS" :key="option.value" @select.prevent="preference = option.value">
        <component :is="option.icon" />
        {{ option.label }}
        <Check v-if="preference === option.value" class="ml-auto" />
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="logout">
        <LogOut />
        Sair
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
