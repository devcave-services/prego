<script setup lang="ts">
import type { BillOfMaterials } from '@/domain/production'
import type { HardwareUpdate } from '@/engine/hardware'
import { ClipboardList, Download, FileSpreadsheet, Printer, Scissors } from '@lucide/vue'
import { useEventListener } from '@vueuse/core'
import { computed, nextTick, ref } from 'vue'
import CutPlanView from '@/components/production/CutPlanView.vue'
import ProductionBom from '@/components/production/ProductionBom.vue'
import ProductionReport from '@/components/production/ProductionReport.vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ProductionCsv } from '@/domain/production'
import { formatCurrency, formatDims, formatNumber } from '@/lib/format'
import { normalize } from '@/lib/text'

/**
 * "BOM e plano de corte" of one furniture or of several built together: the
 * bill of materials and the cut plan, exported as CSV or printed (or saved as
 * PDF from the print dialog).
 */
const props = defineProps<{
  bom: BillOfMaterials
  name: string
  currency: string
  /** Overall size, for one furniture. */
  size?: { width_mm: number, height_mm: number, depth_mm: number }
  /** What is covered, for several. */
  furniture?: Array<{ name: string, quantity: number }>
}>()

const emit = defineEmits<{
  selectPart: [uid: string]
  applyHardware: [updates: HardwareUpdate[]]
}>()

const open = defineModel<boolean>('open', { required: true })
const tab = ref<'bom' | 'plan'>('bom')
const printing = ref(false)
const printedAt = ref(new Date())

const subject = computed(() => {
  if (props.size)
    return formatDims(props.size.width_mm, props.size.height_mm, props.size.depth_mm)
  const count = props.furniture?.reduce((sum, f) => sum + f.quantity, 0) ?? 0
  return `${count} ${count === 1 ? 'móvel' : 'móveis'}`
})
const stock = computed(() => {
  const sheets = props.bom.plan.sheetPlans.reduce((sum, p) => sum + p.sheets.length, 0)
  const bars = props.bom.plan.barPlans.reduce((sum, p) => sum + p.bars.length, 0)
  return [
    sheets && `${sheets} ${sheets === 1 ? 'chapa' : 'chapas'}`,
    bars && `${bars} ${bars === 1 ? 'barra' : 'barras'}`,
  ].filter(Boolean).join(' · ')
})

function csv(): ProductionCsv {
  return new ProductionCsv(props.bom, { name: props.name, size: props.size, furniture: props.furniture, date: new Date(), currency: props.currency })
}

function download(kind: 'lista-de-materiais' | 'plano-de-corte') {
  const text = kind === 'lista-de-materiais' ? csv().billOfMaterials() : csv().cutPlan()
  // The byte order mark makes Excel read the accents as UTF-8.
  const url = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${slug(props.name) || 'movel'}-${kind}.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function print() {
  printedAt.value = new Date()
  printing.value = true
  await nextTick()
  document.body.classList.add('printing-production')
  window.print()
}

useEventListener(window, 'afterprint', () => {
  document.body.classList.remove('printing-production')
  printing.value = false
})

function selectPart(uid: string) {
  open.value = false
  emit('selectPart', uid)
}

function slug(text: string): string {
  return normalize(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="flex h-[90svh] w-[min(96vw,76rem)] flex-col gap-0 p-0 sm:max-w-none" data-testid="production-dialog">
      <DialogHeader class="gap-1 border-b px-5 pt-4 pb-3">
        <div class="flex flex-wrap items-start justify-between gap-3 pr-8">
          <div class="min-w-0">
            <DialogTitle class="flex items-center gap-2">
              <ClipboardList class="size-4" /> BOM e plano de corte
            </DialogTitle>
            <DialogDescription class="tabular-nums">
              {{ name || 'Sem nome' }} · {{ subject }} ·
              {{ bom.partCount }} peças<template v-if="stock">
                · {{ stock }}
              </template> · {{ formatNumber(bom.hardwareCount()) }} ferragens ·
              <span class="text-foreground font-medium">{{ formatCurrency(bom.total, currency) }}</span>
            </DialogDescription>
          </div>
          <div class="flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger as-child>
                <Button variant="outline" size="sm" data-testid="production-export">
                  <Download /> Exportar CSV
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem data-testid="export-bom" @select="download('lista-de-materiais')">
                  <FileSpreadsheet /> Lista de materiais
                </DropdownMenuItem>
                <DropdownMenuItem data-testid="export-cuts" @select="download('plano-de-corte')">
                  <Scissors /> Plano de corte
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button size="sm" data-testid="production-print-button" @click="print">
              <Printer /> Imprimir / PDF
            </Button>
          </div>
        </div>
      </DialogHeader>

      <div class="flex min-h-0 flex-1">
      <slot name="aside" />
      <Tabs v-model="tab" class="flex min-h-0 min-w-0 flex-1 flex-col gap-0">
        <div class="border-b px-5 py-2">
          <TabsList>
            <TabsTrigger value="bom" data-testid="production-tab-bom">
              <ClipboardList /> Lista de materiais
            </TabsTrigger>
            <TabsTrigger value="plan" data-testid="production-tab-plan">
              <Scissors /> Plano de corte
            </TabsTrigger>
          </TabsList>
        </div>
        <ScrollArea class="min-h-0 flex-1">
          <TabsContent value="bom" class="mt-0 p-5">
            <ProductionBom :bom="bom" :currency="currency" :several="Boolean(furniture)" @select-part="selectPart" @apply-hardware="updates => emit('applyHardware', updates)" />
          </TabsContent>
          <TabsContent value="plan" class="mt-0 p-5">
            <CutPlanView :bom="bom" />
          </TabsContent>
        </ScrollArea>
      </Tabs>
      </div>
    </DialogContent>
  </Dialog>

  <ProductionReport
    v-if="printing"
    :bom="bom"
    :currency="currency"
    :name="name"
    :size="size"
    :furniture="furniture"
    :date="printedAt"
  />
</template>
