import type { Notes } from '../../types/notes'

export default (notes: Notes) => {
  const supps = new Set<string>()

  // Optimization: Replaced chained .filter().forEach() with standard for-loops to eliminate closure creation and garbage collection overhead in hot path.
  const entries = Object.entries(notes)
  for (let i = 0; i < entries.length; i++) {
    const [, note] = entries[i]
    if (!note.items) continue

    const noteItems = note.items
    const transients: string[] = []
    const transientDeletes: string[] = []

    for (let j = 0; j < noteItems.length; j++) {
      const item = noteItems[j]
      const isTransient = /(~|\?)/.test(item)
      const isNote = /(\*)/.test(item)

      if (isNote) continue

      const strippedLeading = item.replace(/^(?:\+|~)+/, '')
      const isExcluded = strippedLeading.startsWith('-')
      const token = item.replace(/^(?:\+|-|~)+|\?+$/g, '')
      if (!token) continue
      const wasActive = supps.has(token)
      if (isTransient && !isExcluded && !wasActive) {
        if (!transients.includes(token)) transients.push(token)
      } else if (isTransient && isExcluded && wasActive) {
        if (!transientDeletes.includes(token)) transientDeletes.push(token)
      } else if (!isTransient) {
        const transientIdx = transients.indexOf(token)
        if (transientIdx !== -1) {
          transients.splice(transientIdx, 1)
        }
        const transientDelIdx = transientDeletes.indexOf(token)
        if (transientDelIdx !== -1) {
          transientDeletes.splice(transientDelIdx, 1)
        }
      }
      if (isExcluded) {
        supps.delete(token)
      } else {
        supps.add(token)
      }
    }

    note.supps = [...supps.values()]

    for (let k = 0; k < transients.length; k++) {
      supps.delete(transients[k])
    }
    for (let k = 0; k < transientDeletes.length; k++) {
      supps.add(transientDeletes[k])
    }
  }

  return notes
}
