<script setup lang="ts">
import type { BillOfMaterials, BomPartRow, BudgetStatus } from '@/domain/production'
import type { HardwareUpdate } from '@/engine/hardware'
import { PackageCheck } from '@lucide/vue'
import { computed } from 'vue'
import ColorSwatch from '@/components/ColorSwatch.vue'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { MaterialSpec } from '@/domain/material'
import { hardwareKindLabels, formatCurrency, formatDims, formatNumber, materialUnitLabels } from '@/lib/format'
import { FASTENER_COLORS } from '@/three/fasteners'

/** The bill of materials: cut list, stock to buy, predicted hardware, accessories and totals. */
const props = defineProps<{
  bom: BillOfMaterials
  currency: string
  /** Printed report: no buttons, no clickable rows. */
  print?: boolean
  /** Covers several furniture: says where each part goes, and has no single design to select parts in or add hardware to. */
  several?: boolean
}>()

const emit = defineEmits<{
  selectPart: [uid: string]
  applyHardware: [updates: HardwareUpdate[]]
}>()

const STATUS: Record<BudgetStatus, { label: string, class: string }> = {
  included: { label: 'No orçamento', class: 'border-emerald-600/40 text-emerald-700' },
  short: { label: 'Falta parte', class: 'border-amber-500/50 text-amber-700' },
  missing: { label: 'Fora do orçamento', class: 'border-amber-500/50 text-amber-700' },
}

function size(row: BomPartRow): string {
  return row.type === 'bar'
    ? `${formatNumber(row.length)} mm · ${MaterialSpec.of(row.material).sizeLabel}`
    : formatDims(row.length, row.width, row.thickness)
}

const interactive = computed(() => !props.print && !props.several)
const hasTape = computed(() => props.bom.parts.some(row => row.banding))

function applyAll() {
  emit('applyHardware', props.bom.purchases.map(p => ({ material: p.material, quantity: p.quantity, lines: p.lines })))
}

const money = (value: number) => formatCurrency(value, props.currency)
</script>

