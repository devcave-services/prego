<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Toaster } from '@/components/ui/sonner'
import { useTheme } from '@/composables/useTheme'
import AppLayout from '@/layouts/AppLayout.vue'
import WorkspaceGate from '@/layouts/WorkspaceGate.vue'
import NoTenantPage from '@/modules/tenant/NoTenantPage.vue'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const auth = useAuthStore()
const { isDark } = useTheme()
const ready = ref(false)

// Waits for the auth guard's first decision, so signed-out visitors never see the app shell flash...
void useRouter().isReady().finally(() => {
  ready.value = true
})
</script>

<template>
  <template v-if="ready">
    <RouterView v-if="route.meta.layout === 'auth'" />
    <WorkspaceGate v-else-if="auth.tenant" :key="auth.tenant.id">
      <RouterView v-if="route.meta.layout === 'editor'" v-slot="{ Component }">
        <component :is="Component" :key="route.fullPath" />
      </RouterView>
      <AppLayout v-else />
    </WorkspaceGate>
    <NoTenantPage v-else-if="auth.isAuthenticated" />
  </template>
  <Toaster :theme="isDark ? 'dark' : 'light'" rich-colors position="bottom-right" />
</template>
