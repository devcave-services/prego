<script setup lang="ts">
import type { PlanName } from '../prices'
import { prices } from '../prices'
import { links, useSite } from '../site'

const { copy, locale, path } = useSite()
</script>

<template>
  <section class="opening">
    <div class="wrap">
      <h1>{{ copy.plans.title }}</h1>
      <p>{{ copy.plans.text }}</p>
    </div>
  </section>

  <section class="plans">
    <div class="wrap">
      <ul>
        <li v-for="(plan, name) in copy.plans.list" :key="name" :class="name">
          <h2>{{ plan.name }}</h2>
          <p>{{ plan.text }}</p>
          <ul>
            <li v-for="point in plan.points" :key="point">
              {{ point }}
            </li>
          </ul>
          <strong>{{ prices[name as PlanName][locale] ?? copy.plans.onRequest }}</strong>
          <a :href="`${path('contact')}?plan=${name}`" class="button">{{ copy.plans.ask }}</a>
        </li>
      </ul>
    </div>
  </section>

  <section class="band included">
    <div class="wrap split">
      <div>
        <h2>{{ copy.plans.included }}</h2>
        <p>
          <a :href="path('features')">{{ copy.assistant.all }}</a>
        </p>
      </div>
      <ul>
        <li v-for="item in copy.plans.includes" :key="item">
          {{ item }}
        </li>
      </ul>
    </div>
  </section>

  <section class="band ending">
    <div class="wrap">
      <h2>{{ copy.plans.tryTitle }}</h2>
      <p>{{ copy.plans.tryText }}</p>
      <a :href="links.register" class="button">{{ copy.nav.register }}</a>
    </div>
  </section>
</template>
