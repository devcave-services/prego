import type { Settings } from '@/types'
import { createSharedComposable, watchDebounced } from '@vueuse/core'
import { reactive, watch } from 'vue'
import { useAttempt } from '@/composables/useAttempt'
import { useSettingsStore } from '@/stores'

/**
 * The company's rules, edited locally and saved a moment after the last change.
 * Shared by the page and its sections, so going to another section doesn't lose what was just typed.
 */
export const useSettingsForm = createSharedComposable(() => {
  const settingsStore = useSettingsStore()
  const form = reactive<Settings>({ ...settingsStore.settings })
  const { busy: saving, attempt } = useAttempt()

  watch(() => settingsStore.settings, settings => Object.assign(form, settings))

  watchDebounced(form, async () => {
    if (JSON.stringify(form) === JSON.stringify(settingsStore.settings))
      return

    await attempt('Não foi possível salvar as configurações.', () => settingsStore.update({ ...form }))
  }, { debounce: 500, deep: true })

  return { form, saving }
})
