<script setup lang="ts">
import { Loader2, Settings as SettingsIcon } from '@lucide/vue'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import PageHeader from '@/components/PageHeader.vue'
import SettingsNav from './components/SettingsNav.vue'
import { SETTINGS_SECTIONS } from './sections'
import { useSettingsForm } from './useSettingsForm'

/** The settings of the company and of the browser, one section at a time. */
const route = useRoute()
const { saving } = useSettingsForm()
const section = computed(() => SETTINGS_SECTIONS.find(s => route.path === `/configuracoes/${s.path}`))
</script>

<template>
  <div class="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
    <PageHeader title="Configurações" :icon="SettingsIcon" tone="primary" description="A empresa, as pessoas, as regras dos projetos e as conexões.">
      <template #actions>
        <span v-if="saving" class="text-muted-foreground flex items-center gap-1.5 text-xs">
          <Loader2 class="size-3 animate-spin" /> Salvando…
        </span>
      </template>
    </PageHeader>

    <div class="grid items-start gap-6 md:grid-cols-[13rem_minmax(0,1fr)]">
      <SettingsNav />
      <section class="min-w-0 space-y-6" :aria-label="section?.title">
        <header v-if="section" class="space-y-0.5">
          <h2 class="text-xl font-bold tracking-tight">
            {{ section.title }}
          </h2>
          <p class="text-muted-foreground text-sm text-pretty">
            {{ section.description }}
          </p>
        </header>
        <RouterView />
      </section>
    </div>
  </div>
</template>
