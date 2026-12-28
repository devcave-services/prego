<script setup lang="ts">
import { Button } from '@/components/ui/button'
import AuthCard from '@/components/AuthCard.vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import ReceivedInvitations from './components/ReceivedInvitations.vue'
import TenantForm from './components/TenantForm.vue'
import { useTenantActions } from './useTenantActions'

/** For someone who left, or was taken out of, every company: they join one or open their own. */
const auth = useAuthStore()
const router = useRouter()
const { busy, open } = useTenantActions()

async function logout() {
  await auth.logout()
  await router.replace({ name: 'login' })
}
</script>

<template>
  <AuthCard title="Você não está em nenhuma empresa" description="Crie uma ou aceite um convite. Materiais, móveis e plantas ficam dentro dela.">
    <div class="grid gap-6" data-testid="no-tenant">
      <TenantForm submit-label="Criar" :busy="busy" @submit="open" />
      <section v-if="auth.invitations.length" class="grid gap-1">
        <h2 class="text-sm font-medium">
          Convites
        </h2>
        <ReceivedInvitations />
      </section>
    </div>
    <template #footer>
      {{ auth.user?.email }}
      <Button variant="link" class="h-auto p-0" @click="logout">
        Sair
      </Button>
    </template>
  </AuthCard>
</template>
