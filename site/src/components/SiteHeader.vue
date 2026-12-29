<script setup lang="ts">
import type { Locale, PageName } from '../site'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { links, locales, paths, useSite } from '../site'
import BrandMark from './BrandMark.vue'
import FlagIcon from './FlagIcon.vue'

const { copy, locale, page, path } = useSite()
const pages: PageName[] = ['features', 'plans', 'contact']
const bar = ref<HTMLElement | null>(null)

/** The menus are <details>, so they open without JavaScript; with it, they also close by themselves. */
function close(event: Event) {
  const escaped = event instanceof KeyboardEvent && event.key === 'Escape'
  if (event instanceof KeyboardEvent && !escaped)
    return
  for (const menu of bar.value!.querySelectorAll<HTMLDetailsElement>('details[open]')) {
    if (escaped || !menu.contains(event.target as Node)) {
      menu.open = false
      if (escaped)
        menu.querySelector('summary')!.focus()
    }
  }
}

onMounted(() => {
  document.addEventListener('click', close)
  document.addEventListener('keydown', close)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', close)
  document.removeEventListener('keydown', close)
})
</script>

<template>
  <header ref="bar" class="bar">
    <a :href="path('home')" class="brand"><BrandMark /> Martellus</a>

    <nav class="wide" :aria-label="copy.nav.main">
      <a v-for="name in pages" :key="name" :href="path(name)" :aria-current="name === page ? 'page' : undefined">{{ copy.nav[name as 'features'] }}</a>
    </nav>

    <div class="side">
      <details class="menu wide">
        <summary :aria-label="`${copy.nav.language}: ${locales[locale].name}`">
          <FlagIcon :locale="locale" /> {{ locales[locale].short }}
        </summary>
        <div class="sheet">
          <a v-for="(language, code) in locales" :key="code" :href="paths[code as Locale][page]" :lang="code" :hreflang="code" :aria-current="code === locale ? 'true' : undefined"><FlagIcon :locale="code as Locale" /> {{ language.name }}</a>
        </div>
      </details>
      <a :href="links.login" class="wide">{{ copy.nav.login }}</a>
      <a :href="links.register" class="button small">{{ copy.nav.register }}</a>

      <details class="menu narrow">
        <summary>{{ copy.nav.menu }}</summary>
        <div class="sheet">
          <a v-for="name in pages" :key="name" :href="path(name)" :aria-current="name === page ? 'page' : undefined">{{ copy.nav[name as 'features'] }}</a>
          <a :href="links.login">{{ copy.nav.login }}</a>
          <hr>
          <a v-for="(language, code) in locales" :key="code" :href="paths[code as Locale][page]" :lang="code" :hreflang="code" :aria-current="code === locale ? 'true' : undefined"><FlagIcon :locale="code as Locale" /> {{ language.name }}</a>
        </div>
      </details>
    </div>
  </header>
</template>
