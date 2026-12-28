<script setup lang="ts">
import { Button } from '@/components/ui/button'
</script>

<template>
  <div class="grid h-full place-items-center p-6 text-center">
    <div class="grid justify-items-center gap-5">
      <!-- The nail that bent under the hammer... -->
      <svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" class="size-36" aria-hidden="true">
        <path d="M58 98V70c0-14 5-20 17-27" fill="none" stroke="var(--primary-ink)" stroke-width="10" stroke-linecap="round" />
        <rect x="58" y="31" width="42" height="13" rx="6.5" transform="rotate(60 79 37.5)" fill="var(--primary-ink)" />
        <rect x="14" y="88" width="92" height="24" rx="6" fill="var(--brand-secondary)" />
        <path d="M24 100c12-5 24 5 36 0s24-5 36 0" fill="none" stroke="var(--brand-dark)" stroke-opacity=".3" stroke-width="2.5" stroke-linecap="round" />
      </svg>
      <div class="space-y-1">
        <h1 class="text-3xl font-bold tracking-tight">
          Esse prego entortou
        </h1>
        <p class="text-muted-foreground">
          Página não encontrada (404).
        </p>
      </div>
      <Button as-child>
        <RouterLink to="/">
          Ir para o painel
        </RouterLink>
      </Button>
    </div>
  </div>
</template>
