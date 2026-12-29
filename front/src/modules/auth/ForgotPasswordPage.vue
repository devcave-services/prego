<script setup lang="ts">
import { LoaderCircle, MailCheck } from '@lucide/vue'
import { onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '@/api'
import AuthCard from '@/components/AuthCard.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import AuthField from './components/AuthField.vue'
import { emailFrom, useAuthForm } from './useAuthForm'

const form = reactive({ email: emailFrom(useRoute()) })
const { errors, message, submitting, submit } = useAuthForm<'email'>()
const sentTo = ref<string | null>(null)
const sendsMail = ref(true)

onMounted(async () => {
  sendsMail.value = await api.mail.status().then(mail => mail.configured, () => true)
})

async function send() {
  if (await submit(() => api.auth.forgotPassword(form.email)))
    sentTo.value = form.email
}
</script>

<template>
  <AuthCard title="Esqueci minha senha" description="Mandamos um link para você escolher outra.">
    <div v-if="sentTo" class="grid justify-items-start gap-3 text-sm" data-testid="reset-sent">
      <MailCheck class="text-primary size-8" />
      <p>
        Se <strong class="break-all">{{ sentTo }}</strong> tem conta no Martellus, o link já está a caminho. Ele vale por 60 minutos.
      </p>
      <p class="text-muted-foreground">
        Não chegou? Olhe a caixa de spam ou espere um minuto e peça de novo.
      </p>
      <Button variant="outline" @click="sentTo = null">
        Pedir de novo
      </Button>
    </div>

    <form v-else class="grid gap-4" novalidate @submit.prevent="send">
      <Alert v-if="message" variant="destructive">
        <AlertDescription>{{ message }}</AlertDescription>
      </Alert>
      <Alert v-if="!sendsMail">
        <AlertDescription>O envio de e-mails está desligado nesta instalação, então o link não vai chegar. Fale com quem cuida dela.</AlertDescription>
      </Alert>

      <AuthField v-model="form.email" label="E-mail" type="email" autocomplete="email" :error="errors.email" />
      <Button type="submit" class="w-full" :disabled="submitting">
        <LoaderCircle v-if="submitting" class="animate-spin" />
        Enviar link
      </Button>
    </form>

    <template #footer>
      Lembrou?
      <RouterLink :to="{ name: 'login' }" class="text-foreground font-medium underline-offset-4 hover:underline">
        Entrar
      </RouterLink>
    </template>
  </AuthCard>
</template>
