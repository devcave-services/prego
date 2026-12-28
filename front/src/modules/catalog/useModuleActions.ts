import type { ModuleDetails } from '@/domain/modules'
import type { BuiltModule, FurnitureModuleInput } from '@/types'
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api'
import { emptyModule, furnitureFromModule, moduleInput } from '@/domain/modules'
import { useFurnitureModulesStore, useFurnitureStore, useSettingsStore } from '@/stores'

const COPY = ' (cópia)'
const LONGEST_NAME = 120

/** What can be done to the modules of the catalog. Each action tells the user how it went and answers whether it did. */
export function useModuleActions() {
  const router = useRouter()
  const modules = useFurnitureModulesStore()
  const furniture = useFurnitureStore()
  const settings = useSettingsStore()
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

  function create(details: ModuleDetails) {
    return attempt('Não foi possível criar o módulo.', async () => {
      const { key, name } = await modules.create(emptyModule(details))
      await router.push(`/modulos/${key}`)

      return `"${name}" criado.`
    })
  }

  /** A shared one stays as it is: the tenant gets a version of its own in its place. */
  function save(module: BuiltModule, input: FurnitureModuleInput) {
    return attempt('Não foi possível salvar o módulo.', async () => {
      const { name } = await modules.update(module.id, input)

      return module.origin === 'shared' ? `"${name}" agora tem uma versão da sua empresa.` : `"${name}" atualizado.`
    })
  }

  function saveDetails(module: BuiltModule, details: ModuleDetails) {
    return save(module, { ...moduleInput(module), ...details })
  }

  function duplicate(module: BuiltModule) {
    return attempt('Não foi possível duplicar o módulo.', async () => {
      const { name } = await modules.create({ ...moduleInput(module), name: module.name.slice(0, LONGEST_NAME - COPY.length) + COPY })

      return `"${name}" criado.`
    })
  }

  function remove(module: BuiltModule) {
    return attempt('Não foi possível remover o módulo.', async () => {
      await modules.remove(module.id)

      return module.origin === 'customized' ? `"${module.name}" voltou a ser o original.` : `"${module.name}" excluído.`
    })
  }

  function setHidden({ key, name }: BuiltModule, hidden: boolean) {
    return attempt('Não foi possível mudar.', async () => {
      await settings.setModuleHidden(key, hidden)

      return hidden ? `"${name}" não aparece mais no designer.` : `"${name}" voltou para o designer.`
    })
  }

  function startFurniture(module: BuiltModule) {
    furniture.draft = furnitureFromModule(module)
    void router.push('/moveis/novo')
  }

  return { busy, create, save, saveDetails, duplicate, remove, setHidden, startFurniture }
}
