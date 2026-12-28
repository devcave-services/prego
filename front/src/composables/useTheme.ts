import { useColorMode } from '@vueuse/core'
import { computed } from 'vue'

export type ThemePreference = 'light' | 'dark' | 'auto'

let colorMode: ReturnType<typeof createColorMode> | null = null

function createColorMode() {
  return useColorMode({
    selector: 'html',
    attribute: 'class',
    modes: { light: '', dark: 'dark' },
    storageKey: 'designeron:theme',
  })
}

/**
 * Light / dark / follow-the-system theme, stored per browser. The `dark` class on
 * `<html>` switches the shadcn tokens; 3D viewports read `isDark` for their palette.
 */
export function useTheme() {
  colorMode ??= createColorMode()
  const mode = colorMode

  const preference = computed<ThemePreference>({
    get: () => mode.store.value as ThemePreference,
    set: (value) => {
      mode.store.value = value
    },
  })
  const isDark = computed(() => mode.state.value === 'dark')

  function toggle() {
    preference.value = isDark.value ? 'light' : 'dark'
  }

  return { preference, isDark, toggle }
}
