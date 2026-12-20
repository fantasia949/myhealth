import type { Entry, RawEntry } from '../types/biomarker'
import { normalizeBiomarkerName } from './pre/convertName'

export default (inputs: Array<RawEntry>): Entry[] => {
  // Optimization: Pre-compute a lookup Map of entries to avoid O(N) Array.find()
  // calls inside the nested entries loop. This reduces complexity from O(T*U) to O(T),
  // where T is Total Entries and U is Unique Entries.
  const map = new Map<string, Entry>()
  const len = inputs.length

  for (let index = 0; index < len; index++) {
    const info = inputs[index]
    const entries = info.entries
    for (let i = 0; i < entries.length; i++) {
      const [rawName, value, unit, extra] = entries[i]
      const name = normalizeBiomarkerName(rawName)
      const strValue = typeof value === 'number' ? String(value) : value
      let matchedEntry = map.get(name)

      if (matchedEntry) {
        matchedEntry[1][index] = strValue
        if (matchedEntry[3]?.units) {
          matchedEntry[3].units[index] = unit ?? ''
        }
        if (!matchedEntry[2] && unit) {
          matchedEntry[2] = unit
        }
      } else {
        // ⚡ Bolt Optimization: Replaced `Array.from<string>({ length: len })` with
        // `new Array<string>(len).fill(undefined as any)` to avoid closure allocation
        // and iteration overhead during pre-allocation in this hot loop.
        const values: (string | undefined)[] = new Array<string | undefined>(len).fill(undefined)
        const units = new Array<string>(len).fill('')
        values[index] = strValue
        units[index] = unit ?? ''
        matchedEntry = [name, values as string[], (unit ?? '') as string, { ...extra, units }]
        map.set(name, matchedEntry)
      }
    }
  }

  return Array.from(map.values())
}
