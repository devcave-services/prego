<script setup lang="ts">
import AppLogo from '@/components/AppLogo.vue'
import { NailIcon } from '@/components/icons/nail'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

defineProps<{
  title: string
  description: string
}>()
</script>

<template>
  <main class="grid min-h-svh p-3 lg:grid-cols-2">
    <aside class="bg-primary text-cream relative hidden flex-col justify-between overflow-hidden rounded-xl p-10 lg:flex">
      <div class="flex items-center gap-3">
        <AppLogo class="ring-cream/35 size-11 rounded-[22%] ring-2" />
        <span class="text-2xl font-bold tracking-tight">Prego</span>
      </div>
      <NailIcon class="absolute -top-8 -right-16 size-120 opacity-15 xl:size-140" stroke-width="1" />
      <div class="relative max-w-md space-y-4">
        <p class="text-5xl leading-[1.05] font-bold tracking-tight text-balance xl:text-6xl">
          Do projeto ao último prego.
        </p>
        <p class="text-base text-pretty text-cream">
          Desenhe o móvel, saiba quanto custa e onde vai cada corte, e veja como fica na casa.
        </p>
      </div>
    </aside>

    <div class="flex items-center justify-center p-4 sm:p-8">
      <div class="w-full max-w-sm space-y-6">
        <div class="flex items-center justify-center gap-2.5 lg:hidden">
          <AppLogo class="size-11" />
          <span class="text-2xl font-bold tracking-tight">Prego</span>
        </div>

        <Card class="py-6">
          <CardHeader>
            <CardTitle class="text-2xl font-bold tracking-tight">
              <h1>{{ title }}</h1>
            </CardTitle>
            <CardDescription>{{ description }}</CardDescription>
          </CardHeader>
          <CardContent>
            <slot />
          </CardContent>
        </Card>

        <p class="text-muted-foreground text-center text-sm">
          <slot name="footer" />
        </p>
      </div>
    </div>
  </main>
</template>
