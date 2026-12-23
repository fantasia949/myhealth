import { atom } from 'jotai'
import { atomWithStorage } from 'jotai/utils'
import { nonInferredDataAtom, rankedDataMapAtom } from './dataAtom'
import {
  extractPairedFromParsed,
  filterCorrelationEligible,
  parseBiomarkerNumericSeries,
} from '../processors/correlationHelpers'
import {
  calculatePearsonValue,
  calculateSpearmanValue,
  type PAdjustMethod,
} from '../processors/stats'
import { createValidatedStorage } from '../utils/validatedStorage'

const DEFAULT_ALPHA = 0.01
export const ALLOWED_ALPHA_VALUES = [0.1, 0.05, 0.01, 0.005, 0.001] as const
const ALLOWED_ALPHAS = new Set<number>(ALLOWED_ALPHA_VALUES)

const DEFAULT_ALTERNATIVE = 'two-sided' as const
export type AlternativeType = 'two-sided' | 'less' | 'greater'
export const ALLOWED_ALTERNATIVE_VALUES: readonly AlternativeType[] = [
  'two-sided',
  'less',
  'greater',
]
const ALLOWED_ALTERNATIVES = new Set<AlternativeType>(ALLOWED_ALTERNATIVE_VALUES)

const DEFAULT_METHOD = 'spearman' as const
export type MethodType = 'spearman' | 'pearson'
export const ALLOWED_METHOD_VALUES: readonly MethodType[] = ['spearman', 'pearson']
const ALLOWED_METHODS = new Set<MethodType>(ALLOWED_METHOD_VALUES)

// Multiple-testing correction applied across each correlation "family" (all pairs shown in a view).
const DEFAULT_ADJUSTMENT = 'fdr' as const
export type AdjustmentType = PAdjustMethod
export const ALLOWED_ADJUSTMENT_VALUES: readonly AdjustmentType[] = ['fdr', 'none']
const ALLOWED_ADJUSTMENTS = new Set<AdjustmentType>(ALLOWED_ADJUSTMENT_VALUES)

const sanitizeAlpha = (value: unknown): number =>
  typeof value === 'number' && ALLOWED_ALPHAS.has(value) ? value : DEFAULT_ALPHA

const sanitizeAlternative = (value: unknown): AlternativeType =>
  typeof value === 'string' && ALLOWED_ALTERNATIVES.has(value as AlternativeType)
    ? (value as AlternativeType)
    : DEFAULT_ALTERNATIVE

const sanitizeMethod = (value: unknown): MethodType =>
  typeof value === 'string' && ALLOWED_METHODS.has(value as MethodType)
    ? (value as MethodType)
    : DEFAULT_METHOD

export const correlationAlphaAtom = atomWithStorage<number>(
  'correlationAlpha',
  DEFAULT_ALPHA,
  createValidatedStorage(sanitizeAlpha),
)
export const correlationAlternativeAtom = atomWithStorage<AlternativeType>(
  'correlationAlternative',
  DEFAULT_ALTERNATIVE,
  createValidatedStorage(sanitizeAlternative),
)
export const correlationMethodAtom = atomWithStorage<MethodType>(
  'correlationMethod',
  DEFAULT_METHOD,
  createValidatedStorage(sanitizeMethod),
)

const sanitizeAdjustment = (value: unknown): AdjustmentType =>
  typeof value === 'string' && ALLOWED_ADJUSTMENTS.has(value as AdjustmentType)
    ? (value as AdjustmentType)
    : DEFAULT_ADJUSTMENT

export const correlationAdjustmentAtom = atomWithStorage<AdjustmentType>(
  'correlationAdjustment',
  DEFAULT_ADJUSTMENT,
  createValidatedStorage(sanitizeAdjustment),
)

export interface KeystoneCentralityPoint {
  name: string
  centrality: number
  oorFrequency: number
}

