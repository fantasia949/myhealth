export const escapeTsvCell = (value: string): string => {
  const cleaned = value.replace(/[\t\r\n]+/g, ' ')
  return /^\s*[=+\-@]/.test(cleaned) ? `'${cleaned}` : cleaned
}
