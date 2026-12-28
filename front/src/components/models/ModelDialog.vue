<script setup lang="ts">
import type { SceneModel } from '@/types'
import { Box, ExternalLink, FileUp, Globe, Library } from '@lucide/vue'
import { ref, watch } from 'vue'
import ModelLibraryBrowser from '@/components/models/ModelLibraryBrowser.vue'
import ModelUpload from '@/components/models/ModelUpload.vue'
import MyModels from '@/components/models/MyModels.vue'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useSceneModelsStore } from '@/stores'

/** Picks a 3D model to put in the scene: one already imported, one from Poly Haven, or a file. */
defineProps<{
  /** What happens to the model, e.g. "Entra na Sala." */
  hint: string
}>()
const emit = defineEmits<{ insert: [model: SceneModel] }>()
const open = defineModel<boolean>('open', { required: true })

type Tab = 'mine' | 'library' | 'file' | 'sites'
const store = useSceneModelsStore()
const tab = ref<Tab>('mine')

watch(open, (isOpen) => {
  if (isOpen)
    tab.value = store.items.length ? 'mine' : 'library'
}, { immediate: true })

const tabs: Array<{ value: Tab, label: string, icon: typeof Box }> = [
  { value: 'mine', label: 'Meus modelos', icon: Box },
  { value: 'library', label: 'Poly Haven', icon: Library },
  { value: 'file', label: 'Enviar arquivo', icon: FileUp },
  { value: 'sites', label: 'Onde baixar', icon: Globe },
]

const SITES = [
  { name: 'Kenney · Furniture Kit', url: 'https://kenney.nl/assets/furniture-kit', license: 'CC0, uso livre', text: 'Cerca de 140 móveis e objetos de traço simples, num ZIP só. Bom para plantas leves.' },
  { name: 'KayKit · Furniture Bits', url: 'https://kaylousberg.itch.io/furniture-bits', license: 'CC0, uso livre', text: 'Móveis estilizados em glTF, FBX e OBJ.' },
  { name: 'Poly Haven', url: 'https://polyhaven.com/models/furniture', license: 'CC0, uso livre', text: 'Modelos realistas. Já está integrada: use a aba ao lado em vez de baixar.' },
  { name: 'Sketchfab', url: 'https://sketchfab.com/search?features=downloadable&type=models&q=furniture', license: 'Varia por modelo', text: 'O maior acervo. Pede uma conta para baixar; escolha glTF ou GLB e confira a licença: algumas exigem crédito ou proíbem uso comercial.' },
]

function insert(model: SceneModel) {
  emit('insert', model)
  open.value = false
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="flex h-[85vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl" data-testid="model-dialog">
      <DialogHeader class="px-5 pt-5 pb-3">
        <DialogTitle>Adicionar modelo 3D</DialogTitle>
        <DialogDescription>{{ hint }}</DialogDescription>
      </DialogHeader>
      <Tabs v-model="tab" class="flex min-h-0 flex-1 flex-col gap-0">
        <div class="border-b px-5 pb-3">
          <TabsList class="grid w-full grid-cols-4">
            <TabsTrigger v-for="t in tabs" :key="t.value" :value="t.value" :data-testid="`models-${t.value}`">
              <component :is="t.icon" /> <span class="truncate">{{ t.label }}</span>
            </TabsTrigger>
          </TabsList>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto p-5">
          <TabsContent value="mine" class="mt-0">
            <MyModels @insert="insert" @browse="tab = 'library'" />
          </TabsContent>
          <TabsContent value="library" class="mt-0">
            <ModelLibraryBrowser @insert="insert" />
          </TabsContent>
          <TabsContent value="file" class="mt-0">
            <ModelUpload @insert="insert" />
          </TabsContent>
          <TabsContent value="sites" class="mt-0 grid gap-3">
            <p class="text-muted-foreground text-sm">
              Baixe o arquivo no site e volte em <button type="button" class="text-foreground underline" @click="tab = 'file'">
                Enviar arquivo
              </button>. O ZIP pode ser enviado inteiro.
            </p>
            <a v-for="site in SITES" :key="site.url" :href="site.url" target="_blank" rel="noopener noreferrer" class="hover:bg-muted flex items-start gap-3 rounded-lg border p-3">
              <span class="min-w-0 flex-1">
                <span class="flex flex-wrap items-center gap-2 text-sm font-medium">{{ site.name }} <span class="text-muted-foreground rounded-md border px-2 py-0.5 text-[11px] font-normal">{{ site.license }}</span></span>
                <span class="text-muted-foreground block text-sm">{{ site.text }}</span>
              </span>
              <ExternalLink class="text-muted-foreground mt-0.5 size-4 shrink-0" />
            </a>
          </TabsContent>
        </div>
      </Tabs>
    </DialogContent>
  </Dialog>
</template>
