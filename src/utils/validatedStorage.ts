import { createJSONStorage } from 'jotai/utils'

export function createValidatedStorage<T>(sanitize: (value: unknown) => T) {
  const baseStorage = createJSONStorage<T>()
  const baseSubscribe = baseStorage.subscribe
  return {
    ...baseStorage,
    getItem: (key: string, initialValue: T) => {
      try {
        return sanitize(baseStorage.getItem(key, initialValue))
      } catch {
        return initialValue
      }
    },
    setItem: (key: string, newValue: T) => {
      try {
        baseStorage.setItem(key, sanitize(newValue))
      } catch {
        // Ignore QuotaExceededError / SecurityError in restricted environments
      }
    },
    removeItem: (key: string) => {
      try {
        baseStorage.removeItem(key)
      } catch {
        // Ignore storage removal errors in restricted environments
      }
    },
    ...(baseSubscribe
      ? {
          subscribe: (key: string, callback: (value: T) => void, initialValue: T) => {
            try {
              return baseSubscribe(key, (value) => callback(sanitize(value)), initialValue)
            } catch {
              return () => {}
            }
          },
        }
      : {}),
  }
}
