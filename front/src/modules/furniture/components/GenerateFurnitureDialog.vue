<script setup lang="ts">
import type { RoomFilter as Room } from '@/domain/modules'
import type { BuiltModule, FurnitureInput, ModuleSection } from '@/types'
import { Search, Sparkles } from '@lucide/vue'
import { computed, ref, shallowRef, watch } from 'vue'
import ModuleConfigurator from '@/components/catalog/ModuleConfigurator.vue'
import RoomFilter from '@/components/catalog/RoomFilter.vue'
import ShapeIcon from '@/components/ShapeIcon.vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useModuleBuild } from '@/composables/useModuleBuild'
import { useModuleShape } from '@/composables/useModuleShape'
import { furnitureFromModule, suitsRoom } from '@/domain/modules'
import { moduleSectionLabels } from '@/lib/format'
import { matches } from '@/lib/text'
import { useFurnitureModulesStore } from '@/stores'

/** Starts a furniture from any module of the catalog that can be made to size. */
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ generate: [furniture: FurnitureInput] }>()

/** Whole furniture first: it's what one most often wants to generate. */
const SECTIONS: ModuleSection[] = ['standalone', 'base', 'wall', 'tall']

const modules = useFurnitureModulesStore()
const shapeOf = useModuleShape()

const room = ref<Room>('all')
const query = ref('')
const name = ref('')
const chosen = shallowRef<BuiltModule | null>(null)
const build = useModuleBuild(chosen, open)
const { result } = build

const adjustable = computed(() => modules.items.filter(m => m.recipe))
const sections = computed(() => SECTIONS
  .map(section => ({
    section,
    modules: adjustable.value.filter(m => m.section === section && suitsRoom(m.rooms, room.value) && matches(`${m.name} ${m.description ?? ''}`, query.value)),
  }))
  .filter(group => group.modules.length))

watch(open, (isOpen) => {
  if (!isOpen)
    return
  name.value = ''
  chosen.value = adjustable.value.find(m => m.key === chosen.value?.key) ?? sections.value[0]?.modules[0] ?? null
})

function submit() {
  if (!result.value)
    return

  emit('generate', furnitureFromModule({ ...result.value, name: name.value.trim() || result.value.name }))
  open.value = false
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[92svh] overflow-y-auto sm:max-w-4xl" data-testid="generate-dialog">
      <DialogHeader>
        <DialogTitle>Gerar móvel automaticamente</DialogTitle>
        <DialogDescription>
          Escolha por onde começar e as medidas; as peças são calculadas com os seus materiais.
        </DialogDescription>
      </DialogHeader>

      <form id="generate-form" class="grid gap-6 md:grid-cols-2" @submit.prevent="submit">
        <div class="flex min-w-0 flex-col gap-2 md:h-[60svh]">
          <RoomFilter v-model="room" compact />
          <div class="relative">
            <Search class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
            <Input v-model="query" placeholder="Buscar…" aria-label="Buscar módulo" class="pl-8" data-testid="generate-search" @keydown.enter.prevent />
          </div>
          <div class="max-h-72 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1 md:max-h-none">
            <section v-for="group in sections" :key="group.section" class="space-y-1.5">
              <h3 class="text-muted-foreground text-xs font-medium">
                {{ moduleSectionLabels[group.section] }}
              </h3>
              <div class="grid grid-cols-3 gap-1.5 lg:grid-cols-4">
                <button
                  v-for="module in group.modules"
                  :key="module.key"
                  type="button"
                  :aria-pressed="module.key === chosen?.key"
                  :title="module.description ?? undefined"
                  class="hover:border-primary/60 focus-visible:ring-ring/50 aria-pressed:border-primary aria-pressed:bg-selected flex min-w-0 flex-col items-center gap-1 rounded-lg border px-1 pt-1.5 pb-1 outline-none transition-colors focus-visible:ring-2"
                  :data-testid="`generate-${module.key}`"
                  @click="chosen = module"
                >
                  <ShapeIcon v-if="shapeOf(module)" :shape="shapeOf(module)!" class="h-12 w-full" />
                  <span class="line-clamp-2 flex min-h-[2.3em] items-center text-center text-[11px] leading-[1.15]">{{ module.name }}</span>
                </button>
              </div>
            </section>
            <p v-if="!sections.length" class="text-muted-foreground p-6 text-center text-sm">
              Nada encontrado.
            </p>
          </div>
        </div>

        <div class="grid content-start gap-4">
          <ModuleConfigurator v-if="chosen" :build="build" />
          <div class="grid gap-1.5">
            <Label for="generate-name">Nome <span class="text-muted-foreground font-normal">(opcional)</span></Label>
            <Input id="generate-name" v-model="name" maxlength="120" :placeholder="chosen?.name" />
          </div>
        </div>
      </form>

      <DialogFooter>
        <Button variant="outline" @click="open = false">
          Cancelar
        </Button>
        <Button type="submit" form="generate-form" :disabled="!result" data-testid="generate-submit">
          <Sparkles /> Gerar e abrir no designer
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
