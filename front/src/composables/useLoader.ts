import { computed, ref, shallowRef } from 'vue'
import { ApiError } from '@/api'

export type LoaderState = 'loading' | 'ready' | 'error'

/** Runs the loads a page needs (stores, settings) and exposes their combined state for `LoadGate`. */
export function useLoader(...loads: Array<() => Promise<unknown>>) {
  const state = ref<LoaderState>('loading')
  const error = shallowRef<ApiError | null>(null)

  async function run() {
    state.value = 'loading'
    error.value = null
    try {
      await Promise.all(loads.map(load => load()))
      state.value = 'ready'
    }
    catch (e) {
      error.value = ApiError.from(e)
      state.value = 'error'
    }
  }

  void run()

  return { state, error, retry: run, ready: computed(() => state.value === 'ready') }
}

export type Loader = ReturnType<typeof useLoader>
