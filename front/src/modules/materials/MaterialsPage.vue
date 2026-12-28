<script setup lang="ts">
import { Boxes, Pencil, Plus, Search, Sparkles, Trash2 } from '@lucide/vue'
import type { Material, MaterialInput, MaterialKind } from '@/types'
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api'
import ColorSwatch from '@/components/ColorSwatch.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import LoadGate from '@/components/LoadGate.vue'
import PageHeader from '@/components/PageHeader.vue'
import ImportMaterialsDialog from '@/modules/materials/components/ImportMaterialsDialog.vue'
import MaterialFormDialog from '@/modules/materials/components/MaterialFormDialog.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useLoader } from '@/composables/useLoader'
import { MaterialSpec } from '@/domain/material'
import { formatCurrency, formatNumber, hardwareKindLabels, materialKindLabels, materialUnitLabels } from '@/lib/format'
import { MATERIAL_KIND_OPTIONS, optionOf } from '@/lib/options'
import { matches } from '@/lib/text'
import { useFurnitureModulesStore, useFurnitureStore, useMaterialsStore, useSettingsStore } from '@/stores'

const LOW_STOCK = 2

const materials = useMaterialsStore()
const furniture = useFurnitureStore()
const modules = useFurnitureModulesStore()
const settingsStore = useSettingsStore()
const loader = useLoader(materials.load, furniture.load, modules.load)

const search = ref('')
const kind = ref<MaterialKind | 'all'>('all')

