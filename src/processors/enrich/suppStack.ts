import type { Notes } from '../../types/notes'

export default (notes: Notes) => {
  const supps = new Set<string>()

  // Optimization: Replaced chained .filter().forEach() with standard for-loops to eliminate closure creation and garbage collection overhead in hot path.
  // Sort keys chronologically even when non-integer date formats are passed
  const entries = Object.entries(notes).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  for (let i = 0; i < entries.length; i++) {
    const [, note] = entries[i]
    if (!note.items) {
      note.supps = [...supps.values()]
      continue
    }

    const noteItems = note.items
    const initiallyActive = new Set(supps)
    const noteSupps = new Set(supps)
    const persistentUpdates = new Map<string, boolean>()

    for (let j = 0; j < noteItems.length; j++) {
      const item = noteItems[j].trim()
      if (!item || item.includes('*')) continue

      const isTransient = /(~|\?)/.test(item)
      const prefix = item.match(/^(?:\+|-|~)+/)?.[0] ?? ''
      const isExcluded = prefix.includes('-')
      const token = item
        .replace(/^(?:\+|-|~)+/g, '')
        .replaceAll('?', '')
        .trim()
        .replace(/~+$/g, '')
        .trim()
      if (!token) continue

      if (isExcluded) {
        noteSupps.delete(token)
        if (!isTransient) {
          persistentUpdates.set(token, false)
        }
      } else {
        noteSupps.add(token)
        if (!isTransient) {
          persistentUpdates.set(token, true)
        }
      }
    }

    note.supps = [...noteSupps.values()]

    // Carry forward only entering state plus persistent (non-transient) updates
    supps.clear()
    for (const active of initiallyActive) {
      supps.add(active)
    }
    for (const [token, shouldAdd] of persistentUpdates) {
      if (shouldAdd) {
        supps.add(token)
      } else {
        supps.delete(token)
      }
    }
  }

  return notes
}
