<script setup lang="ts">
import { Check, ChevronsUpDown, Search } from '@lucide/vue'
import { computed, ref } from 'vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { COMMON_CURRENCIES, currencyOption, currencyOptions } from '@/lib/currency'
import { formatCurrency } from '@/lib/format'
import { matches } from '@/lib/text'

/** The workshop's currency: any ISO 4217 code, searchable by name, code or symbol. */
const model = defineModel<string>({ required: true })

const open = ref(false)
const query = ref('')
const options = currencyOptions()
const current = computed(() => currencyOption(model.value))

const visible = computed(() => options.filter(o => matches(`${o.code} ${o.name} ${o.symbol}`, query.value)))
const groups = computed(() => query.value.trim()
  ? [{ title: 'Resultados', items: visible.value }]
  : [
      { title: 'Mais usadas', items: visible.value.filter(o => COMMON_CURRENCIES.includes(o.code)) },
      { title: 'Todas', items: visible.value.filter(o => !COMMON_CURRENCIES.includes(o.code)) },
    ])

function pick(code: string) {
  model.value = code
  open.value = false
  query.value = ''
}
</script>

<template>
  <Button variant="outline" class="w-full justify-between font-normal" data-testid="currency-picker" @click="open = true">
    <span class="flex min-w-0 items-center gap-2">
      <span class="bg-muted min-w-8 rounded-md px-2 text-center text-xs font-semibold">{{ current.symbol }}</span>
      <span class="truncate">{{ current.name }}</span>
      <span class="text-muted-foreground font-mono text-xs">{{ current.code }}</span>
    </span>
    <ChevronsUpDown class="text-muted-foreground size-3.5 shrink-0" />
  </Button>

  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Moeda</DialogTitle>
        <DialogDescription>
          Usada nos preços, orçamentos, BOM e exportações. Trocar a moeda não converte os preços já cadastrados.
        </DialogDescription>
      </DialogHeader>

      <div class="relative">
        <Search class="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input v-model="query" placeholder="Buscar por nome, código ou símbolo…" class="pl-8" autofocus data-testid="currency-search" />
      </div>

      <div class="-mx-1 grid max-h-[55vh] gap-4 overflow-y-auto px-1 pb-1">
        <template v-for="group in groups" :key="group.title">
          <section v-if="group.items.length" class="grid gap-1">
            <h3 class="text-muted-foreground px-1 text-xs font-medium">
              {{ group.title }}
            </h3>
            <button
              v-for="option in group.items"
              :key="option.code"
              type="button"
              class="hover:bg-muted/70 focus-visible:ring-ring/50 flex items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm outline-none focus-visible:ring-2"
              :class="option.code === model ? 'bg-selected text-primary' : ''"
              :data-testid="`currency-${option.code}`"
              @click="pick(option.code)"
            >
              <span class="bg-muted text-foreground min-w-10 rounded-md px-2 text-center text-xs font-semibold">{{ option.symbol }}</span>
              <span class="min-w-0 flex-1 truncate">{{ option.name }}</span>
              <span class="text-muted-foreground text-xs tabular-nums">{{ formatCurrency(1234.5, option.code) }}</span>
              <span class="text-muted-foreground w-9 font-mono text-xs">{{ option.code }}</span>
              <Check v-if="option.code === model" class="size-4 shrink-0" />
            </button>
          </section>
        </template>
        <p v-if="!visible.length" class="text-muted-foreground py-6 text-center text-sm">
          Nenhuma moeda encontrada.
        </p>
      </div>
    </DialogContent>
  </Dialog>
</template>
