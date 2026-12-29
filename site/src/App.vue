<script setup lang="ts">
import type { Component } from 'vue'
import type { PageName, Site } from './site'
import { provide } from 'vue'
import SiteFooter from './components/SiteFooter.vue'
import SiteHeader from './components/SiteHeader.vue'
import ContactPage from './pages/ContactPage.vue'
import FeaturesPage from './pages/FeaturesPage.vue'
import HomePage from './pages/HomePage.vue'
import PlansPage from './pages/PlansPage.vue'
import { siteKey } from './site'

const props = defineProps<{ site: Site }>()
// eslint-disable-next-line vue/no-setup-props-reactivity-loss -- A page never changes into another: each is its own file
provide(siteKey, props.site)

const pages: Record<PageName, Component> = { home: HomePage, features: FeaturesPage, plans: PlansPage, contact: ContactPage }
</script>

<template>
  <SiteHeader />
  <main>
    <component :is="pages[site.page]" />
  </main>
  <SiteFooter />
</template>
