<script setup lang="ts">
import { Loader2, PackagePlus } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAttempt } from '@/composables/useAttempt'
import { addSampleData } from '@/stores'

const { busy, attempt } = useAttempt()

function addSamples() {
  void attempt('Não foi possível adicionar os exemplos.', async () => {
    const created = await addSampleData()
    toast.success('Dados de exemplo adicionados.', {
      description: `${created.materials} materiais, ${created.furniture} móveis, ${created.part_templates} peças para a paleta e ${created.houses} planta.`,
    })
  })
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
      <Button variant="outline" :disabled="busy" data-testid="add-samples" @click="addSamples">
        <Loader2 v-if="busy" class="animate-spin" />
        <PackagePlus v-else /> Adicionar dados de exemplo
      </Button>
    </CardContent>
  </Card>
</template>
