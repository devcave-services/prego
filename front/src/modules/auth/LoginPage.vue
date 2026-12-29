<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import { reactive } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/stores/auth'
import AuthCard from '@/components/AuthCard.vue'
import AuthField from './components/AuthField.vue'
import { emailFrom, redirectTarget, useAuthForm } from './useAuthForm'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const form = reactive({ email: emailFrom(route), password: '' })
const { errors, message, submitting, submit } = useAuthForm<'email' | 'password'>()
const demoAccount = import.meta.env.DEV ? { email: 'demo@martellus.test', password: 'password' } : null

async function login() {
  if (await submit(() => auth.login(form)))
    await router.replace(redirectTarget(route))
}

function useDemoAccount() {
  Object.assign(form, demoAccount)
}
</script>

<template>
  <AuthCard title="Entrar" description="Acesse seus materiais, móveis e plantas.">
    <form class="grid gap-4" novalidate @submit.prevent="login">
      <Alert v-if="message" variant="destructive">
        <AlertDescription>{{ message }}</AlertDescription>
      </Alert>

      <AuthField v-model="form.email" label="E-mail" type="email" autocomplete="email" :error="errors.email" />
      <AuthField v-model="form.password" label="Senha" type="password" autocomplete="current-password" :error="errors.password">
        <template #hint>
          <RouterLink :to="{ name: 'forgot-password', query: form.email ? { email: form.email } : {} }" class="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline" data-testid="forgot-password">
            Esqueci minha senha
          </RouterLink>
        </template>
      </AuthField>

      <Button type="submit" class="w-full" :disabled="submitting">
        <LoaderCircle v-if="submitting" class="animate-spin" />
        Entrar
      </Button>

      <button
        v-if="demoAccount"
        type="button"
        class="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline"
        @click="useDemoAccount"
      >
        Usar conta de demonstração ({{ demoAccount.email }})
      </button>
    </form>

    <template #footer>
      Ainda não tem conta?
      <RouterLink :to="{ name: 'register', query: route.query }" class="text-foreground font-medium underline-offset-4 hover:underline">
        Criar conta
      </RouterLink>
    </template>
  </AuthCard>
</template>
