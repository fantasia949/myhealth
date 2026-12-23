export function createTimeoutController(externalSignal?: AbortSignal, timeoutMs = 30_000) {
  const controller = new AbortController()
  let timedOut = false

  if (externalSignal?.aborted) {
    controller.abort()
    return {
      signal: controller.signal,
      isTimedOut: () => false,
      cleanup: () => {},
    }
  }

  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  const handleAbort = () => {
    globalThis.clearTimeout(timeoutId)
    controller.abort()
  }
  externalSignal?.addEventListener('abort', handleAbort, { once: true })

  return {
    signal: controller.signal,
    isTimedOut: () => timedOut,
    cleanup: () => {
      globalThis.clearTimeout(timeoutId)
      externalSignal?.removeEventListener('abort', handleAbort)
    },
  }
}
