<script setup lang="ts" generic="T extends string">
import type { Component } from 'vue'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

/** The tabs of a side panel of the editors, icon over label. The `TabsContent`s go in the slot. */
withDefaults(defineProps<{
  /** With `problems`, a dot marks the tab while there are any. */
  tabs: ReadonlyArray<{ value: T, label: string, icon: Component, problems?: { errors: number, warnings: number } }>
  /** What the test ids start with. */
  id?: string
}>(), { id: 'tab' })

const tab = defineModel<T>({ required: true })
</script>

<template>
  <Tabs v-model="tab" class="flex h-full min-h-0 flex-1 flex-col gap-0">
    <div class="border-b p-2">
      <TabsList class="grid h-auto! w-full" :style="{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }">
        <TabsTrigger v-for="t in tabs" :key="t.value" :value="t.value" class="relative h-auto flex-col gap-0.5 py-1.5 text-[11px] tabular-nums" :data-testid="`${id}-${t.value}`">
          <component :is="t.icon" class="size-4" />
          {{ t.label }}
          <span v-if="t.problems?.errors || t.problems?.warnings" class="absolute top-1 right-2 size-1.5 rounded-full" :class="t.problems.errors ? 'bg-destructive' : 'bg-amber-500'" />
        </TabsTrigger>
      </TabsList>
    </div>
    <slot />
  </Tabs>
</template>
