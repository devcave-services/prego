import type { Settings } from '@/types'
import { createSharedComposable, watchDebounced } from '@vueuse/core'
import { reactive, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api'
import { useSettingsStore } from '@/stores'

/**
 * The company's rules, edited locally and saved a moment after the last change.
 * Shared by the page and its sections, so going to another section doesn't lose what was just typed.
 */
export const useSettingsForm = createSharedComposable(() => {
  const settingsStore = useSettingsStore()
  const form = reactive<Settings>({ ...settingsStore.settings })
  const saving = ref(false)

  watch(() => settingsStore.settings, settings => Object.assign(form, settings))

  watchDebounced(form, async () => {
    if (JSON.stringify(form) === JSON.stringify(settingsStore.settings))
      return

    saving.value = true
    try {
      await settingsStore.update({ ...form })
    }
    catch (error) {
      toast.error('Não foi possível salvar as configurações.', { description: ApiError.from(error).describe() })
    }
    finally {
      saving.value = false
    }
  }, { debounce: 500, deep: true })

  return { form, saving }
})
