<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import { reactive } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/stores/auth'
import AuthCard from '@/components/AuthCard.vue'
import AuthField from './components/AuthField.vue'
import { emailFrom, redirectTarget, useAuthForm } from './useAuthForm'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const form = reactive({ name: '', tenant_name: '', email: emailFrom(route), password: '', password_confirmation: '' })
const { errors, message, submitting, submit } = useAuthForm<keyof typeof form>()

async function register() {
  if (!await submit(() => auth.register({ ...form, tenant_name: form.tenant_name.trim() || undefined })))
    return

  toast.success(`Conta criada. Bem-vindo(a), ${auth.user?.name}!`)
  await router.replace(redirectTarget(route))
}
</script>

<template>
  <AuthCard title="Criar conta" description="Cadastre-se para montar seus móveis e plantas.">
    <form class="grid gap-4" novalidate @submit.prevent="register">
      <Alert v-if="message" variant="destructive">
        <AlertDescription>{{ message }}</AlertDescription>
      </Alert>

      <AuthField v-model="form.name" label="Nome" autocomplete="name" :error="errors.name" />
      <AuthField v-model="form.tenant_name" label="Empresa (opcional)" autocomplete="organization" :error="errors.tenant_name" />
      <AuthField v-model="form.email" label="E-mail" type="email" autocomplete="email" :error="errors.email" />
      <AuthField v-model="form.password" label="Senha" type="password" autocomplete="new-password" :error="errors.password" />
      <AuthField
        v-model="form.password_confirmation"
        label="Confirme a senha"
        type="password"
        autocomplete="new-password"
        :error="errors.password_confirmation"
      />

      <Button type="submit" class="w-full" :disabled="submitting">
        <LoaderCircle v-if="submitting" class="animate-spin" />
        Criar conta
      </Button>
    </form>

    <template #footer>
      Já tem conta?
      <RouterLink :to="{ name: 'login', query: route.query }" class="text-foreground font-medium underline-offset-4 hover:underline">
        Entrar
      </RouterLink>
    </template>
  </AuthCard>
</template>
