<script setup lang="ts">
import { Box, Plus } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { formatDims } from '@/lib/format'
import { useHouseSession } from '@/modules/house/editor/HouseSession'
import { useSceneModelsStore } from '@/stores'

/** The user's imported models, one click away from the selected room, and the ones already in the house. */
const house = useHouseSession()
const { draft, view, selection } = house
const { object: selected, targetRoom } = selection
const store = useSceneModelsStore()
</script>

<template>
  <div class="grid gap-3 p-2">
    <Button size="sm" class="w-full" data-testid="add-model" @click="view.open('models')">
      <Plus /> Adicionar modelo 3D…
    </Button>
    <section v-if="store.items.length" class="grid gap-1">
      <h4 class="text-muted-foreground px-1 text-[11px] font-semibold">
        Meus modelos
      </h4>
      <button v-for="model in store.items" :key="model.id" type="button" class="hover:bg-muted flex items-center gap-2 rounded-lg border p-1.5 text-left" :title="`Inserir ${model.name}${targetRoom ? ` em ${targetRoom.name}` : ''}`" @click="house.insertModel(model)">
        <img v-if="model.thumbnail" :src="model.thumbnail" alt="" class="bg-muted size-11 shrink-0 rounded-md object-contain">
        <span v-else class="bg-muted grid size-11 shrink-0 place-items-center rounded-md"><Box class="text-muted-foreground size-5" /></span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm">{{ model.name }}</span>
          <span class="text-muted-foreground block truncate text-xs tabular-nums">{{ formatDims(model.width_mm, model.height_mm, model.depth_mm) }}</span>
        </span>
      </button>
    </section>
    <section v-if="draft.objects.length" class="grid gap-px">
      <h4 class="text-muted-foreground px-1 text-[11px] font-semibold">
        Nesta planta
      </h4>
      <button v-for="object in draft.objects" :key="object.uid" type="button" class="hover:bg-muted truncate rounded-md px-2 py-1 text-left text-sm" :class="{ 'bg-selected ring-primary/30 ring-1': object.uid === selected?.uid }" data-testid="house-object" @click="selection.select({ kind: 'object', uid: object.uid })">
        {{ object.name }}
      </button>
    </section>
    <p v-if="!store.items.length" class="text-muted-foreground px-1 text-xs">
      Plantas, eletrodomésticos, quadros… Escolha na Poly Haven ou envie um arquivo GLB, OBJ, FBX ou STL.
    </p>
  </div>
</template>
