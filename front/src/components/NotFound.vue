<script setup lang="ts">
import { Button } from '@/components/ui/button'

/** In place of an editor whose record isn't there: it was deleted, or belongs to another company. */
defineProps<{
  message: string
  back: { label: string, path: string }
}>()
</script>

<template>
  <div class="grid h-svh place-items-center p-6 text-center">
    <div class="space-y-3">
      <p class="text-muted-foreground">
        {{ message }}
      </p>
      <Button as-child variant="outline">
        <RouterLink :to="back.path">
          Voltar para {{ back.label }}
        </RouterLink>
      </Button>
    </div>
  </div>
</template>
