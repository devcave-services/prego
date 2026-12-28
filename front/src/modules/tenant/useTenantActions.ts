import type { ReceivedInvitation } from '@/types'
import { ref } from 'vue'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api'
import { useAuthStore } from '@/stores/auth'

/** What the user does about their tenants ("empresas"). Each action tells how it went and answers whether it did. */
export function useTenantActions() {
  const auth = useAuthStore()
  const busy = ref(false)

  async function attempt(failure: string, action: () => Promise<string>): Promise<boolean> {
    busy.value = true
    try {
      toast.success(await action())
      return true
    }
    catch (error) {
      toast.error(failure, { description: ApiError.from(error).describe() })
      return false
    }
    finally {
      busy.value = false
    }
  }

  function open(name: string) {
    return attempt('Não foi possível criar a empresa.', async () => {
      await auth.openTenant(name)

      return `Você agora está em ${name}.`
    })
  }

  function rename(name: string) {
    return attempt('Não foi possível mudar o nome.', async () => {
      await auth.renameTenant(name)

      return 'Nome atualizado.'
    })
  }

  function close() {
    const name = auth.tenant?.name

    return attempt('Não foi possível fechar a empresa.', async () => {
      await auth.closeTenant()

      return `${name} foi fechada.`
    })
  }

  function accept(invitation: ReceivedInvitation) {
    return attempt('Não foi possível aceitar o convite.', async () => {
      await auth.acceptInvitation(invitation)

      return `Você agora está em ${invitation.tenant}.`
    })
  }

  function decline(invitation: ReceivedInvitation) {
    return attempt('Não foi possível recusar o convite.', async () => {
      await auth.declineInvitation(invitation)

      return `Convite de ${invitation.tenant} recusado.`
    })
  }

  return { busy, attempt, open, rename, close, accept, decline }
}
