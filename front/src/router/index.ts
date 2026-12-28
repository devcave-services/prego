import { createRouter, createWebHistory } from 'vue-router'
import { api } from '@/api'
import { useAuthStore } from '@/stores/auth'

declare module 'vue-router' {
  interface RouteMeta {
    title?: string
    /** `auth` and `editor` (the full-screen 3D editors) render the page on its own, without the sidebar. */
    layout?: 'app' | 'auth' | 'editor'
    /** Only for signed-out visitors (login, registration). */
    guest?: boolean
    /** Only for the administrators of the shared catalog. */
    admin?: boolean
  }
}

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('@/modules/auth/LoginPage.vue'),
      meta: { title: 'Entrar', layout: 'auth', guest: true },
    },
    {
      path: '/cadastro',
      name: 'register',
      component: () => import('@/modules/auth/RegisterPage.vue'),
      meta: { title: 'Criar conta', layout: 'auth', guest: true },
    },
    { path: '/', component: () => import('@/modules/dashboard/DashboardPage.vue'), meta: { title: 'Painel' } },
    { path: '/materiais', component: () => import('@/modules/materials/MaterialsPage.vue'), meta: { title: 'Materiais' } },
    { path: '/moveis', component: () => import('@/modules/furniture/FurniturePage.vue'), meta: { title: 'Móveis' } },
    {
      path: '/moveis/:id',
      component: () => import('@/modules/furniture/FurnitureDesignerPage.vue'),
      meta: { title: 'Designer de móvel', layout: 'editor' },
    },
    { path: '/modulos', component: () => import('@/modules/catalog/CatalogPage.vue'), meta: { title: 'Módulos' } },
    {
      path: '/modulos/:key',
      component: () => import('@/modules/furniture/ModuleDesignerPage.vue'),
      meta: { title: 'Designer de módulo', layout: 'editor' },
    },
    { path: '/montagem', component: () => import('@/modules/house/HousePage.vue'), meta: { title: 'Montagem da casa' } },
    {
      path: '/montagem/:id',
      component: () => import('@/modules/house/HouseAssemblyPage.vue'),
      meta: { title: 'Montagem da casa', layout: 'editor' },
    },
    { path: '/empresa', component: () => import('@/modules/tenant/TenantPage.vue'), meta: { title: 'Empresa' } },
    { path: '/mcp', component: () => import('@/modules/mcp/McpPage.vue'), meta: { title: 'Conectar via MCP' } },
    { path: '/configuracoes', component: () => import('@/modules/settings/SettingsPage.vue'), meta: { title: 'Configurações' } },
    {
      path: '/administracao',
      component: () => import('@/modules/admin/AdminPage.vue'),
      meta: { title: 'Catálogo compartilhado', admin: true },
    },
    {
      path: '/:pathMatch(.*)*',
      component: () => import('@/modules/errors/NotFoundPage.vue'),
      meta: { title: 'Página não encontrada' },
    },
  ],
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()

  await auth.restore()

  if (to.meta.guest)
    return auth.isAuthenticated ? '/' : true

  if (!auth.isAuthenticated)
    return { name: 'login', query: to.fullPath === '/' ? {} : { redirect: to.fullPath } }

  return to.meta.admin && !auth.isAdmin ? '/' : true
})

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · Prego` : 'Prego'
})

api.http.onUnauthorized(() => {
  const auth = useAuthStore()

  if (!auth.isAuthenticated)
    return

  auth.forget()
  void router.replace({ name: 'login', query: { redirect: router.currentRoute.value.fullPath } })
})
