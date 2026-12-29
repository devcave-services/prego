import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { ref } from 'vue'
import { ApiError } from '@/api'

/** Submission state shared by the login and registration forms: field errors from a 422, or one general message. */
export function useAuthForm<Field extends string>() {
  const errors = ref<Partial<Record<Field, string>>>({})
  const message = ref<string | null>(null)
  const submitting = ref(false)

  async function submit(action: () => Promise<void>): Promise<boolean> {
    errors.value = {}
    message.value = null
    submitting.value = true

    try {
      await action()

      return true
    }
    catch (error) {
      if (error instanceof ApiError && error.isValidation)
        errors.value = firstMessages<Field>(error.errors)
      else
        message.value = error instanceof ApiError ? error.message : 'Algo deu errado. Tente novamente.'

      return false
    }
    finally {
      submitting.value = false
    }
  }

  return { errors, message, submitting, submit }
}

function firstMessages<Field extends string>(errors: Record<string, string[]>): Partial<Record<Field, string>> {
  return Object.fromEntries(
    Object.entries(errors).map(([field, messages]) => [field, messages[0]]),
  ) as Partial<Record<Field, string>>
}

/** Where to go after signing in: the page the guard bounced the user from, as long as it's a path inside the app... */
export function redirectTarget(route: RouteLocationNormalizedLoaded): string {
  const redirect = route.query.redirect

  return typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : '/'
}

/** The address a link in an e-mail came with, already typed for the person. */
export function emailFrom(route: RouteLocationNormalizedLoaded): string {
  return typeof route.query.email === 'string' ? route.query.email : ''
}
