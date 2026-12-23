import { STRICT_DECIMAL_RE } from './number'

export const escapeTsvCell = (value: string): string => {
  const cleaned = value.replace(/[\t\r\n]+/g, ' ')
  if (/^\s*[=+\-@]/.test(cleaned) && !STRICT_DECIMAL_RE.test(cleaned.trim())) {
    return `'${cleaned}`
  }
  return cleaned
}
