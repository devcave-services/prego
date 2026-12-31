<script setup lang="ts">
import type { FurnitureImport } from '@/modules/furniture/FurnitureImport'
import { FileUp, Loader2 } from '@lucide/vue'
import { computed } from 'vue'
import ColorSwatch from '@/components/ColorSwatch.vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useAttempt } from '@/composables/useAttempt'
import { formatDims } from '@/lib/format'

/** What a furniture file brings, before any of it is created. */
const props = defineProps<{ incoming: FurnitureImport }>()
const open = defineModel<boolean>('open', { required: true })

const { busy, attempt } = useAttempt()

const total = computed(() => props.incoming.furniture.length)
const createsNothingElse = computed(() => !props.incoming.newMaterials.length && !props.incoming.newModels.length)

/** Closing halfway would lose where it stopped. */
function close(value: boolean) {
  if (!busy.value)
    open.value = value
}

async function save() {
  const done = await attempt('A importação parou. Tente de novo para continuar.', async () => {
    const { length, 0: first } = await props.incoming.save()

    return length === 1 ? `${first!.name} importado.` : `${length} móveis importados.`
  })
  if (done)
    open.value = false
}
</script>

<template>
  <Dialog :open="open" @update:open="close">
    <DialogContent class="flex max-h-[88svh] flex-col sm:max-w-lg" data-testid="import-dialog">
      <DialogHeader>
        <DialogTitle>{{ total === 1 ? 'Importar móvel' : `Importar ${total} móveis` }}</DialogTitle>
        <DialogDescription>
          Entram como móveis novos. Nada do que a empresa já tem muda.
        </DialogDescription>
      </DialogHeader>

      <div class="grid min-h-0 flex-1 gap-4 overflow-y-auto text-sm">
        <ul class="divide-y rounded-lg border" data-testid="import-furniture">
          <li v-for="(item, i) in incoming.furniture" :key="i" class="px-3 py-2">
            <p class="font-medium">
              {{ item.name }}
            </p>
            <p class="text-muted-foreground text-xs tabular-nums">
              {{ formatDims(item.width_mm, item.height_mm, item.depth_mm) }} · {{ item.parts.length }} {{ item.parts.length === 1 ? 'peça' : 'peças' }}
            </p>
          </li>
        </ul>

        <p v-if="createsNothingElse" class="text-muted-foreground">
          A empresa já tem todos os materiais: valem os preços dela.
        </p>
        <section v-if="incoming.newMaterials.length" data-testid="import-materials">
          <h3 class="font-medium">
            Materiais que serão criados
          </h3>
          <p class="text-muted-foreground mb-2 text-xs">
            A empresa ainda não os tem. Vêm com o preço do arquivo e sem estoque: confira depois em Materiais.
          </p>
          <ul class="grid gap-1">
            <li v-for="material in incoming.newMaterials" :key="material.id" class="flex items-center gap-2">
              <ColorSwatch :color="material.color" /> {{ material.name }}
            </li>
          </ul>
        </section>
        <section v-if="incoming.newModels.length">
          <h3 class="font-medium">
            Modelos 3D que serão criados
          </h3>
          <p class="text-muted-foreground">
            {{ incoming.newModels.map(model => model.name).join(', ') }}
          </p>
        </section>
      </div>

      <DialogFooter>
        <Button variant="outline" :disabled="busy" @click="open = false">
          Cancelar
        </Button>
        <Button :disabled="busy || !total" data-testid="import-submit" @click="save">
          <Loader2 v-if="busy" class="animate-spin" />
          <FileUp v-else />
          {{ busy ? 'Importando…' : 'Importar' }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
