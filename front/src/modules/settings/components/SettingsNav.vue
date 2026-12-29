<script setup lang="ts">
import { useTemplateRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { SETTINGS_GROUPS } from '../sections'

/** The menu of the settings: down the left side, or a row that scrolls on small screens. */
const auth = useAuthStore()
const route = useRoute()
const nav = useTemplateRef('nav')

// On a phone the row is wider than the screen: the section that's open shouldn't be out of sight...
watch([() => route.path, nav], () => nav.value?.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest', inline: 'center' }), { flush: 'post' })
</script>

<template>
  <nav ref="nav" class="flex min-w-0 gap-1 overflow-x-auto max-md:-mx-4 max-md:px-4 max-md:pb-1 md:sticky md:top-6 md:grid md:gap-5" aria-label="Seções das configurações" data-testid="settings-nav">
    <div v-for="group in SETTINGS_GROUPS" :key="group.title" class="flex gap-1 md:grid md:gap-0.5">
      <p class="text-muted-foreground px-2.5 pb-1 text-xs font-medium max-md:hidden">
        {{ group.title }}
      </p>
      <RouterLink
        v-for="section in group.sections"
        :key="section.path"
        :to="`/configuracoes/${section.path}`"
        class="hover:bg-accent focus-visible:ring-ring/50 flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-inset"
        active-class="bg-selected font-medium"
        :data-testid="`settings-${section.path}`"
      >
        <component :is="section.icon" class="size-4 shrink-0" />
        {{ section.title }}
        <span
          v-if="section.path === 'pessoas' && auth.invitations.length"
          class="bg-brand-tertiary text-cream ml-auto rounded-full px-1.5 text-xs font-medium"
          :title="auth.invitations.length === 1 ? '1 convite para você' : `${auth.invitations.length} convites para você`"
        >{{ auth.invitations.length }}</span>
      </RouterLink>
    </div>
  </nav>
</template>