<template>
  <div class="grid gap-6 text-sm">
    <section class="grid gap-2" data-testid="bom-parts">
      <h3 class="text-sm font-semibold">
        Peças <span class="text-muted-foreground font-normal">· {{ bom.partCount }} no total</span>
      </h3>
      <Table class="text-xs">
        <TableHeader>
          <TableRow>
            <TableHead class="w-12">
              Código
            </TableHead>
            <TableHead>Peça</TableHead>
            <TableHead v-if="several">
              Móveis
            </TableHead>
            <TableHead>Material</TableHead>
            <TableHead>Corte (C × L × E)</TableHead>
            <TableHead v-if="hasTape">
              Fita
            </TableHead>
            <TableHead v-if="hasTape">
              Medida final
            </TableHead>
            <TableHead class="text-right">
              Qtd
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow
            v-for="row in bom.parts"
            :key="row.code"
            :class="interactive ? 'cursor-pointer' : ''"
            :data-testid="`bom-row-${row.code}`"
            @click="interactive && emit('selectPart', row.partUids[0]!)"
          >
            <TableCell class="font-semibold tabular-nums">
              {{ row.code }}
            </TableCell>
            <TableCell class="whitespace-normal">
              {{ row.names.join(', ') }}
              <span v-if="row.piecesPerPart > 1" class="text-amber-700"> · em {{ row.piecesPerPart }} pedaços</span>
              <span v-if="row.modules.length" class="text-muted-foreground block text-xs">{{ row.modules.join(', ') }}</span>
            </TableCell>
            <TableCell v-if="several" class="text-muted-foreground whitespace-normal">
              {{ row.furniture.map(f => `${f.name} (${f.quantity})`).join(', ') }}
            </TableCell>
            <TableCell class="whitespace-normal">
              <span class="inline-flex items-center gap-1.5"><ColorSwatch :color="row.material.color" :texture="row.material.texture" />{{ row.material.name }}</span>
            </TableCell>
            <TableCell class="tabular-nums">
              {{ size(row) }}
              <span v-if="row.angles" class="text-muted-foreground block text-[11px] whitespace-normal" data-testid="bom-angles">{{ row.angles }}</span>
            </TableCell>
            <TableCell v-if="hasTape" class="whitespace-nowrap">
              {{ row.banding || '—' }}
            </TableCell>
            <TableCell v-if="hasTape" class="text-muted-foreground tabular-nums">
              {{ row.type === 'bar' ? '—' : formatDims(row.finished.length, row.finished.width) }}
            </TableCell>
            <TableCell class="text-right font-medium tabular-nums">
              {{ row.quantity }}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <p v-if="hasTape" class="text-muted-foreground text-[11px]">
        O corte já desconta a fita. 2C 1L = fita em 2 bordas do comprimento e 1 da largura.
      </p>
      <p v-if="!bom.parts.length" class="text-muted-foreground text-xs">
        Sem peças.
      </p>
    </section>

    <section v-if="bom.banding.length" class="grid gap-2 break-inside-avoid" data-testid="bom-banding">
      <h3 class="text-sm font-semibold">
        Fita de borda
      </h3>
      <Table class="text-xs">
        <TableHeader>
          <TableRow>
            <TableHead>Fita</TableHead>
            <TableHead>Para</TableHead>
            <TableHead class="text-right">
              Nas peças
            </TableHead>
            <TableHead class="text-right">
              Comprar
            </TableHead>
            <TableHead class="text-right">
              Valor
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="(line, i) in bom.banding" :key="i">
            <TableCell class="whitespace-normal" :class="{ 'text-amber-700': !line.tape }">
              {{ line.tape?.name ?? 'Sem fita cadastrada' }}<template v-if="line.thickness">
                · {{ formatNumber(line.thickness, 2) }} mm
              </template>
            </TableCell>
            <TableCell class="text-muted-foreground whitespace-normal">
              {{ line.sheets.map(m => m.name).join(', ') }}
            </TableCell>
            <TableCell class="text-right tabular-nums">
              {{ formatNumber(line.length_m, 1) }} m
            </TableCell>
            <TableCell class="text-right tabular-nums">
              {{ formatNumber(line.quantity, 1) }} {{ line.tape && line.tape.unit !== 'meter' ? materialUnitLabels[line.tape.unit] : 'm' }}
            </TableCell>
            <TableCell class="text-right tabular-nums">
              {{ line.tape ? money(line.cost) : '—' }}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </section>

    <section class="grid gap-2 break-inside-avoid" data-testid="bom-materials">
      <h3 class="text-sm font-semibold">
        Materiais para comprar
      </h3>
      <Table class="text-xs">
        <TableHeader>
          <TableRow>
            <TableHead>Material</TableHead>
            <TableHead class="text-right">
              Quantidade
            </TableHead>
            <TableHead class="text-right">
              Usado
            </TableHead>
            <TableHead class="text-right">
              Aproveitamento
            </TableHead>
            <TableHead class="text-right">
              Valor
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="line in bom.materials" :key="line.material.id">
            <TableCell class="whitespace-normal">
              <span class="inline-flex items-center gap-1.5"><ColorSwatch :color="line.material.color" :texture="line.material.texture" />{{ line.material.name }}</span>
            </TableCell>
            <TableCell class="text-right tabular-nums">
              {{ line.stock_units }} {{ line.linear ? (line.stock_units === 1 ? 'barra' : 'barras') : `${materialUnitLabels[line.material.unit]}${line.stock_units === 1 ? '' : 's'}` }}
            </TableCell>
            <TableCell class="text-right tabular-nums">
              {{ line.linear ? `${formatNumber(line.length_m, 2)} m` : `${formatNumber(line.area_m2, 2)} m²` }}
            </TableCell>
            <TableCell class="text-right tabular-nums">
              {{ line.utilization === null ? '—' : `${formatNumber(line.utilization * 100)}%` }}
            </TableCell>
            <TableCell class="text-right tabular-nums">
              {{ money(line.cost) }}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </section>

    <section class="grid gap-2 break-inside-avoid" data-testid="bom-hardware">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-sm font-semibold">
          Ferragens previstas
        </h3>
        <Button
          v-if="interactive && bom.pendingHardwareCost > 0"
          size="xs"
          variant="outline"
          data-testid="bom-apply-hardware"
          @click="applyAll"
        >
          <PackageCheck /> Levar para o orçamento
        </Button>
      </div>
      <Table v-if="bom.hardware.length" class="text-xs">
        <TableHeader>
          <TableRow>
            <TableHead>Tipo</TableHead>
            <TableHead>Ferragem</TableHead>
            <TableHead class="text-right">
              Qtd
            </TableHead>
            <TableHead>Item do catálogo</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="{ line, material } in bom.hardware" :key="`${line.kind}${line.spec}`">
            <TableCell>
              <span class="inline-flex items-center gap-1.5">
                <span class="size-2 rounded-full" :style="{ background: FASTENER_COLORS[line.kind] }" />
                {{ hardwareKindLabels[line.kind] }}
              </span>
            </TableCell>
            <TableCell class="whitespace-normal">
              {{ line.spec }}
            </TableCell>
            <TableCell class="text-right font-medium tabular-nums">
              {{ formatNumber(line.quantity) }}
            </TableCell>
            <TableCell class="whitespace-normal" :class="material ? 'text-muted-foreground' : 'text-amber-700'">
              {{ material?.name ?? 'Sem item cadastrado' }}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <p v-else class="text-muted-foreground text-xs">
        Nenhuma ferragem prevista: encoste as peças para o Martello calcular as fixações.
      </p>

      <Table v-if="bom.purchases.length" class="text-xs">
        <TableHeader>
          <TableRow>
            <TableHead>Compra</TableHead>
            <TableHead class="text-right">
              Quantidade
            </TableHead>
            <TableHead class="text-right">
              Valor
            </TableHead>
            <TableHead class="text-right">
              Situação
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="p in bom.purchases" :key="p.material.id">
            <TableCell class="whitespace-normal">
              {{ p.material.name }}
            </TableCell>
            <TableCell class="text-right tabular-nums">
              {{ formatNumber(p.quantity) }} {{ materialUnitLabels[p.material.unit] }}{{ p.quantity === 1 ? '' : 's' }}
            </TableCell>
            <TableCell class="text-right tabular-nums">
              {{ money(p.cost) }}
            </TableCell>
            <TableCell class="text-right">
              <span class="rounded-md border px-2 py-0.5 text-[10px] font-medium" :class="STATUS[p.status].class">{{ STATUS[p.status].label }}</span>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </section>

    <section v-if="bom.accessories.length" class="grid gap-2 break-inside-avoid">
      <h3 class="text-sm font-semibold">
        Acessórios e acabamentos
      </h3>
      <Table class="text-xs">
        <TableBody>
          <TableRow v-for="a in bom.accessories" :key="a.material.id">
            <TableCell class="whitespace-normal">
              <span class="inline-flex items-center gap-1.5"><ColorSwatch :color="a.material.color" :texture="a.material.texture" />{{ a.material.name }}</span>
            </TableCell>
            <TableCell class="text-right tabular-nums">
              {{ formatNumber(a.quantity) }} ×
            </TableCell>
            <TableCell class="w-28 text-right tabular-nums">
              {{ money(a.cost) }}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </section>

    <section class="bg-muted/40 ml-auto grid w-full max-w-sm gap-1.5 rounded-lg border p-3 text-xs tabular-nums break-inside-avoid" data-testid="bom-totals">
      <div class="flex justify-between">
        <span class="text-muted-foreground">Materiais</span><span>{{ money(bom.materialsCost) }}</span>
      </div>
      <div v-if="bom.bandingCost > 0" class="flex justify-between">
        <span class="text-muted-foreground">Fita de borda</span><span>{{ money(bom.bandingCost) }}</span>
      </div>
      <div class="flex justify-between">
        <span class="text-muted-foreground">Acessórios e ferragens no orçamento</span><span>{{ money(bom.accessoriesCost) }}</span>
      </div>
      <div class="flex justify-between border-t pt-1.5 text-sm font-semibold">
        <span>Total estimado</span><span data-testid="bom-total">{{ money(bom.total) }}</span>
      </div>
      <template v-if="bom.pendingHardwareCost > 0">
        <div class="flex justify-between text-amber-700">
          <span>Ferragens previstas fora do orçamento</span><span>+ {{ money(bom.pendingHardwareCost) }}</span>
        </div>
        <div class="flex justify-between font-medium">
          <span>Total com as ferragens</span><span>{{ money(bom.total + bom.pendingHardwareCost) }}</span>
        </div>
      </template>
      <p v-if="bom.unmatchedHardware.length" class="text-muted-foreground pt-1 text-[11px]">
        {{ bom.unmatchedHardware.length }} {{ bom.unmatchedHardware.length === 1 ? 'ferragem não tem item' : 'ferragens não têm item' }} no catálogo de materiais e
        {{ bom.unmatchedHardware.length === 1 ? 'fica' : 'ficam' }} fora dos valores.
      </p>
    </section>
  </div>
</template>
