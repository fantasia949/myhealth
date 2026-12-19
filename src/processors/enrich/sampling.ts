import { BioMarker } from '../../types/biomarker'
import { parseFiniteNumber } from '../stats'

export default (entries: BioMarker[]): BioMarker[] => {
  for (const entry of entries) {
    const extra = entry[3]
    const values = entry[1]
    if (extra) {
      extra.getSamples = (num: number, count = 1) => {
        if (!Number.isFinite(num)) {
          return []
        }
        const windowSize = Math.floor(num)
        if (windowSize <= 1) {
          const all = values.map((v) =>
            v === null || v === undefined || v === '' ? '-' : String(v),
          )
          return count > 0 ? all.slice(-count) : all
        }
        const output: string[] = []
        for (let i = values.length - 1; i >= 0; i = i - windowSize) {
          let actualNum = 0
          let sum = 0
          for (let j = 0; j < windowSize; j++) {
            const idx = i - j
            if (idx < 0) break
            const parsed = parseFiniteNumber(values[idx])
            if (!Number.isNaN(parsed)) {
              sum += parsed
              actualNum++
            }
          }

          // ⚡ Bolt Optimization: Replace O(N^2) .unshift() with O(1) .push()
          // Calling .unshift() inside a loop forces V8 to shift all existing elements
          // in the array on every iteration. Pushing and reversing at the end is O(N).
          output.push(actualNum > 0 ? (sum / actualNum).toFixed(2) : '-')

          if (count > 0 && output.length >= count) {
            break
          }
        }
        return output.reverse()
      }
    }
  }

  return entries
}
