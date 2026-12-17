import convertName from './convertName'
import convertUnit from './convertUnit'
import excludes from './excludes'
import type { Entry } from '../../types/biomarker'

const setup = (entry: Entry): Entry => {
  entry[3] = {}

  // console.log(convertedEntries.reduce((result,  [name, values, unit, extra]) => {
  //   let range = extra.range
  //   if (typeof range === 'string') {
  //     range = range.split('-')
  //     if (range.length === 2) {
  //       range = [parseFloat(range[0]) || range[0], parseFloat(range[1]|| range[1])]
  //     }
  //   }
  //   result[name] = range
  //   return result
  // }, {}))

  // console.log(
  //   convertedEntries.reduce((result, [name, values, unit, extra]) => {
  //     result[name] = extra.description;
  //     return result;
  //   }, {})
  // );

  return entry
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
