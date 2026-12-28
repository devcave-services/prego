<script setup lang="ts">
import type { MemberRole, Person } from '@/types'
import { LogOut, UserMinus } from '@lucide/vue'
import { ref, shallowRef } from 'vue'
import { api } from '@/api'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import LoadGate from '@/components/LoadGate.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useLoader } from '@/composables/useLoader'
import { memberRoleLabels } from '@/lib/format'
import { useTenantActions } from '@/modules/tenant/useTenantActions'
import { useAuthStore } from '@/stores/auth'

/** Everyone in the company. Whoever manages it changes roles and takes people out; anyone can leave. */
const auth = useAuthStore()
const { busy, attempt } = useTenantActions()

const people = ref<Person[]>([])
const loader = useLoader(async () => {
  people.value = await api.tenant.people()
})

const isMe = (person: Person) => person.user_id === auth.user?.id

function changeRole(person: Person, role: MemberRole) {
  return attempt('Não foi possível mudar o papel.', async () => {
    const changed = await api.tenant.changeRole(person.id, role)
    people.value = people.value.map(p => (p.id === changed.id ? changed : p))
    if (isMe(changed))
      await auth.refresh()

    return `${changed.name} agora é ${memberRoleLabels[changed.role].toLowerCase()}.`
  })
}

// --- Leaving, or taking someone out ---

const removeOpen = ref(false)
const leaving = shallowRef<Person | null>(null)

function askRemoval(person: Person) {
  leaving.value = person
  removeOpen.value = true
}

function remove() {
  const person = leaving.value
  if (!person)
    return

  const company = auth.tenant?.name
  void attempt(isMe(person) ? 'Não foi possível sair da empresa.' : 'Não foi possível remover.', async () => {
    await api.tenant.removePerson(person.id)
    if (isMe(person)) {
      await auth.refresh()
      return `Você saiu de ${company}.`
    }
    people.value = people.value.filter(p => p.id !== person.id)

    return `${person.name} saiu da empresa.`
  })
}
</script>

<template>
  <Card data-testid="people">
    <CardHeader>
      <CardTitle>Pessoas</CardTitle>
      <CardDescription>
        Todas veem e mudam os mesmos materiais, móveis, módulos e plantas. Só os responsáveis cuidam da empresa e dos convites.
      </CardDescription>
    </CardHeader>
    <CardContent>
      <LoadGate :loader="loader">
        <ul class="divide-y">
          <li v-for="person in people" :key="person.id" class="flex flex-wrap items-center gap-2 py-2" data-testid="person">
            <div class="min-w-0 flex-1">
              <p class="flex items-center gap-1.5 text-sm font-medium">
                <span class="truncate">{{ person.name }}</span>
                <Badge v-if="isMe(person)" variant="secondary">
                  Você
                </Badge>
              </p>
              <p class="text-muted-foreground truncate text-xs">
                {{ person.email }}
              </p>
            </div>
            <Select v-if="auth.managesTenant" :model-value="person.role" :disabled="busy" @update:model-value="role => changeRole(person, role as MemberRole)">
              <SelectTrigger size="sm" class="w-36" :aria-label="`Papel de ${person.name}`">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="(label, role) in memberRoleLabels" :key="role" :value="role">
                  {{ label }}
                </SelectItem>
              </SelectContent>
            </Select>
            <Badge v-else variant="outline">
              {{ memberRoleLabels[person.role] }}
            </Badge>
            <Button v-if="isMe(person)" variant="ghost" size="sm" :disabled="busy" data-testid="leave-tenant" @click="askRemoval(person)">
              <LogOut /> Sair
            </Button>
            <Button v-else-if="auth.managesTenant" variant="ghost" size="sm" class="text-destructive" :disabled="busy" @click="askRemoval(person)">
              <UserMinus /> Remover
            </Button>
          </li>
        </ul>
      </LoadGate>
    </CardContent>
    <ConfirmDialog
      v-if="leaving"
      v-model:open="removeOpen"
      :title="isMe(leaving) ? `Sair de ${auth.tenant?.name}?` : `Remover ${leaving.name}?`"
      :description="isMe(leaving) ? 'Você deixa de ver tudo o que é da empresa. Para voltar, alguém precisa convidar você.' : 'A pessoa e os programas que ela conectou perdem o acesso na hora. O que ela criou continua na empresa.'"
      :confirm-label="isMe(leaving) ? 'Sair' : 'Remover'"
      destructive
      @confirm="remove"
    />
  </Card>
</template>
