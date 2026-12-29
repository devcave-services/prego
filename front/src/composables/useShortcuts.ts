import { useEventListener } from '@vueuse/core'

/** Answers false to leave the key to the browser. */
export type Shortcut = (event: KeyboardEvent) => unknown

/** Where the keyboard belongs to something else. */
const TYPING = 'input, textarea, select, [contenteditable], [role="dialog"], [role="menu"], [role="listbox"]'

/** Keys of the page while the component is there, in lower case: alone (or with Shift), and with Ctrl or ⌘. */
export function useShortcuts({ plain = {}, ctrl = {} }: { plain?: Record<string, Shortcut>, ctrl?: Record<string, Shortcut> }): void {
  useEventListener('keydown', (event: KeyboardEvent) => {
    if ((event.target as HTMLElement).closest(TYPING))
      return

    const key = event.key.toLowerCase()
    if (event.ctrlKey || event.metaKey) {
      if (ctrl[key] && ctrl[key](event) !== false)
        event.preventDefault()
    }
    else if (!event.altKey) {
      plain[key]?.(event)
    }
  })
}
