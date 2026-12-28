import type { Ref } from 'vue'
import type { LoadStatus } from './ResourceCollection'
import type { Settings, SettingsInput } from '@/types'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api } from '@/api'
import { analysisSettings } from '@/engine'
import { useFurnitureModulesStore } from './furnitureModules'

/** The tenant's settings. They're there from the moment the workspace opens, before any page. */
export const useSettingsStore = defineStore('settings', () => {
  const settings = ref() as Ref<Settings>
  const status = ref<LoadStatus>('idle')
  let pending: Promise<void> | null = null

  /** Gaps and loads, as the engine takes them. */
  const analysis = computed(() => analysisSettings(settings.value))

  function load(force = false): Promise<void> {
    if (status.value === 'ready' && !force)
      return Promise.resolve()

    pending ??= (async () => {
      status.value = 'loading'
      try {
        settings.value = await api.settings.get()
        status.value = 'ready'
      }
      catch (error) {
        status.value = 'error'
        throw error
      }
      finally {
        pending = null
      }
    })()

    return pending
  }

  async function update(changes: Partial<SettingsInput>) {
    settings.value = await api.settings.update({ ...settings.value, ...changes })
    // The modules leave the gaps set here around their doors...
    useFurnitureModulesStore().expire()
  }

  /** Takes a shared module off the designer's palette, or puts it back. */
  async function setModuleHidden(key: string, hidden: boolean) {
    const others = settings.value.hidden_modules.filter(k => k !== key)
    settings.value = await api.settings.update({ ...settings.value, hidden_modules: hidden ? [...others, key] : others })
  }

  /** The values stay for whatever is still on screen; the next workspace loads its own before showing anything. */
  function clear() {
    status.value = 'idle'
  }

  return { settings, analysis, status, load, update, setModuleHidden, clear }
})
