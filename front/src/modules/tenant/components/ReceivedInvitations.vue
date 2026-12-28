<script setup lang="ts">
import { Check, X } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { memberRoleLabels } from '@/lib/format'
import { useTenantActions } from '@/modules/tenant/useTenantActions'
import { useAuthStore } from '@/stores/auth'

/** Companies that asked the user to join. */
const auth = useAuthStore()
const { busy, accept, decline } = useTenantActions()
</script>

<template>
  <ul class="divide-y" data-testid="received-invitations">
    <li v-for="invitation in auth.invitations" :key="invitation.id" class="flex flex-wrap items-center gap-2 py-2">
      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-medium">
          {{ invitation.tenant }}
        </p>
        <p class="text-muted-foreground text-xs">
          Como {{ memberRoleLabels[invitation.role].toLowerCase() }}
        </p>
      </div>
      <Button variant="ghost" size="sm" :disabled="busy" @click="decline(invitation)">
        <X /> Recusar
      </Button>
      <Button size="sm" :disabled="busy" data-testid="accept-invitation" @click="accept(invitation)">
        <Check /> Aceitar
      </Button>
    </li>
  </ul>
</template>
