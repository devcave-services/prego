<script setup lang="ts">
import type { Locale, PageName } from '../site'
import { links, locales, paths, useSite } from '../site'
import BrandMark from './BrandMark.vue'
import FlagIcon from './FlagIcon.vue'

const { copy, page, path } = useSite()
const pages: PageName[] = ['features', 'plans', 'contact']
</script>

<template>
  <footer>
    <div class="wrap">
      <div>
        <span class="brand"><BrandMark /> Martellus</span>
        <p>{{ copy.footer[0] }} <i lang="la">martellus</i>{{ copy.footer[1] }}</p>
      </div>
      <nav :aria-label="copy.nav.menu">
        <a v-for="name in pages" :key="name" :href="path(name)">{{ copy.nav[name as 'features'] }}</a>
        <a :href="links.login">{{ copy.nav.login }}</a>
      </nav>
      <nav :aria-label="copy.nav.language">
        <a v-for="(language, code) in locales" :key="code" :href="paths[code as Locale][page]" :lang="code" :hreflang="code"><FlagIcon :locale="code as Locale" /> {{ language.name }}</a>
      </nav>
    </div>
  </footer>
</template>
