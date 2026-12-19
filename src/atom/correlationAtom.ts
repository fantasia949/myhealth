import { atomWithStorage, createJSONStorage } from 'jotai/utils'

const DEFAULT_ALPHA = 0.01
const ALLOWED_ALPHAS = new Set([0.1, 0.05, 0.01, 0.005, 0.001])

const DEFAULT_ALTERNATIVE = 'two-sided' as const
type AlternativeType = 'two-sided' | 'less' | 'greater'
const ALLOWED_ALTERNATIVES = new Set<AlternativeType>(['two-sided', 'less', 'greater'])

const DEFAULT_METHOD = 'spearman' as const
type MethodType = 'spearman' | 'pearson'
const ALLOWED_METHODS = new Set<MethodType>(['spearman', 'pearson'])

function createValidatedStorage<T>(sanitize: (value: unknown) => T) {
  const baseStorage = createJSONStorage<T>()
  return {
    ...baseStorage,
    getItem: (key: string, initialValue: T) => sanitize(baseStorage.getItem(key, initialValue)),
    setItem: (key: string, newValue: T) => baseStorage.setItem(key, sanitize(newValue)),
    ...(baseStorage.subscribe
      ? {
          subscribe: (key: string, callback: (value: T) => void, initialValue: T) =>
            baseStorage.subscribe!(key, (value) => callback(sanitize(value)), initialValue),
        }
      : {}),
  }
}

const sanitizeAlpha = (value: unknown): number =>
  typeof value === 'number' && ALLOWED_ALPHAS.has(value) ? value : DEFAULT_ALPHA

const sanitizeAlternative = (value: unknown): AlternativeType =>
  typeof value === 'string' && ALLOWED_ALTERNATIVES.has(value as AlternativeType)
    ? (value as AlternativeType)
    : DEFAULT_ALTERNATIVE

const sanitizeMethod = (value: unknown): MethodType =>
  typeof value === 'string' && ALLOWED_METHODS.has(value as MethodType)
    ? (value as MethodType)
    : DEFAULT_METHOD

export const correlationAlphaAtom = atomWithStorage<number>(
  'correlationAlpha',
  DEFAULT_ALPHA,
  createValidatedStorage(sanitizeAlpha),
)
export const correlationAlternativeAtom = atomWithStorage<AlternativeType>(
  'correlationAlternative',
  DEFAULT_ALTERNATIVE,
  createValidatedStorage(sanitizeAlternative),
)
export const correlationMethodAtom = atomWithStorage<MethodType>(
  'correlationMethod',
  DEFAULT_METHOD,
  createValidatedStorage(sanitizeMethod),
)