const filtered = computed(() => materials.items
  .filter(m => (kind.value === 'all' || m.kind === kind.value) && matches(`${m.name} ${m.notes ?? ''}`, search.value))
  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')))

const importOpen = ref(false)
const formOpen = ref(false)
const editing = ref<Material | null>(null)

function openCreate() {
  editing.value = null
  formOpen.value = true
}

function openEdit(material: Material) {
  editing.value = material
  formOpen.value = true
}

async function submit(input: MaterialInput): Promise<ApiError | null> {
  try {
    if (editing.value) {
      await materials.update(editing.value.id, input)
      toast.success('Material atualizado.')
    }
    else {
      await materials.create(input)
      toast.success('Material cadastrado.')
    }

    return null
  }
  catch (error) {
    const apiError = ApiError.from(error)
    if (!apiError.isValidation)
      toast.error('Não foi possível salvar o material.', { description: apiError.describe() })

    return apiError
  }
}

/** "30 × 30 × 1,2 mm · 6000 mm" for bars, the stock sheet for the rest. */
function sizeOf(material: Material): string {
  const spec = MaterialSpec.of(material)
  if (spec.isBar)
    return `${spec.sizeLabel}${material.length_mm ? ` · barra ${formatNumber(material.length_mm)} mm` : ''}`

  return spec.sizeLabel || '—'
}

/** What it's made of, or what a piece of hardware is. */
function detailOf(material: Material): string | null {
  if (material.hardware_kind)
    return hardwareKindLabels[material.hardware_kind]

  return material.family && MaterialSpec.of(material).props.label
}

const deleting = ref<Material | null>(null)
const deleteOpen = computed({
  get: () => deleting.value !== null,
  set: (open) => {
    if (!open)
      deleting.value = null
  },
})
const usedBy = computed(() => (deleting.value ? [...furniture.usesMaterial(deleting.value.id), ...modules.usesMaterial(deleting.value.id)] : []))

async function confirmDelete() {
  const material = deleting.value
  if (!material || usedBy.value.length)
    return

  try {
    await materials.remove(material.id)
    toast.success(`${material.name} removido.`)
    deleting.value = null
  }
  catch (error) {
    toast.error('Não foi possível excluir.', { description: ApiError.from(error).describe() })
  }
}
</script>

<template>
  <div class="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
    <PageHeader
      title="Materiais" :icon="Boxes" tone="secondary"
      description="Os materiais, medidas de estoque e preços que você tem à disposição para montar os móveis."
    >
      <template #actions>
        <Button variant="outline" data-testid="open-import" @click="importOpen = true">
          <Sparkles /> Importar
        </Button>
        <Button @click="openCreate">
          <Plus /> Novo material
        </Button>
      </template>
    </PageHeader>

    <LoadGate :loader="loader">
    <Card>
      <CardContent class="space-y-4">
        <div class="flex flex-wrap gap-2">
          <div class="relative min-w-60 flex-1">
            <Search class="text-muted-foreground pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
            <Input v-model="search" placeholder="Buscar material…" class="pl-10" />
          </div>
          <Select v-model="kind">
            <SelectTrigger class="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                Todos os tipos
              </SelectItem>
              <SelectItem v-for="(label, value) in materialKindLabels" :key="value" :value="value">
                {{ label }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Material</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Medida do estoque</TableHead>
              <TableHead class="text-right">
                Preço
              </TableHead>
              <TableHead class="text-right">
                Estoque
              </TableHead>
              <TableHead class="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="material in filtered" :key="material.id">
              <TableCell>
                <div class="flex items-center gap-3">
                  <ColorSwatch :color="material.color" :texture="material.texture" size="md" />
                  <div class="min-w-0">
                    <div class="font-medium">
                      {{ material.name }}
                    </div>
                    <div v-if="material.notes" class="text-muted-foreground max-w-80 truncate text-xs">
                      {{ material.notes }}
                    </div>
                  </div>
                </div>
              </TableCell>
              <TableCell>
                <Badge variant="secondary" class="gap-1">
                  <component :is="optionOf(MATERIAL_KIND_OPTIONS, material.kind)?.icon" class="size-3" />
                  {{ materialKindLabels[material.kind] }}
                </Badge>
                <div class="text-muted-foreground mt-0.5 text-xs">
                  {{ detailOf(material) }}
                </div>
              </TableCell>
              <TableCell class="text-muted-foreground tabular-nums">
                {{ sizeOf(material) }}
              </TableCell>
              <TableCell class="text-right tabular-nums">
                {{ formatCurrency(Number(material.unit_price), settingsStore.settings.currency) }}
                <span class="text-muted-foreground text-xs">/ {{ materialUnitLabels[material.unit] }}</span>
              </TableCell>
              <TableCell class="text-right">
                <div class="flex items-center justify-end gap-2 tabular-nums">
                  <Badge v-if="material.stock_quantity <= LOW_STOCK" variant="destructive">
                    Estoque baixo
                  </Badge>
                  {{ material.stock_quantity }}
                </div>
              </TableCell>
              <TableCell>
                <div class="flex justify-end gap-1">
                  <Button variant="ghost" size="icon-sm" aria-label="Editar" @click="openEdit(material)">
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label="Excluir" @click="deleting = material">
                    <Trash2 />
                  </Button>
                </div>
              </TableCell>
            </TableRow>
            <TableEmpty v-if="!filtered.length" :colspan="6">
              Nenhum material encontrado.
            </TableEmpty>
          </TableBody>
        </Table>
      </CardContent>
    </Card>
    </LoadGate>

    <MaterialFormDialog v-model:open="formOpen" :material="editing" :submit="submit" :currency="settingsStore.settings.currency" :finishes="materials.items.filter(m => m.kind === 'finish')" />

    <ImportMaterialsDialog v-model:open="importOpen" :currency="settingsStore.settings.currency" />

    <ConfirmDialog
      v-model:open="deleteOpen"
      :title="`Excluir ${deleting?.name ?? 'material'}?`"
      :description="usedBy.length ? undefined : 'Esta ação não pode ser desfeita.'"
      confirm-label="Excluir"
      destructive
      :disabled="usedBy.length > 0"
      @confirm="confirmDelete"
    >
      <p v-if="usedBy.length" class="text-sm">
        Este material é usado em <strong>{{ usedBy.map(f => f.name).join(', ') }}</strong>.
        Troque o material dessas peças antes de excluí-lo.
      </p>
    </ConfirmDialog>
  </div>
</template>
