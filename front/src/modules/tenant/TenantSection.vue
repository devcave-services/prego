<script setup lang="ts">
import { Building2, DoorClosed } from '@lucide/vue'
import { ref } from 'vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuthStore } from '@/stores/auth'
import SampleDataCard from './components/SampleDataCard.vue'
import TenantForm from './components/TenantForm.vue'
import { useTenantActions } from './useTenantActions'

/** The company the user is working for, and opening another one. */
const auth = useAuthStore()
const { busy, open, rename, close } = useTenantActions()
const closeOpen = ref(false)
</script>

<template>
  <div class="space-y-6">
    <Card v-if="auth.managesTenant">
      <CardHeader>
        <CardTitle>Nome</CardTitle>
        <CardDescription>Como ela aparece para todos.</CardDescription>
      </CardHeader>
      <CardContent>
        <TenantForm :initial="auth.tenant?.name" submit-label="Salvar" :busy="busy" @submit="rename" />
      </CardContent>
    </Card>

    <SampleDataCard />

    <Card>
      <CardHeader>
        <CardTitle class="flex items-center gap-2">
          <Building2 class="size-4" /> Outra empresa
        </CardTitle>
        <CardDescription>Começa vazia, com os módulos e as peças que vêm prontos. Você troca de uma para outra no alto do menu.</CardDescription>
      </CardHeader>
      <CardContent>
        <TenantForm submit-label="Criar" :busy="busy" @submit="open" />
      </CardContent>
    </Card>

    <Card v-if="auth.managesTenant">
      <CardHeader>
        <CardTitle>Fechar a empresa</CardTitle>
        <CardDescription>Só é possível quando ela não tem mais móveis, plantas nem materiais, para ninguém perder trabalho sem querer.</CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="outline" class="text-destructive" :disabled="busy" @click="closeOpen = true">
          <DoorClosed /> Fechar empresa…
        </Button>
      </CardContent>
    </Card>

    <ConfirmDialog
      v-model:open="closeOpen"
      :title="`Fechar ${auth.tenant?.name}?`"
      description="Os módulos, peças e configurações dela são apagados, e todos perdem o acesso. Não dá para desfazer."
      confirm-label="Fechar"
      destructive
      @confirm="close"
    />
  </div>
</template>
