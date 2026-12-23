import { CORRELATION_EXCLUDED_BIOMARKERS } from '../config/correlations'
import type { BioMarker } from '../types/biomarker'
import { parseFiniteNumber } from './stats'

export interface ParsedBiomarkerSeries {
  name: string
  values: Float64Array
  validMask: Int8Array
}

export function filterCorrelationEligible(data: BioMarker[]): BioMarker[] {
  const result: BioMarker[] = []
  const seen = new Set<string>()
  for (let i = 0; i < data.length; i++) {
    const entry = data[i]
    const name = entry[0]
    if (seen.has(name) || CORRELATION_EXCLUDED_BIOMARKERS.includes(name)) continue
    seen.add(name)
    result.push(entry)
  }
  return result
}

export function parseBiomarkerNumericSeries(entry: BioMarker): ParsedBiomarkerSeries {
  const rawValues = entry[1]
  const inferredIndices = entry[3]?.inferredIndices
  const len = rawValues.length
  const values = new Float64Array(len)
  const validMask = new Int8Array(len)
  values.fill(NaN)

  for (let i = 0; i < len; i++) {
    if (inferredIndices?.[i]) continue
    const num = parseFiniteNumber(rawValues[i])
    if (!Number.isNaN(num)) {
      values[i] = num
      validMask[i] = 1
    }
  }
  return { name: entry[0], values, validMask }
}

export function extractPairedValues(
  source: BioMarker,
  target: BioMarker,
  xOut: Float64Array,
  yOut: Float64Array,
  startIndex = 0,
  endIndex?: number,
): number {
  const sVals = source[1]
  const tVals = target[1]
  const sInf = source[3]?.inferredIndices
  const tInf = target[3]?.inferredIndices
  const maxLen = Math.min(sVals.length, tVals.length)
  const end = endIndex === undefined ? maxLen - 1 : Math.min(maxLen - 1, endIndex)
  let count = 0

  for (let i = Math.max(0, startIndex); i <= end; i++) {
    if (sInf?.[i] || tInf?.[i]) continue
    const x = parseFiniteNumber(sVals[i])
    const y = parseFiniteNumber(tVals[i])
    if (!Number.isNaN(x) && !Number.isNaN(y)) {
      xOut[count] = x
      yOut[count] = y
      count++
    }
  }
  return count
}

export function extractPairedFromParsed(
  source: ParsedBiomarkerSeries,
  target: ParsedBiomarkerSeries,
  xOut: Float64Array,
  yOut: Float64Array,
  startIndex = 0,
  endIndex?: number,
): number {
  const maxLen = Math.min(source.values.length, target.values.length)
  const end = endIndex === undefined ? maxLen - 1 : Math.min(maxLen - 1, endIndex)
  let count = 0
  for (let i = Math.max(0, startIndex); i <= end; i++) {
    if (source.validMask[i] && target.validMask[i]) {
      xOut[count] = source.values[i]
      yOut[count] = target.values[i]
      count++
    }
  }
  return count
}
