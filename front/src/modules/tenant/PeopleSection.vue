<script setup lang="ts">
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuthStore } from '@/stores/auth'
import InvitationsCard from './components/InvitationsCard.vue'
import PeopleCard from './components/PeopleCard.vue'
import ReceivedInvitations from './components/ReceivedInvitations.vue'

/** Who works in the company, who was invited to it, and the invitations the user got from others. */
const auth = useAuthStore()
</script>

<template>
  <div class="space-y-6">
    <Card v-if="auth.invitations.length">
      <CardHeader>
        <CardTitle>Você foi convidado(a)</CardTitle>
        <CardDescription>Ao aceitar, você passa a ver esta outra empresa. A atual continua como está.</CardDescription>
      </CardHeader>
      <CardContent>
        <ReceivedInvitations />
      </CardContent>
    </Card>

    <PeopleCard />
    <InvitationsCard v-if="auth.managesTenant" />
  </div>
</template>
