<script setup lang="ts">
import type { PlanName } from '../prices'
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { sendMessage } from '../api'
import { useSite } from '../site'

const { copy, locale } = useSite()
const words = copy.contact
type Topic = keyof typeof words.topics
type Field = keyof typeof words.errors

const form = reactive({ name: '', email: '', topic: 'question' as Topic, message: '', website: '' })
const wrong = ref<Field[]>([])
const state = ref<'writing' | 'sending' | 'sent' | 'failed' | 'tooMany'>('writing')
const ready = ref(false)
const done = ref<HTMLElement | null>(null)
const element = ref<HTMLFormElement | null>(null)
const problem = computed(() => state.value === 'failed' ? words.failed : state.value === 'tooMany' ? words.tooMany : '')

onMounted(() => {
  ready.value = true
  const plan = new URLSearchParams(location.search).get('plan')
  if (plan && Object.hasOwn(copy.plans.list, plan)) {
    form.topic = 'plans'
    form.message = `${words.planWanted.replace('{plan}', copy.plans.list[plan as PlanName].name)} `
  }
})

async function send() {
  wrong.value = (Object.keys(words.errors) as Field[]).filter(field =>
    field === 'email' ? !/^\S[^\s@]*@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) : !form[field].trim())
  if (!wrong.value.length) {
    state.value = 'sending'
    const answer = await sendMessage({ ...form, topic: words.topics[form.topic], language: locale })
    state.value = answer.state
    wrong.value = answer.wrong.filter((field): field is Field => field in words.errors)
  }
  await nextTick()
  if (state.value === 'sent')
    done.value!.focus()
  else
    element.value!.querySelector<HTMLElement>('[aria-invalid=true]')?.focus()
}

function again() {
  form.message = ''
  state.value = 'writing'
}
</script>

<template>
  <section class="opening contact">
    <div class="wrap split">
      <div>
        <h1>{{ words.title }}</h1>
        <p>{{ words.text }}</p>
      </div>

      <div v-if="state === 'sent'" ref="done" class="card" tabindex="-1" role="status">
        <h2>{{ words.sent }}</h2>
        <p>{{ words.sentText }} <strong>{{ form.email }}</strong>.</p>
        <button type="button" class="button" @click="again">
          {{ words.again }}
        </button>
      </div>

      <form v-else ref="element" class="card" novalidate @submit.prevent="send">
        <label>
          <span>{{ words.name }}</span>
          <input v-model="form.name" name="name" autocomplete="name" maxlength="120" :aria-invalid="wrong.includes('name')" aria-describedby="name-error">
          <small v-if="wrong.includes('name')" id="name-error">{{ words.errors.name }}</small>
        </label>
        <label>
          <span>{{ words.email }}</span>
          <input v-model="form.email" name="email" type="email" autocomplete="email" maxlength="255" :aria-invalid="wrong.includes('email')" aria-describedby="email-error">
          <small v-if="wrong.includes('email')" id="email-error">{{ words.errors.email }}</small>
        </label>
        <label>
          <span>{{ words.topic }}</span>
          <select v-model="form.topic" name="topic">
            <option v-for="(name, topic) in words.topics" :key="topic" :value="topic">{{ name }}</option>
          </select>
        </label>
        <label>
          <span>{{ words.message }}</span>
          <textarea v-model="form.message" name="message" rows="6" maxlength="5000" :aria-invalid="wrong.includes('message')" aria-describedby="message-error" />
          <small v-if="wrong.includes('message')" id="message-error">{{ words.errors.message }}</small>
        </label>
        <!-- Only programs fill this one in... -->
        <input v-model="form.website" class="trap" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">

        <p v-if="problem" class="problem" role="alert">
          {{ problem }}
        </p>
        <button type="submit" class="button" :disabled="!ready || state === 'sending'">
          {{ state === 'sending' ? words.sending : words.send }}
        </button>
      </form>
    </div>
  </section>
</template>
