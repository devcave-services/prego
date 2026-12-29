<script setup lang="ts">
import { Loader2, PackagePlus } from '@lucide/vue'
import { ref } from 'vue'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { addSampleData } from '@/stores'

const addingSamples = ref(false)

async function addSamples() {
  addingSamples.value = true
  try {
    const created = await addSampleData()
    toast.success('Dados de exemplo adicionados.', {
      description: `${created.materials} materiais, ${created.furniture} móveis, ${created.part_templates} peças para a paleta e ${created.houses} planta.`,
    })
  }
  catch (error) {
    toast.error('Não foi possível adicionar os exemplos.', { description: ApiError.from(error).describe() })
  }
  finally {
    addingSamples.value = false
  }
}
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle>Dados de exemplo</CardTitle>
      <CardDescription>
        Adiciona à empresa materiais (MDF, pinus, metalon, vidro), móveis de exemplo, peças para a paleta e uma planta com portas e janelas.
        Nada do que você já cadastrou é apagado.
      </CardDescription>
    </CardHeader>
    <CardContent>
      <Button variant="outline" :disabled="addingSamples" data-testid="add-samples" @click="addSamples">
        <Loader2 v-if="addingSamples" class="animate-spin" />
        <PackagePlus v-else /> Adicionar dados de exemplo
      </Button>
    </CardContent>
  </Card>
</template>
