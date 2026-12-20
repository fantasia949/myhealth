export function formatPValue(pValue: number | null | undefined, digits = 4): string {
  if (pValue === null || pValue === undefined || !Number.isFinite(pValue)) return 'N/A'
  const threshold = Math.pow(10, -digits)
  if (pValue < threshold) return `< ${threshold.toFixed(digits)}`
  return pValue.toFixed(digits)
}

export function formatCoeff(
  value: number | null | undefined,
  digits = 3,
  options?: { signed?: boolean },
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A'
  const prefix = options?.signed && value > 0 ? '+' : ''
  return `${prefix}${value.toFixed(digits)}`
}

export function stripTagPrefix(tag: string): string {
  return tag.replace(/^\w-/, '')
}
