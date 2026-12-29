<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import { reactive } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { api } from '@/api'
import AuthCard from '@/components/AuthCard.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/stores/auth'
import AuthField from './components/AuthField.vue'
import { emailFrom, useAuthForm } from './useAuthForm'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const form = reactive({
  token: typeof route.query.token === 'string' ? route.query.token : '',
  email: emailFrom(route),
  password: '',
  password_confirmation: '',
})
const { errors, message, submitting, submit } = useAuthForm<keyof typeof form>()

async function change() {
  if (!await submit(() => api.auth.resetPassword(form)))
    return

  // The API ended every login, this one included...
  auth.forget()
  toast.success('Senha trocada. Entre com a nova.')
  await router.replace({ name: 'login', query: { email: form.email } })
}
</script>

<template>
  <AuthCard title="Nova senha" description="Ao trocar, você sai de todos os aparelhos em que entrou.">
    <form class="grid gap-4" novalidate @submit.prevent="change">
      <Alert v-if="message || errors.token" variant="destructive">
        <AlertDescription>{{ message ?? errors.token }}</AlertDescription>
      </Alert>

      <!-- Read-only, for password managers to keep the new password with the right account... -->
      <AuthField v-model="form.email" label="E-mail" type="email" autocomplete="username" readonly :error="errors.email" />
      <AuthField v-model="form.password" label="Nova senha" type="password" autocomplete="new-password" :error="errors.password" />
      <AuthField
        v-model="form.password_confirmation"
        label="Confirme a senha"
        type="password"
        autocomplete="new-password"
        :error="errors.password_confirmation"
      />

      <Button type="submit" class="w-full" :disabled="submitting">
        <LoaderCircle v-if="submitting" class="animate-spin" />
        Trocar a senha
      </Button>
    </form>

    <template #footer>
      O link expirou?
      <RouterLink :to="{ name: 'forgot-password', query: form.email ? { email: form.email } : {} }" class="text-foreground font-medium underline-offset-4 hover:underline">
        Pedir outro
      </RouterLink>
    </template>
  </AuthCard>
</template>
