import { STRICT_DECIMAL_RE } from './number'

export function formatPValue(pValue: number | null | undefined, digits = 4): string {
  if (
    pValue === null ||
    pValue === undefined ||
    !Number.isFinite(pValue) ||
    pValue < 0 ||
    pValue > 1
  ) {
    return 'N/A'
  }
  const safeDigits = Number.isInteger(digits) && digits >= 0 && digits <= 20 ? digits : 4
  const threshold = Math.pow(10, -safeDigits)
  if (pValue < threshold) return `< ${threshold.toFixed(safeDigits)}`
  return pValue.toFixed(safeDigits)
}

export function formatCoeff(
  value: number | null | undefined,
  digits = 3,
  options?: { signed?: boolean },
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A'
  const rounded = value.toFixed(digits)
  if (Number(rounded) === 0) return rounded.replace(/^-/, '')
  const prefix = options?.signed && value > 0 ? '+' : ''
  return `${prefix}${rounded}`
}

export function stripTagPrefix(tag: string): string {
  return tag.replace(/^\w-/, '')
}

function parseStrictFinite(raw: string): number | undefined {
  const trimmed = raw.trim()
  if (!STRICT_DECIMAL_RE.test(trimmed)) return undefined
  const num = Number(trimmed)
  return Number.isFinite(num) ? num : undefined
}

export function parseRangeString(rangeStr: string | undefined): {
  min: number | undefined
  max: number | undefined
} {
  if (!rangeStr) return { min: undefined, max: undefined }
  const trimmed = rangeStr.trim()
  let min: number | undefined
  let max: number | undefined
  if (trimmed.includes(' - ')) {
    const parts = trimmed.split(' - ')
    if (parts.length === 2) {
      min = parseStrictFinite(parts[0])
      max = parseStrictFinite(parts[1])
    }
  } else if (trimmed.startsWith('>=')) {
    min = parseStrictFinite(trimmed.slice(2))
  } else if (trimmed.startsWith('<=')) {
    max = parseStrictFinite(trimmed.slice(2))
  } else if (trimmed.startsWith('>')) {
    min = parseStrictFinite(trimmed.slice(1))
  } else if (trimmed.startsWith('<')) {
    max = parseStrictFinite(trimmed.slice(1))
  }
  return { min, max }
}

export function selectTopK<T>(items: readonly T[], k: number, scoreOf: (item: T) => number): T[] {
  if (k <= 0 || items.length === 0) return []
  const top: T[] = []
  const topScores: number[] = []
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    const score = scoreOf(item)
    if (!Number.isFinite(score)) continue
    let insertIdx = top.length
    for (let j = 0; j < top.length; j++) {
      if (score > topScores[j]) {
        insertIdx = j
        break
      }
    }
    if (insertIdx < k) {
      top.splice(insertIdx, 0, item)
      topScores.splice(insertIdx, 0, score)
      if (top.length > k) {
        top.pop()
        topScores.pop()
      }
    }
  }
  return top
}
