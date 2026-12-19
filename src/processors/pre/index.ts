import convertName from './convertName'
import convertUnit from './convertUnit'
import excludes from './excludes'
import type { Entry } from '../../types/biomarker'

const setup = (entry: Entry): Entry => {
  return [entry[0], entry[1], entry[2], { ...entry[3] }]
}

const preProcessEntry = (entry: Entry): Entry | null => {
  if (excludes.includes(entry[0])) {
    return null
  }
  const result = convertName(setup(entry))
  if (excludes.includes(result[0])) {
    return null
  }
  return convertUnit(result)
}

export default (entries: Entry[]): Entry[] => {
  const result: Entry[] = []
  const len = entries.length
  for (let i = 0; i < len; i++) {
    const processed = preProcessEntry(entries[i])
    if (processed !== null) {
      result.push(processed)
    }
  }
  return result
}
