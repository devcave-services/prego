<script setup lang="ts">
import type { SceneModel, SceneObject } from '@/types'
import { Box, Plus } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { formatDims } from '@/lib/format'

/** The user's imported models, one click away from the selected room, and the ones already in the house. */
defineProps<{
  models: SceneModel[]
  objects: SceneObject[]
  selectedUid: string | null
  targetRoom: string | null
}>()

const emit = defineEmits<{ browse: [], insert: [model: SceneModel], select: [uid: string] }>()
</script>

<template>
  <div class="grid gap-3 p-2">
    <Button size="sm" class="w-full" data-testid="add-model" @click="emit('browse')">
      <Plus /> Adicionar modelo 3D…
    </Button>
    <section v-if="models.length" class="grid gap-1">
      <h4 class="text-muted-foreground px-1 text-[11px] font-semibold">
        Meus modelos
      </h4>
      <button v-for="model in models" :key="model.id" type="button" class="hover:bg-muted flex items-center gap-2 rounded-lg border p-1.5 text-left" :title="`Inserir ${model.name}${targetRoom ? ` em ${targetRoom}` : ''}`" @click="emit('insert', model)">
        <img v-if="model.thumbnail" :src="model.thumbnail" alt="" class="bg-muted size-11 shrink-0 rounded-md object-contain">
        <span v-else class="bg-muted grid size-11 shrink-0 place-items-center rounded-md"><Box class="text-muted-foreground size-5" /></span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm">{{ model.name }}</span>
          <span class="text-muted-foreground block truncate text-xs tabular-nums">{{ formatDims(model.width_mm, model.height_mm, model.depth_mm) }}</span>
        </span>
      </button>
    </section>
    <section v-if="objects.length" class="grid gap-px">
      <h4 class="text-muted-foreground px-1 text-[11px] font-semibold">
        Nesta planta
      </h4>
      <button v-for="object in objects" :key="object.uid" type="button" class="hover:bg-muted truncate rounded-md px-2 py-1 text-left text-sm" :class="{ 'bg-selected ring-primary/30 ring-1': object.uid === selectedUid }" data-testid="house-object" @click="emit('select', object.uid)">
        {{ object.name }}
      </button>
    </section>
    <p v-if="!models.length" class="text-muted-foreground px-1 text-xs">
      Plantas, eletrodomésticos, quadros… Escolha na Poly Haven ou envie um arquivo GLB, OBJ, FBX ou STL.
    </p>
  </div>
</template>
