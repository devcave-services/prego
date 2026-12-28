<script setup lang="ts">
import type { Material, MaterialCandidate, MaterialKind } from '@/types'
import { Check, ClipboardPaste, FileUp, Link2, Loader2, OctagonAlert, Sparkles, TriangleAlert, X } from '@lucide/vue'
import { useEventListener } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import { api } from '@/api'
import ColorSwatch from '@/components/ColorSwatch.vue'
import OptionPicker from '@/components/editor/OptionPicker.vue'
import NumberField from '@/components/NumberField.vue'
import TexturePicker from '@/components/TexturePicker.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { presetOf } from '@/domain/material'
import { currencySymbol } from '@/lib/currency'
import { formatCurrency, hardwareKindLabels, materialKindLabels, materialUnitLabels } from '@/lib/format'
import { shrinkImage } from '@/lib/images'
import { HARDWARE_KIND_OPTIONS, materialFamilyOptions } from '@/lib/options'
import { MaterialImport, missing, NO_COLOR } from '@/modules/materials/MaterialImport'
import { useMaterialsStore } from '@/stores'

const props = defineProps<{ currency: string }>()
const open = defineModel<boolean>('open', { required: true })

const materials = useMaterialsStore()
const run = new MaterialImport(api.materialImports, {
  materials: () => materials.items as Material[],
  create: input => materials.create(input),
  update: (id, input) => materials.update(id, input),
})
const { steps, rows, warnings, blocked, error, reading, saving, finished, chosen, savable } = run

const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,.pdf,.docx,.xlsx,.xlsm,.xls,.ods,.csv,.tsv,.txt,.html,.htm'
const CUT: MaterialKind[] = ['sheet', 'lumber', 'tube', 'profile']
const MAX_FILES = 10
const MAX_FILE_MB = 15
/** Enough for small print in a screenshot, and quick to send. */
const MAX_IMAGE_PX = 2400

const source = ref<'link' | 'files' | 'text'>('link')
const url = ref('')
const text = ref('')
const files = ref<File[]>([])
const dragging = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const expanded = ref<number | null>(null)

const ready = computed(() => (source.value === 'link' ? url.value : source.value === 'text' ? text.value : files.value.length ? 'x' : '').trim() !== '')
const incomplete = computed(() => chosen.value.length - savable.value.length)
const symbol = computed(() => currencySymbol(props.currency))

watch(open, (isOpen) => {
  if (isOpen)
    return
  run.reset()
  url.value = ''
  text.value = ''
  files.value = []
  expanded.value = null
  source.value = 'link'
})

async function read() {
  if (!ready.value)
    return

  const picked = source.value
  await run.read({
    url: picked === 'link' ? url.value : '',
    text: picked === 'text' ? text.value : '',
    files: picked === 'files' ? await Promise.all(files.value.map(prepare)) : [],
  })
}

/** Photos from a phone are far bigger than the model reads. */
async function prepare(file: File): Promise<File> {
  if (!file.type.startsWith('image/'))
    return file
  const image = await shrinkImage(file, MAX_IMAGE_PX, 'image/jpeg')

  return new File([image], file.name || 'imagem.jpg', { type: image.type })
}

function addFiles(list: Iterable<File>) {
  for (const file of list) {
    if (files.value.length >= MAX_FILES) {
      toast.warning(`São no máximo ${MAX_FILES} arquivos por vez.`)
      break
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024 && !file.type.startsWith('image/')) {
      toast.warning(`${file.name} passa de ${MAX_FILE_MB} MB.`)
      continue
    }
    files.value.push(file)
  }
}

function onDrop(event: DragEvent) {
  dragging.value = false
  if (reading.value)
    return
  source.value = 'files'
  addFiles(event.dataTransfer?.files ?? [])
}

// A screenshot can be pasted anywhere in the dialog...
useEventListener(window, 'paste', (event: ClipboardEvent) => {
  const pasted = [...event.clipboardData?.files ?? []]
  if (!open.value || reading.value || !pasted.length)
    return
  event.preventDefault()
  source.value = 'files'
  addFiles(pasted)
})

