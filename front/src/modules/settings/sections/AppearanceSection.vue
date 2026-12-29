<script setup lang="ts">
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useTheme } from '@/composables/useTheme'
import { THEME_OPTIONS } from '@/lib/options'

const { preference } = useTheme()
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle>Tema</CardTitle>
      <CardDescription>Da interface e dos editores 3D.</CardDescription>
    </CardHeader>
    <CardContent class="max-w-sm">
      <IconToggleGroup v-model="preference" :options="THEME_OPTIONS" labels label="Tema" />
    </CardContent>
  </Card>
</template>
