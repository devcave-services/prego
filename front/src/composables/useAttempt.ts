import { ref } from 'vue'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api'

/**
 * Something the user asks of the API. `busy` while it runs; when it fails, a
 * toast says what didn't happen and why; a text returned by the action is the
 * good news. Answers whether it worked.
 */
export function useAttempt() {
  const busy = ref(false)

  async function attempt(failure: string, action: () => Promise<string | void>): Promise<boolean> {
    busy.value = true
    try {
      const done = await action()
      if (done)
        toast.success(done)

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

  return { busy, attempt }
}
