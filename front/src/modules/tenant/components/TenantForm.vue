<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

/** The name of a company, to open one or to rename it. */
const props = withDefaults(defineProps<{
  initial?: string
  submitLabel: string
  busy: boolean
}>(), { initial: '' })

const emit = defineEmits<{ submit: [name: string] }>()

const id = useId()
const name = ref(props.initial)
const canSubmit = computed(() => name.value.trim() !== '' && name.value.trim() !== props.initial && !props.busy)

watch(() => props.initial, (initial) => {
  name.value = initial
})
</script>

<template>
  <form class="flex flex-wrap items-end gap-2" @submit.prevent="canSubmit && emit('submit', name.trim())">
    <div class="grid min-w-48 flex-1 gap-1.5">
      <Label :for="id" class="text-muted-foreground text-xs">Nome da empresa</Label>
      <Input :id="id" v-model="name" maxlength="120" placeholder="Ex.: Marcenaria do bairro" data-testid="tenant-name" />
    </div>
    <Button type="submit" :disabled="!canSubmit" data-testid="tenant-save">
      {{ submitLabel }}
    </Button>
  </form>
</template>
