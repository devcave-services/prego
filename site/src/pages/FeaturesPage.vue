<script setup lang="ts">
import { links, useSite } from '../site'

const { copy } = useSite()
</script>

<template>
  <section class="opening">
    <div class="wrap">
      <h1>{{ copy.features.title }}</h1>
      <p>{{ copy.features.text }}</p>
      <nav class="jumps" :aria-label="copy.nav.features">
        <a v-for="(group, name) in copy.features.groups" :key="name" :href="`#${name}`">{{ group.title }}</a>
      </nav>
    </div>
  </section>

  <section v-for="(group, name, i) in copy.features.groups" :id="name" :key="name" class="band feature" :class="name">
    <div class="wrap">
      <div class="intro">
        <h2>{{ group.title }}</h2>
        <p>{{ group.text }}</p>
      </div>
      <figure>
        <img :src="`/shots/${name}.webp`" :alt="group.shot" width="1600" height="1000" :loading="i ? 'lazy' : 'eager'">
      </figure>
      <dl class="points">
        <div v-for="point in group.list" :key="point.name">
          <dt>{{ point.name }}</dt>
          <dd>{{ point.text }}</dd>
        </div>
      </dl>
    </div>
  </section>

  <section class="band ending">
    <div class="wrap">
      <h2>{{ copy.ending }}</h2>
      <a :href="links.register" class="button">{{ copy.nav.register }}</a>
    </div>
  </section>
</template>
