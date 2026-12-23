const GIST_FILENAME_RE = /^(?:biomarker_)?(.+)_(\d{8}|\d{10}|\d{13})\.md$/
const GIST_BARE_FILENAME_RE = /^biomarker_(\d{8}|\d{10}|\d{13})\.md$/

export interface ParsedGistFilename {
  keys: string
  dateStr: string
  timestamp: number
}

export function parseGistFilename(filename: string): ParsedGistFilename | null {
  const bareMatch = filename.match(GIST_BARE_FILENAME_RE)
  const match = !bareMatch ? filename.match(GIST_FILENAME_RE) : null
  const numStr = bareMatch ? bareMatch[1] : match ? match[2] : null
  if (!numStr) return null

  let timestamp: number
  let dateStr: string
  if (numStr.length === 8) {
    const year = parseInt(numStr.substring(0, 4), 10)
    const month = parseInt(numStr.substring(4, 6), 10)
    const day = parseInt(numStr.substring(6, 8), 10)
    const date = new Date(Date.UTC(year, month - 1, day))
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null
    }
    timestamp = date.getTime()
    dateStr = `${numStr.substring(0, 4)}-${numStr.substring(4, 6)}-${numStr.substring(6, 8)}`
  } else {
    const raw = parseInt(numStr, 10)
    timestamp = numStr.length === 10 ? raw * 1000 : raw
    const date = new Date(timestamp)
    if (!Number.isFinite(date.getTime())) return null
    dateStr = `${date.toLocaleDateString()} ${date.toLocaleTimeString()}`
  }

  const keys = match ? match[1].replace(/_/g, ', ') : 'Biomarker Analysis'
  return { keys, dateStr, timestamp }
}
