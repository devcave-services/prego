<script setup lang="ts">
import type { Invitation, MemberRole } from '@/types'
import { Send, X } from '@lucide/vue'
import { ref } from 'vue'
import { api } from '@/api'
import LoadGate from '@/components/LoadGate.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useLoader } from '@/composables/useLoader'
import { memberRoleLabels } from '@/lib/format'
import { useTenantActions } from '@/modules/tenant/useTenantActions'

/** Who was asked to join and hasn't answered yet. */
const { busy, attempt } = useTenantActions()

const invitations = ref<Invitation[]>([])
/** Without it, whoever invites has to pass the word on. */
const sendsMail = ref(true)
const loader = useLoader(async () => {
  const [waiting, mail] = await Promise.all([api.tenant.invitations(), api.mail.status()])
  invitations.value = waiting
  sendsMail.value = mail.configured
})

const email = ref('')
const role = ref<MemberRole>('member')

function invite() {
  return attempt('Não foi possível convidar.', async () => {
    const sent = await api.tenant.invite({ email: email.value.trim(), role: role.value })
    invitations.value.push(sent)
    email.value = ''

    return sendsMail.value ? `Convite enviado para ${sent.email}.` : `Convite para ${sent.email} criado. Avise a pessoa.`
  })
}

function cancel(invitation: Invitation) {
  return attempt('Não foi possível cancelar o convite.', async () => {
    await api.tenant.cancelInvitation(invitation.id)
    invitations.value = invitations.value.filter(i => i.id !== invitation.id)

    return `Convite para ${invitation.email} cancelado.`
  })
}
</script>

<template>
  <Card data-testid="invitations">
    <CardHeader>
      <CardTitle>Convites</CardTitle>
      <CardDescription>
        <template v-if="sendsMail">
          A pessoa recebe um e-mail com o link, e o convite aparece quando ela entra no Martellus com este endereço.
        </template>
        <template v-else>
          O convite aparece para a pessoa quando ela entra no Martellus com este e-mail. O envio de mensagens está desligado, então avise-a.
        </template>
      </CardDescription>
    </CardHeader>
    <CardContent class="grid gap-4">
      <form class="flex flex-wrap items-end gap-2" @submit.prevent="invite">
        <div class="grid min-w-52 flex-1 gap-1.5">
          <Label for="invite-email" class="text-muted-foreground text-xs">E-mail</Label>
          <Input id="invite-email" v-model="email" type="email" required maxlength="255" placeholder="pessoa@exemplo.com" data-testid="invite-email" />
        </div>
        <div class="grid w-36 gap-1.5">
          <Label class="text-muted-foreground text-xs">Papel</Label>
          <Select v-model="role">
            <SelectTrigger class="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="(label, value) in memberRoleLabels" :key="value" :value="value">
                {{ label }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button type="submit" :disabled="busy || !email.trim()" data-testid="invite">
          <Send /> Convidar
        </Button>
      </form>

      <LoadGate :loader="loader">
        <ul v-if="invitations.length" class="divide-y">
          <li v-for="invitation in invitations" :key="invitation.id" class="flex items-center gap-2 py-2" data-testid="invitation">
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium">
                {{ invitation.email }}
              </p>
              <p class="text-muted-foreground text-xs">
                Como {{ memberRoleLabels[invitation.role].toLowerCase() }}, ainda sem resposta
              </p>
            </div>
            <Button variant="ghost" size="sm" :disabled="busy" @click="cancel(invitation)">
              <X /> Cancelar
            </Button>
          </li>
        </ul>
      </LoadGate>
    </CardContent>
  </Card>
</template>
