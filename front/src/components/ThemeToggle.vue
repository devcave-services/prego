<script setup lang="ts">
import { Check, Moon, Sun } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useTheme } from '@/composables/useTheme'
import { THEME_OPTIONS } from '@/lib/options'

withDefaults(defineProps<{ size?: 'icon-sm' | 'icon' }>(), { size: 'icon-sm' })

const { preference, isDark } = useTheme()
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <Button variant="ghost" :size="size" aria-label="Tema" data-testid="theme-toggle">
        <Moon v-if="isDark" />
        <Sun v-else />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" class="w-40">
      <DropdownMenuItem v-for="option in THEME_OPTIONS" :key="option.value" :data-testid="`theme-${option.value}`" @select="preference = option.value">
        <component :is="option.icon" />
        {{ option.label }}
        <Check v-if="preference === option.value" class="ml-auto" />
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