// Cached across target switches since centrality depends only on dataset + method
export const keystoneCentralityAtom = atom((get): KeystoneCentralityPoint[] => {
  const data = get(nonInferredDataAtom)
  const method = get(correlationMethodAtom)
  if (!Array.isArray(data) || data.length === 0) return []

  const validData = filterCorrelationEligible(data)
  const n = validData.length
  if (n < 2) return []

  const parsedSeries = validData.map(parseBiomarkerNumericSeries)
  const hasRangeFlags = new Int8Array(n)
  const validCounts = new Int32Array(n)
  let maxLen = 0
  for (let i = 0; i < n; i++) {
    if (validData[i][3].range) hasRangeFlags[i] = 1
    const mask = parsedSeries[i].validMask
    let cnt = 0
    for (let k = 0; k < mask.length; k++) cnt += mask[k]
    validCounts[i] = cnt
    const len = parsedSeries[i].values.length
    if (len > maxLen) maxLen = len
  }

  const rankedMap = method === 'spearman' ? get(rankedDataMapAtom) : null
  const xPair = new Float64Array(maxLen)
  const yPair = new Float64Array(maxLen)
  const sumAbsCorrArr = new Float64Array(n)
  const validCorrCountArr = new Int32Array(n)

  for (let i = 0; i < n; i++) {
    if (validCounts[i] < 4) continue
    const sourceSeries = parsedSeries[i]
    const sourceHasRange = hasRangeFlags[i] === 1
    const sourceLen = sourceSeries.values.length
    const sourceComplete = validCounts[i] === sourceLen
    const sourceRanked = rankedMap ? rankedMap.get(validData[i][0]) : undefined
    for (let j = i + 1; j < n; j++) {
      if (validCounts[j] < 4) continue
      const targetHasRange = hasRangeFlags[j] === 1
      // Skip pairs where neither biomarker is ranged (neither needs a centrality score)
      if (!sourceHasRange && !targetHasRange) continue

      const targetSeries = parsedSeries[j]
      const targetLen = targetSeries.values.length
      const targetComplete = validCounts[j] === targetLen
      const count = extractPairedFromParsed(sourceSeries, targetSeries, xPair, yPair)
      if (count < 4) continue

      let xMin = Infinity
      let xMax = -Infinity
      let yMin = Infinity
      let yMax = -Infinity
      for (let k = 0; k < count; k++) {
        const sx = xPair[k]
        const ty = yPair[k]
        if (sx < xMin) xMin = sx
        if (sx > xMax) xMax = sx
        if (ty < yMin) yMin = ty
        if (ty > yMax) yMax = ty
      }
      if (!(xMax > xMin && yMax > yMin)) continue

      let coeff: number
      if (method === 'pearson') {
        coeff = calculatePearsonValue(xPair.subarray(0, count), yPair.subarray(0, count))
      } else if (
        sourceComplete &&
        targetComplete &&
        sourceLen === targetLen &&
        sourceRanked &&
        sourceRanked.length === count
      ) {
        const targetRanked = rankedMap!.get(validData[j][0])
        coeff =
          targetRanked && targetRanked.length === count
            ? calculatePearsonValue(sourceRanked, targetRanked)
            : calculateSpearmanValue(xPair.subarray(0, count), yPair.subarray(0, count))
      } else {
        coeff = calculateSpearmanValue(xPair.subarray(0, count), yPair.subarray(0, count))
      }
      const absCorr = Math.abs(coeff)
      if (Number.isFinite(absCorr)) {
        if (sourceHasRange) {
          sumAbsCorrArr[i] += absCorr
          validCorrCountArr[i]++
        }
        if (targetHasRange) {
          sumAbsCorrArr[j] += absCorr
          validCorrCountArr[j]++
        }
      }
    }
  }

  const results: KeystoneCentralityPoint[] = []
  for (let i = 0; i < n; i++) {
    if (!hasRangeFlags[i]) continue
    const validCorrelations = validCorrCountArr[i]
    if (validCorrelations === 0) continue

    const sourceItem = validData[i]
    const optimality = sourceItem[3].optimality
    const validMask = parsedSeries[i].validMask
    let totalValidOOR = 0
    let oorCount = 0

    if (optimality && optimality.length > 0) {
      const limit = Math.min(validMask.length, optimality.length)
      for (let k = 0; k < limit; k++) {
        if (!validMask[k]) continue
        totalValidOOR++
        if (optimality[k]) {
          oorCount++
        }
      }
    }

    if (totalValidOOR < 4) continue

    results.push({
      name: sourceItem[0],
      centrality: sumAbsCorrArr[i] / validCorrelations,
      oorFrequency: (oorCount / totalValidOOR) * 100,
    })
  }

  return results
})
