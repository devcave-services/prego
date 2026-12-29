<script setup lang="ts">
import type { Stage } from '../scene/Stage'
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { links, useSite } from '../site'

const { copy, path } = useSite()
const canvas = ref<HTMLCanvasElement | null>(null)
const story = ref<HTMLElement | null>(null)
const stage = shallowRef<Stage | null>(null)
const flat = ref(false)

/** How far the reader is, in sections: 1.5 is halfway between the second and the third. */
function progress(): number {
  const middle = innerHeight / 2
  const middles = [...story.value!.querySelectorAll('section')].map((section) => {
    const { top, height } = section.getBoundingClientRect()

    return top + height / 2
  })
  const next = middles.findIndex(y => y > middle)
  if (next === 0)
    return 0
  if (next < 0)
    return middles.length - 1

  return next - (middles[next]! - middle) / (middles[next]! - middles[next - 1]!)
}

const follow = () => stage.value?.goTo(progress())

onMounted(async () => {
  try {
    const { Stage } = await import('../scene/Stage')
    stage.value = new Stage(canvas.value!)
    follow()
    addEventListener('scroll', follow, { passive: true })
    addEventListener('resize', follow)
    setTimeout(() => stage.value?.strike(), 900)
  }
  catch (error) {
    // No WebGL: the sections keep their own colours, and the page reads the same...
    flat.value = true
    console.warn('The 3D scenes are off:', error)
  }
})

onBeforeUnmount(() => {
  removeEventListener('scroll', follow)
  removeEventListener('resize', follow)
})
</script>

<template>
  <div ref="story" class="story" :class="{ live: stage, flat }">
    <div class="scene" aria-hidden="true">
      <canvas ref="canvas" />
    </div>

    <section class="hero">
      <div class="text">
        <h1>{{ copy.hero.title }}</h1>
        <p>{{ copy.hero.text }}</p>
        <div class="actions">
          <a :href="links.register" class="button">{{ copy.nav.register }}</a>
          <button v-if="stage" type="button" class="button quiet" @click="stage.strike()">
            {{ copy.hero.strike }}
          </button>
        </div>
      </div>
    </section>

    <section v-for="(chapter, name) in copy.chapters" :key="name" :class="name">
      <div class="text">
        <h2>{{ chapter.title }}</h2>
        <p>{{ chapter.text }}</p>
        <dl v-if="chapter.figures.length">
          <div v-for="figure in chapter.figures" :key="figure.label">
            <dt>{{ figure.label }}</dt>
            <dd>{{ figure.value }}</dd>
          </div>
        </dl>
      </div>
    </section>
  </div>

  <section class="band dark">
    <div class="wrap split">
      <div>
        <h2>{{ copy.assistant.title }}</h2>
        <p v-for="text in copy.assistant.text" :key="text">
          {{ text }}
        </p>
        <p>
          <a :href="path('features')" class="button light">{{ copy.assistant.all }}</a>
        </p>
      </div>
      <div class="chat" role="group" :aria-label="copy.assistant.chatLabel">
        <p v-for="(message, i) in copy.assistant.chat" :key="message" :class="{ mine: i % 2 === 0 }">
          {{ message }}
        </p>
      </div>
    </div>
  </section>

  <section class="band questions">
    <div class="wrap">
      <h2>{{ copy.questions.title }}</h2>
      <details v-for="{ question, answer } in copy.questions.list" :key="question">
        <summary>{{ question }}</summary>
        <p>{{ answer }}</p>
      </details>
    </div>
  </section>

  <section class="band ending">
    <div class="wrap">
      <h2>{{ copy.ending }}</h2>
      <a :href="links.register" class="button">{{ copy.nav.register }}</a>
    </div>
  </section>
</template>
