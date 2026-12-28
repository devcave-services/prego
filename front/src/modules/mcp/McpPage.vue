<script setup lang="ts">
import type { ApiToken } from '@/types'
import { KeyRound, Loader2, Plug, Trash2 } from '@lucide/vue'
import { ref } from 'vue'
import { toast } from 'vue-sonner'
import { api, ApiError } from '@/api'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import LoadGate from '@/components/LoadGate.vue'
import PageHeader from '@/components/PageHeader.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useLoader } from '@/composables/useLoader'
import { formatDate } from '@/lib/format'
import { useAuthStore } from '@/stores/auth'
import { MCP_CLIENTS, MCP_EXAMPLES } from './clients'
import CopyBlock from './components/CopyBlock.vue'

/** Walks the user through connecting an MCP client: a token, the client's setup and what to ask it. */
const auth = useAuthStore()
const url = api.http.url('/mcp')

const tokens = ref<ApiToken[]>([])
const loader = useLoader(load)
const name = ref('Claude Code')
const creating = ref(false)
/** Text of the token just created; the API never shows it again. */
const token = ref<string | null>(null)
const revoking = ref<ApiToken | null>(null)
const revokeOpen = ref(false)

async function load() {
  tokens.value = await api.tokens.list()
}

async function create() {
  creating.value = true
  try {
    token.value = (await api.tokens.create(name.value.trim())).token
    await load()
  }
  catch (error) {
    toast.error('Não foi possível gerar o token.', { description: ApiError.from(error).describe() })
  }
  finally {
    creating.value = false
  }
}

function askRevoke(target: ApiToken) {
  revoking.value = target
  revokeOpen.value = true
}

async function revoke() {
  const target = revoking.value
  if (!target)
    return
  try {
    await api.tokens.remove(target.id)
    tokens.value = tokens.value.filter(t => t.id !== target.id)
    toast.success(`"${target.name}" perdeu o acesso.`)
  }
  catch (error) {
    toast.error('Não foi possível revogar o token.', { description: ApiError.from(error).describe() })
  }
}
</script>

<template>
  <div class="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
    <PageHeader title="Conectar via MCP" :icon="Plug" tone="secondary" description="Deixe o Claude Code, o Cursor ou outro assistente criar móveis e plantas na sua empresa." />

    <Card>
      <CardHeader>
        <CardTitle>1. Gere um token</CardTitle>
        <CardDescription>É a chave que o assistente usa para entrar em {{ auth.tenant?.name }}. Use um para cada programa.</CardDescription>
      </CardHeader>
      <CardContent class="grid gap-3">
        <form class="flex flex-wrap items-end gap-2" @submit.prevent="create">
          <div class="grid min-w-48 flex-1 gap-1.5">
            <Label for="token-name" class="text-muted-foreground text-xs">Nome da conexão</Label>
            <Input id="token-name" v-model="name" required maxlength="100" />
          </div>
          <Button type="submit" :disabled="creating || !name.trim()" data-testid="mcp-create">
            <Loader2 v-if="creating" class="animate-spin" /><KeyRound v-else /> Gerar token
          </Button>
        </form>
        <p v-if="token" class="text-sm text-amber-700 dark:text-amber-400" role="status" data-testid="mcp-created">
          Token criado e já incluído no passo 2. Copie agora: ele não aparece de novo depois que você sair desta página.
        </p>
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>2. Configure o assistente</CardTitle>
        <CardDescription>
          {{ token ? 'Copie e cole como está.' : 'Gere o token no passo 1 e ele entra aqui no lugar de SEU_TOKEN.' }}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs :default-value="MCP_CLIENTS[0]!.value" class="gap-3">
          <TabsList class="w-full">
            <TabsTrigger v-for="client in MCP_CLIENTS" :key="client.value" :value="client.value" :data-testid="`mcp-${client.value}`">
              {{ client.label }}
            </TabsTrigger>
          </TabsList>
          <TabsContent v-for="client in MCP_CLIENTS" :key="client.value" :value="client.value" class="grid gap-3">
            <p class="text-sm">
              {{ client.where }}
            </p>
            <CopyBlock :text="client.snippet(url, token ?? 'SEU_TOKEN')" />
            <p class="text-muted-foreground text-sm">
              {{ client.then }}
            </p>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>3. Peça alguma coisa</CardTitle>
        <CardDescription>
          O assistente lista, cria e edita móveis e plantas, monta módulos do catálogo, e lista e cadastra materiais. Não há ferramenta para excluir.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul class="grid gap-2 text-sm">
          <li v-for="example in MCP_EXAMPLES" :key="example" class="bg-muted/50 rounded-lg px-3 py-2">
            “{{ example }}”
          </li>
        </ul>
        <p class="text-muted-foreground mt-3 text-sm">
          Recarregue a tela do Prego para ver o que ele criou. A API precisa estar rodando em <code class="text-xs">{{ url }}</code>.
        </p>
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>Conexões ativas</CardTitle>
        <CardDescription>Quem tem um destes tokens acessa tudo o que é de {{ auth.tenant?.name }}, sem prazo. Revogue os que não usa mais.</CardDescription>
      </CardHeader>
      <CardContent>
        <LoadGate :loader="loader">
          <ul v-if="tokens.length" class="divide-y" data-testid="mcp-tokens">
            <li v-for="item in tokens" :key="item.id" class="flex items-center gap-3 py-2">
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-medium">
                  {{ item.name }}
                </p>
                <p class="text-muted-foreground text-xs">
                  Criado em {{ formatDate(item.created_at) }}
                </p>
              </div>
              <Button variant="ghost" size="sm" class="text-destructive" data-testid="mcp-revoke" @click="askRevoke(item)">
                <Trash2 /> Revogar
              </Button>
            </li>
          </ul>
          <p v-else class="text-muted-foreground text-sm">
            Nenhuma conexão ainda.
          </p>
        </LoadGate>
      </CardContent>
    </Card>

    <ConfirmDialog
      v-model:open="revokeOpen"
      :title="`Revogar ${revoking?.name ?? 'token'}?`"
      description="O programa que usa este token perde o acesso na hora."
      confirm-label="Revogar"
      destructive
      @confirm="revoke"
    />
  </div>
</template>
