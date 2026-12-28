<script setup lang="ts">
import LoadGate from '@/components/LoadGate.vue'
import { useLoader } from '@/composables/useLoader'
import { openWorkspace } from '@/stores'

/** Holds the pages until what all of them count on is there. Made anew for each tenant. */
const loader = useLoader(openWorkspace)
</script>

<template>
  <LoadGate :loader="loader" fullscreen>
    <slot />
  </LoadGate>
</template>
