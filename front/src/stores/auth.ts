import type { Account, AuthSession, LoginInput, ReceivedInvitation, RegisterInput } from '@/types'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api, ApiError } from '@/api'
import { clearTenantData } from '@/stores'

/** Who is signed in, and the tenant ("empresa") they're working for: every record on screen belongs to it. */
export const useAuthStore = defineStore('auth', () => {
  const account = ref<Account | null>(null)
  const tenantId = ref<number | null>(null)
  const { token, tenant: storedTenant } = api.http.session

  const user = computed(() => account.value?.user ?? null)
  const tenants = computed(() => account.value?.tenants ?? [])
  const invitations = computed(() => account.value?.invitations ?? [])
  const tenant = computed(() => tenants.value.find(t => t.id === tenantId.value) ?? null)
  const managesTenant = computed(() => tenant.value?.role === 'owner')
  const isAdmin = computed(() => user.value?.is_admin ?? false)
  const isAuthenticated = computed(() => user.value !== null)
  let restoring: Promise<void> | null = null

  async function login(input: LoginInput) {
    start(await api.auth.login(input))
  }

  async function register(input: RegisterInput) {
    start(await api.auth.register(input))
  }

  async function logout() {
    try {
      await api.auth.logout()
    }
    catch {
      // The token is dropped locally either way; a failed revoke only means it was already invalid...
    }

    forget()
  }

  /** Loads the account behind a stored token, once per page load. */
  function restore(): Promise<void> {
    if (user.value || !token.get())
      return Promise.resolve()

    restoring ??= refresh()
      .catch((error) => {
        if (error instanceof ApiError && error.status === 401)
          forget()
      })
      .finally(() => {
        restoring = null
      })

    return restoring
  }

  async function refresh() {
    enter(await api.auth.me())
  }

  /** Works for another of the user's tenants from now on. */
  function switchTo(id: number) {
    if (id !== tenantId.value)
      work(id)
  }

  async function openTenant(name: string) {
    const opened = await api.tenants.create(name)
    await refresh()
    switchTo(opened.id)
  }

  async function renameTenant(name: string) {
    await api.tenant.update(name)
    await refresh()
  }

  /** Closes the current tenant for good; the API refuses while it still has records. */
  async function closeTenant() {
    await api.tenant.remove()
    await refresh()
  }

  async function acceptInvitation(invitation: ReceivedInvitation) {
    const before = new Set(tenants.value.map(t => t.id))
    enter(await api.receivedInvitations.accept(invitation.id))

    const joined = tenants.value.find(t => !before.has(t.id))
    if (joined)
      switchTo(joined.id)
  }

  async function declineInvitation(invitation: ReceivedInvitation) {
    await api.receivedInvitations.decline(invitation.id)
    await refresh()
  }

  function start({ token: issued, ...signedIn }: AuthSession) {
    clearTenantData()
    token.set(issued)
    enter(signedIn)
  }

  function forget() {
    token.clear()
    storedTenant.clear()
    account.value = null
    tenantId.value = null
    clearTenantData()
  }

  /** Keeps working for the same tenant while the user is still in it. */
  function enter(current: Account) {
    account.value = current

    const kept = current.tenants.find(t => t.id === (tenantId.value ?? Number(storedTenant.get())))
    const id = (kept ?? current.tenants[0])?.id ?? null
    if (id !== tenantId.value)
      work(id)
  }

  function work(id: number | null) {
    clearTenantData()
    if (id === null)
      storedTenant.clear()
    else
      storedTenant.set(String(id))
    tenantId.value = id
  }

  return {
    user,
    tenants,
    tenant,
    invitations,
    managesTenant,
    isAdmin,
    isAuthenticated,
    login,
    register,
    logout,
    restore,
    refresh,
    forget,
    switchTo,
    openTenant,
    renameTenant,
    closeTenant,
    acceptInvitation,
    declineInvitation,
  }
})
