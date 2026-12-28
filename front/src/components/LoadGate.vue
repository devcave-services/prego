<script setup lang="ts">
import type { Loader } from '@/composables/useLoader'
import { CloudOff, RotateCw } from '@lucide/vue'
import NailLoader from '@/components/NailLoader.vue'
import { Button } from '@/components/ui/button'

/** Shows a nail being driven in while the page's data loads, an error with "try again" if it fails, and the page when ready. */
defineProps<{
  loader: Loader
  /** Fills the viewport (editors) instead of the content area. */
  fullscreen?: boolean
}>()
</script>

<template>
  <slot v-if="loader.state.value === 'ready'" />
  <div v-else class="grid place-items-center p-6 text-center" :class="fullscreen ? 'h-svh' : 'min-h-64 flex-1'">
    <div v-if="loader.state.value === 'loading'" class="text-muted-foreground grid justify-items-center gap-3 text-sm" data-testid="loading">
      <NailLoader /> Carregando…
    </div>
    <div v-else class="grid max-w-sm justify-items-center gap-3">
      <CloudOff class="text-muted-foreground size-8" />
      <p class="text-sm">
        {{ loader.error.value?.describe() ?? 'Não foi possível carregar os dados.' }}
      </p>
      <Button variant="outline" size="sm" @click="loader.retry()">
        <RotateCw /> Tentar de novo
      </Button>
    </div>
  </div>
</template>