async function save() {
  const count = await run.save()
  if (count)
    toast.success(count === 1 ? '1 material salvo.' : `${count} materiais salvos.`)
  if (rows.value.every(row => row.state === 'saved' || !row.selected) && count)
    open.value = false
}

function sizeOf(candidate: MaterialCandidate): string {
  const values = [candidate.length_mm, candidate.width_mm, candidate.section_height_mm, candidate.thickness_mm].filter((v): v is number => v != null)

  return values.length ? `${values.map(v => v.toLocaleString('pt-BR')).join(' × ')} mm` : 'sem medidas'
}

function setKind(candidate: MaterialCandidate, kind: MaterialKind) {
  candidate.kind = kind
  candidate.section = kind === 'tube' ? 'square' : kind === 'profile' ? 'angle' : null
  if (!candidate.section)
    candidate.section_height_mm = null
  if (!CUT.includes(kind))
    candidate.family = null
  if (kind !== 'hardware')
    Object.assign(candidate, { hardware_kind: null, diameter_mm: null, pack_quantity: null })
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="flex max-h-[92vh] flex-col sm:max-w-3xl" data-testid="import-dialog" @dragover.prevent="dragging = true" @dragleave.self="dragging = false" @drop.prevent="onDrop">
      <DialogHeader>
        <DialogTitle>Importar materiais</DialogTitle>
        <DialogDescription>De um site, de fotos e prints, de uma planilha ou de um documento. Você confere tudo antes de salvar.</DialogDescription>
      </DialogHeader>

      <div class="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto px-0.5">
        <Tabs v-model="source">
          <TabsList class="grid w-full grid-cols-3">
            <TabsTrigger value="link" data-testid="import-link">
              <Link2 /> Link
            </TabsTrigger>
            <TabsTrigger value="files" data-testid="import-files">
              <FileUp /> Arquivos e fotos
            </TabsTrigger>
            <TabsTrigger value="text" data-testid="import-text">
              <ClipboardPaste /> Colar conteúdo
            </TabsTrigger>
          </TabsList>

          <TabsContent value="link" class="grid gap-1.5 pt-2">
            <Label for="import-url">Endereço da página do produto ou da lista</Label>
            <Input id="import-url" v-model="url" type="url" placeholder="https://www.loja.com.br/mdf-branco-15mm" :disabled="reading" @keydown.enter.prevent="read" />
            <p class="text-muted-foreground text-xs">
              Algumas lojas grandes, como a Leroy Merlin, bloqueiam leitura automática. Nelas, use um print ou cole o conteúdo da página.
            </p>
          </TabsContent>

          <TabsContent value="files" class="grid gap-2 pt-2">
            <button
              type="button"
              class="hover:border-primary flex flex-col items-center gap-1 rounded-lg border border-dashed px-4 py-6 text-center text-sm"
              :class="dragging && 'border-primary bg-selected'"
              :disabled="reading"
              @click="fileInput?.click()"
            >
              <FileUp class="text-muted-foreground size-6" />
              <span>Arraste, cole (<kbd>Ctrl+V</kbd>) ou clique para escolher</span>
              <span class="text-muted-foreground text-xs">Imagens, PDF, Word, Excel, CSV, texto ou página salva (HTML)</span>
            </button>
            <input ref="fileInput" type="file" multiple :accept="ACCEPT" class="hidden" data-testid="import-file-input" @change="event => { addFiles((event.target as HTMLInputElement).files ?? []); (event.target as HTMLInputElement).value = '' }">
            <ul v-if="files.length" class="flex flex-wrap gap-1.5">
              <li v-for="(file, index) in files" :key="index" class="bg-muted flex max-w-full items-center gap-1.5 rounded-md py-1 pr-1 pl-2 text-xs">
                <span class="truncate">{{ file.name || 'imagem colada' }}</span>
                <button type="button" class="hover:text-destructive p-0.5" :aria-label="`Tirar ${file.name}`" :disabled="reading" @click="files.splice(index, 1)">
                  <X class="size-3" />
                </button>
              </li>
            </ul>
          </TabsContent>

          <TabsContent value="text" class="grid gap-1.5 pt-2">
            <Label for="import-content">Conteúdo da página ou da lista</Label>
            <Textarea id="import-content" v-model="text" rows="6" class="max-h-52" placeholder="Abra a página no navegador, selecione tudo (Ctrl+A), copie (Ctrl+C) e cole aqui." :disabled="reading" />
          </TabsContent>
        </Tabs>

        <div class="flex items-center gap-2">
          <Button :disabled="!ready || reading" data-testid="import-read" @click="read">
            <Loader2 v-if="reading" class="animate-spin" /><Sparkles v-else /> {{ reading ? 'Lendo…' : rows.length ? 'Ler mais' : 'Encontrar materiais' }}
          </Button>
          <Button v-if="reading" variant="ghost" @click="run.stop()">
            Parar
          </Button>
        </div>

        <ul v-if="steps.length && (reading || !rows.length)" class="grid gap-1 text-xs" aria-live="polite">
          <li v-for="step in steps" :key="step.id" class="text-muted-foreground flex items-center gap-2">
            <Loader2 v-if="step.state === 'running'" class="size-3 animate-spin" />
            <Check v-else-if="step.state === 'ok'" class="size-3 text-emerald-600" />
            <X v-else class="text-destructive size-3" />
            <span class="truncate">{{ step.label }}</span>
          </li>
        </ul>

        <div v-if="warnings.length" class="grid gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm" data-testid="import-warning">
          <p v-for="(warning, index) in warnings" :key="index" class="flex gap-2">
            <TriangleAlert class="mt-0.5 size-4 shrink-0 text-amber-600" /> {{ warning }}
          </p>
          <template v-if="blocked">
            <p class="text-muted-foreground text-xs">
              Abra a página no seu navegador e traga o conteúdo de um destes jeitos:
            </p>
            <div class="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" @click="source = 'text'">
                <ClipboardPaste /> Colar o conteúdo
              </Button>
              <Button size="sm" variant="outline" @click="source = 'files'">
                <FileUp /> Enviar um print
              </Button>
            </div>
          </template>
        </div>
        <p v-if="error" class="text-destructive flex gap-2 text-sm" role="alert">
          <OctagonAlert class="mt-0.5 size-4 shrink-0" /> {{ error }}
        </p>
        <p v-if="finished && !rows.length && !error && !warnings.length" class="text-muted-foreground text-sm">
          Nenhum material encontrado. Tente a página do próprio produto ou uma imagem mais nítida.
        </p>

        <ul v-if="rows.length" class="divide-y rounded-lg border" data-testid="import-rows">
          <li v-for="row in rows" :key="row.id" class="grid gap-3 p-3" :class="(!row.selected || row.state === 'saved') && 'opacity-60'" data-testid="import-row">
            <div class="flex items-center gap-3">
              <input v-model="row.selected" type="checkbox" class="accent-primary size-4 shrink-0" :disabled="row.state === 'saved'" :aria-label="`Importar ${row.candidate.name}`">
              <ColorSwatch :color="row.candidate.color ?? NO_COLOR" :texture="{ preset: row.candidate.texture, image: null }" size="md" />
              <button type="button" class="min-w-0 flex-1 text-left" :aria-expanded="expanded === row.id" @click="expanded = expanded === row.id ? null : row.id">
                <span class="block truncate text-sm font-medium">{{ row.candidate.name || 'Sem nome' }}</span>
                <span class="text-muted-foreground block truncate text-xs">
                  {{ row.candidate.hardware_kind ? hardwareKindLabels[row.candidate.hardware_kind] : materialKindLabels[row.candidate.kind] }} · {{ sizeOf(row.candidate) }}<template v-if="row.candidate.notes"> · {{ row.candidate.notes }}</template>
                </span>
              </button>
              <Badge v-if="row.state === 'saved'" variant="secondary">
                <Check /> Salvo
              </Badge>
              <Badge v-else-if="missing(row.candidate).length" variant="destructive" class="cursor-pointer" @click="expanded = row.id">
                Falta {{ missing(row.candidate).join(', ') }}
              </Badge>
              <Badge v-else-if="row.existing && !row.asNew" variant="outline">
                Já cadastrado
              </Badge>
              <span class="w-24 text-right text-sm tabular-nums">
                {{ row.candidate.unit_price != null ? formatCurrency(row.candidate.unit_price, currency) : '—' }}
                <span class="text-muted-foreground block text-[11px]">/ {{ materialUnitLabels[row.candidate.unit] }}</span>
              </span>
            </div>
            <p v-if="row.error" class="text-destructive text-xs">
              {{ row.error }}
            </p>

            <div v-if="expanded === row.id && row.state !== 'saved'" class="grid gap-3 sm:grid-cols-4">
              <div class="grid gap-1.5 sm:col-span-2">
                <Label class="text-muted-foreground text-xs">Nome</Label>
                <Input v-model="row.candidate.name" maxlength="120" />
              </div>
              <div class="grid gap-1.5">
                <Label class="text-muted-foreground text-xs">Tipo</Label>
                <Select :model-value="row.candidate.kind" @update:model-value="value => setKind(row.candidate, value as MaterialKind)">
                  <SelectTrigger class="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem v-for="(label, value) in materialKindLabels" :key="value" :value="value">
                      {{ label }}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div class="grid gap-1.5">
                <Label class="text-muted-foreground text-xs">Compra por</Label>
                <Select v-model="row.candidate.unit">
                  <SelectTrigger class="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem v-for="(label, value) in materialUnitLabels" :key="value" :value="value">
                      {{ label }}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div v-if="CUT.includes(row.candidate.kind)" class="grid gap-1.5 sm:col-span-2">
                <Label class="text-muted-foreground text-xs">Do que é feito</Label>
                <OptionPicker v-model="row.candidate.family" :options="materialFamilyOptions()" title="Do que é feito" />
              </div>
              <template v-else-if="row.candidate.kind === 'hardware'">
                <div class="grid gap-1.5 sm:col-span-2">
                  <Label class="text-muted-foreground text-xs">Que ferragem é</Label>
                  <OptionPicker v-model="row.candidate.hardware_kind" :options="HARDWARE_KIND_OPTIONS" title="Que ferragem é" />
                </div>
                <NumberField v-model="row.candidate.diameter_mm" label="Diâmetro" suffix="mm" nullable :min="0.5" :max="50" :step="0.1" />
                <NumberField v-model="row.candidate.pack_quantity" label="Vêm na embalagem" suffix="un." nullable placeholder="1" :min="1" />
              </template>
              <NumberField v-model="row.candidate.length_mm" label="Comprimento" suffix="mm" nullable :min="1" />
              <NumberField v-model="row.candidate.width_mm" label="Largura" suffix="mm" nullable :min="1" :step="0.1" />
              <NumberField v-model="row.candidate.thickness_mm" label="Espessura" suffix="mm" nullable :min="0.1" :step="0.1" />
              <NumberField v-model="row.candidate.unit_price" label="Preço" :suffix="symbol" nullable :min="0" :step="0.01" />
              <div v-if="!row.existing || row.asNew" class="grid gap-1.5 sm:col-span-2">
                <Label class="text-muted-foreground text-xs">Textura</Label>
                <TexturePicker :model-value="row.candidate.texture" :empty-color="row.candidate.color ?? NO_COLOR" empty-label="Cor lisa" @update:model-value="value => { row.candidate.texture = value; row.candidate.color = presetOf(value)?.color ?? row.candidate.color }" />
              </div>
              <label v-if="row.existing" class="flex items-center gap-2 text-xs sm:col-span-4">
                <input v-model="row.asNew" type="checkbox" class="accent-primary size-3.5">
                Cadastrar como novo, em vez de atualizar o preço de "{{ row.existing.name }}"
              </label>
            </div>
          </li>
        </ul>
      </div>

      <DialogFooter v-if="rows.length" class="items-center">
        <p v-if="incomplete" class="text-muted-foreground mr-auto text-xs">
          {{ incomplete === 1 ? '1 selecionado está incompleto e não será salvo.' : `${incomplete} selecionados estão incompletos e não serão salvos.` }}
        </p>
        <Button variant="outline" @click="open = false">
          Fechar
        </Button>
        <Button :disabled="!savable.length || saving || reading" data-testid="import-save" @click="save">
          <Loader2 v-if="saving" class="animate-spin" /> Salvar {{ savable.length === 1 ? '1 material' : `${savable.length} materiais` }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
