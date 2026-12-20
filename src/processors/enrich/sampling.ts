import { BioMarker } from '../../types/biomarker'
import { parseFiniteNumber } from '../stats'

export default (entries: BioMarker[]): BioMarker[] => {
  for (const entry of entries) {
    const extra = entry[3]
    const values = entry[1]
    if (extra) {
      extra.getSamples = (
        num: number,
        count = 1,
        sourceValues?: (string | number | null | undefined)[],
      ) => {
        if (!Number.isFinite(num)) {
          return []
        }
        const targetValues = sourceValues ?? values
        const windowSize = Math.floor(num)
        if (windowSize <= 0) {
          return []
        }
        const maxCount = Number.isFinite(count) ? Math.floor(count) : 0
        if (windowSize === 1) {
          const all = targetValues.map((v) => {
            if (v === null || v === undefined) return '-'
            const str = String(v)
            return str.trim() === '' ? '-' : str
          })
          return maxCount > 0 ? all.slice(-maxCount) : all
        }
        const output: string[] = []
        for (let i = targetValues.length - 1; i >= 0; i = i - windowSize) {
          let actualNum = 0
          let sum = 0
          for (let j = 0; j < windowSize; j++) {
            const idx = i - j
            if (idx < 0) break
            const parsed = parseFiniteNumber(targetValues[idx])
            if (!Number.isNaN(parsed)) {
              sum += parsed
              actualNum++
            }
          }

          // ⚡ Bolt Optimization: Replace O(N^2) .unshift() with O(1) .push()
          // Calling .unshift() inside a loop forces V8 to shift all existing elements
          // in the array on every iteration. Pushing and reversing at the end is O(N).
          output.push(actualNum > 0 ? (sum / actualNum).toFixed(2) : '-')

          if (maxCount > 0 && output.length >= maxCount) {
            break
          }
        }
        return output.reverse()
      }
    }
  }

  return entries
}
