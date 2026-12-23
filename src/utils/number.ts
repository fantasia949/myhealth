export const STRICT_DECIMAL_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/

/**
 * Parses a value into a finite number, returning NaN for null, undefined,
 * empty/whitespace strings, or non-numeric strings (e.g. '<0.15', '0x10').
 */
export function parseFiniteNumber(val: unknown): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : NaN
  }
  if (typeof val === 'string') {
    const trimmed = val.trim()
    if (trimmed === '' || !STRICT_DECIMAL_RE.test(trimmed)) return NaN
    const num = Number(trimmed)
    return Number.isFinite(num) ? num : NaN
  }
  return NaN
}
