import applyTag from './tag'
import applyRange from './range'
import applyDescription from './description'
import type { Entry } from '../../types/biomarker'

const postProcessEntry = (entry: Entry, dates?: readonly string[]): Entry => {
  // Optimization: Unroll reduce loop and array allocation for better performance
  // Avoids `reduce` overhead in a hot loop processing every single entry.
  let result = applyTag(entry)
  result = applyRange(result, false, dates)
  result = applyDescription(result)
  return result
}

export default (entries: Entry[], dates?: readonly string[]): Entry[] => {
  // Optimization: Use a classic for-loop with dense array instead of .map()
  // to reduce closure overhead and avoid V8 'holey' array de-optimization.
  const len = entries.length
  const result: Entry[] = []
  for (let i = 0; i < len; i++) {
    result.push(postProcessEntry(entries[i], dates))
  }
  return result
}
