import { getEpochForDate, hasAssayEpochs, isIncompatibleRawScale } from '../config/assayEpochs'
import { standardizeRanksWithinEra, zScoreWithinEra } from './normalization'
import {
  adjustPValuesBH,
  calculatePearson,
  calculateSpearman,
  parseFiniteNumber,
  studentT_twoSidedTail,
} from './stats'

export type EraCorrelationMethod = 'spearman' | 'pearson'
export type EraAdjustedStrategy = 'within-era-rank-z' | 'within-era-z' | 'single-era'

export interface CorrelationStatsSummary {
  r: number
  statistic: number
  pValue: number
  n: number
}

export interface EraStratumResult extends CorrelationStatsSummary {
  epochId: string
  rTimeX: number
  rTimeY: number
  timeTrendConfounded: boolean
}

export interface EraAwarePairResult {
  a: string
  b: string
  method: EraCorrelationMethod
  adjustmentStrategy: EraAdjustedStrategy
  isMultiEra: boolean
  rawScaleBlocked: boolean
  /** Raw pooled result across all overlapping observations; ALWAYS null when rawScaleBlocked is true. */
  rawPooled: CorrelationStatsSummary | null
  /** Within-era stratified correlations for each joint epoch with n_k >= minSamples. */
  strata: EraStratumResult[]
  /** Primary correlation result: standard single-era correlation or era-adjusted pooled correlation. */
  adjusted: CorrelationStatsSummary
  /** Flagged true when |r_raw - r_adj| >= 0.25 or raw and adjusted have opposite signs. */
  confoundedByEraShift: boolean
  /** Flagged true when both X and Y correlate strongly with time within era (|r_time| >= 0.6). */
  timeTrendConfounded: boolean
  /** Flagged true when raw pooled X and Y both correlate strongly with time across the full timeline (never set when rawScaleBlocked). */
  pooledTimeTrendConfounded: boolean
  rTimeX: number
  rTimeY: number
  rTimeRawX: number | null
  rTimeRawY: number | null
  /** Active BH-FDR q-value (populated by computeEraAwarePairwiseMatrix). */
  qValue: number
  /** Human-readable method/era badge label. */
  eraSummary: string
}

export interface EraAwareCorrelationOptions {
  method?: EraCorrelationMethod
  alternative?: 'two-sided' | 'less' | 'greater'
  alpha?: number
  minSamples?: number
  startIndex?: number
  endIndex?: number
  inferredIndicesA?: readonly boolean[]
  inferredIndicesB?: readonly boolean[]
}

export const ERA_SHIFT_DELTA_THRESHOLD = 0.25
export const TIME_TREND_CONFOUND_THRESHOLD = 0.6

// Helper: exact Student-t p-value using adjusted degrees of freedom df = max(1, N - 2*K).
// Reuses calculatePearson's p-value when K === 1; for K > 1 we adjust t-stat via df = N - 2*K.
function computeAdjustedPearsonP(
  x: Float64Array,
  y: Float64Array,
  n: number,
  numEras: number,
  alternative: 'two-sided' | 'less' | 'greater',
  alpha: number,
): CorrelationStatsSummary {
  const base = calculatePearson(x.subarray(0, n), y.subarray(0, n), { alpha, alternative })
  if (numEras <= 1 || !Number.isFinite(base.pcorr)) {
    return {
      r: base.pcorr,
      statistic: base.statistic,
      pValue: base.pValue,
      n,
    }
  }

  // Degrees of freedom adjusted for 2 estimated era centering parameters per additional era
  const adjDf = n - 2 * numEras
  if (adjDf <= 0 || base.pcorr === 1 || base.pcorr === -1 || base.pcorr === 0) {
    return {
      r: base.pcorr,
      statistic: base.statistic,
      pValue: adjDf <= 0 ? 1 : base.pValue,
      n,
    }
  }

  const t = base.pcorr * Math.sqrt(adjDf / (1 - base.pcorr * base.pcorr))
  const twoSidedP = studentT_twoSidedTail(Math.abs(t), adjDf)
  let pValue = twoSidedP
  if (alternative === 'less') {
    pValue = t <= 0 ? 0.5 * twoSidedP : 1 - 0.5 * twoSidedP
  } else if (alternative === 'greater') {
    pValue = t >= 0 ? 0.5 * twoSidedP : 1 - 0.5 * twoSidedP
  }

  return {
    r: base.pcorr,
    statistic: t,
    pValue,
    n,
  }
}

function hasVariance(arr: ArrayLike<number>, len: number): boolean {
  if (len < 2) return false
  const first = arr[0]
  for (let i = 1; i < len; i++) {
    if (arr[i] !== first) return true
  }
  return false
}

function resolveJointEpoch(nameA: string, nameB: string, date: string): string {
  const eA = getEpochForDate(nameA, date)
  const eB = getEpochForDate(nameB, date)
  if (eA && eB) return eA === eB ? eA : `${eA}|${eB}`
  return eA ?? eB ?? 'all'
}

/**
 * Computes era-aware correlation between biomarker pair (A, B).
 *
 * Rules:
 * - Single-era pairs use standard Spearman (or Pearson when requested).
 * - Multi-era pairs (at least one biomarker has CBC assay epochs):
 *   - Layer A: stratified within-era correlations for every epoch with `n_k >= minSamples`.
 *   - Layer B: era-adjusted pooled correlation using within-era standardized rank residuals
 *     (`within-era-rank-z`, default for Spearman) or within-era z-scores (`within-era-z`, Pearson).
 *   - Raw pooled correlation is strictly blocked (`rawPooled: null`, `rawScaleBlocked: true`)
 *     whenever either biomarker has `incompatibleRawScale: true` (e.g. PDW) across >1 era.
 * - Flags `confoundedByEraShift` if `|r_raw - r_adj| >= 0.25` or sign flips.
 * - Flags `timeTrendConfounded` if both X and Y correlate strongly with time (`|r_time| >= 0.6`).
 */
export function computeEraAwarePairCorrelation(
  nameA: string,
  valuesA: ArrayLike<number | string | null | undefined>,
  nameB: string,
  valuesB: ArrayLike<number | string | null | undefined>,
  dates: readonly string[],
  options: EraAwareCorrelationOptions = {},
): EraAwarePairResult | null {
  const method = options.method ?? 'spearman'
  const alternative = options.alternative ?? 'two-sided'
  const alpha = options.alpha ?? 0.05
  const minSamples = options.minSamples ?? 6
  const maxLen = Math.min(valuesA.length, valuesB.length, dates.length)
  const start = Math.max(0, options.startIndex ?? 0)
  const end = options.endIndex === undefined ? maxLen - 1 : Math.min(maxLen - 1, options.endIndex)
  const infA = options.inferredIndicesA
  const infB = options.inferredIndicesB

  const pairHasEpochs = hasAssayEpochs(nameA) || hasAssayEpochs(nameB)
  const pairIncompatible = isIncompatibleRawScale(nameA) || isIncompatibleRawScale(nameB)

  const xAll: number[] = []
  const yAll: number[] = []
  const tAll: number[] = []
  const epochs: string[] = []
  const epochBuckets = new Map<string, { x: number[]; y: number[]; t: number[] }>()

  for (let i = start; i <= end; i++) {
    if (infA?.[i] || infB?.[i]) continue
    const x = parseFiniteNumber(valuesA[i])
    const y = parseFiniteNumber(valuesB[i])
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue
    const epochId = pairHasEpochs ? resolveJointEpoch(nameA, nameB, dates[i]) : 'all'
    xAll.push(x)
    yAll.push(y)
    tAll.push(i)
    epochs.push(epochId)

    let bucket = epochBuckets.get(epochId)
    if (!bucket) {
      bucket = { x: [], y: [], t: [] }
      epochBuckets.set(epochId, bucket)
    }
    bucket.x.push(x)
    bucket.y.push(y)
    bucket.t.push(i)
  }

  const totalN = xAll.length
  if (totalN < minSamples) return null

  const uniqueEpochs = Array.from(epochBuckets.keys()).sort()
  const isMultiEra = pairHasEpochs && uniqueEpochs.length > 1
  const rawScaleBlocked = pairIncompatible && isMultiEra

  const statOpts = { alpha, alternative }

  // Layer A: Within-era stratified correlations (each epoch with n_k >= minSamples)
  const strata: EraStratumResult[] = []
  if (pairHasEpochs) {
    for (let i = 0; i < uniqueEpochs.length; i++) {
      const epochId = uniqueEpochs[i]
      const bucket = epochBuckets.get(epochId)!
      const nk = bucket.x.length
      if (nk < minSamples) continue
      if (!hasVariance(bucket.x, nk) || !hasVariance(bucket.y, nk)) continue
      const res =
        method === 'pearson'
          ? calculatePearson(bucket.x, bucket.y, statOpts)
          : calculateSpearman(bucket.x, bucket.y, statOpts)
      if (!Number.isFinite(res.pcorr) || !Number.isFinite(res.pValue)) continue
      const sTimeX = hasVariance(bucket.t, nk)
        ? calculateSpearman(bucket.x, bucket.t, statOpts).pcorr
        : 0
      const sTimeY = hasVariance(bucket.t, nk)
        ? calculateSpearman(bucket.y, bucket.t, statOpts).pcorr
        : 0
      strata.push({
        epochId,
        r: res.pcorr,
        statistic: res.statistic,
        pValue: res.pValue,
        n: nk,
        rTimeX: Number.isFinite(sTimeX) ? sTimeX : 0,
        rTimeY: Number.isFinite(sTimeY) ? sTimeY : 0,
        timeTrendConfounded:
          Math.abs(sTimeX) >= TIME_TREND_CONFOUND_THRESHOLD &&
          Math.abs(sTimeY) >= TIME_TREND_CONFOUND_THRESHOLD,
      })
    }
  }

  // Raw pooled correlation (strictly suppressed for incompatible raw scales across eras)
  let rawPooled: CorrelationStatsSummary | null = null
  let rTimeRawX: number | null = null
  let rTimeRawY: number | null = null
  if (!rawScaleBlocked && hasVariance(xAll, totalN) && hasVariance(yAll, totalN)) {
    const res =
      method === 'pearson'
        ? calculatePearson(xAll, yAll, statOpts)
        : calculateSpearman(xAll, yAll, statOpts)
    if (Number.isFinite(res.pcorr) && Number.isFinite(res.pValue)) {
      rawPooled = {
        r: res.pcorr,
        statistic: res.statistic,
        pValue: res.pValue,
        n: totalN,
      }
    }
    if (hasVariance(tAll, totalN)) {
      const rx = calculateSpearman(xAll, tAll, statOpts).pcorr
      const ry = calculateSpearman(yAll, tAll, statOpts).pcorr
      rTimeRawX = Number.isFinite(rx) ? rx : 0
      rTimeRawY = Number.isFinite(ry) ? ry : 0
    }
  }

  // Layer B: Primary correlation (single-era standard OR within-era standardized residuals)
  let adjusted: CorrelationStatsSummary | null = null
  let adjustmentStrategy: EraAdjustedStrategy = 'single-era'
  let rTimeX = 0
  let rTimeY = 0

  if (!isMultiEra) {
    adjustmentStrategy = 'single-era'
    if (rawPooled) {
      adjusted = rawPooled
    } else if (hasVariance(xAll, totalN) && hasVariance(yAll, totalN)) {
      const res =
        method === 'pearson'
          ? calculatePearson(xAll, yAll, statOpts)
          : calculateSpearman(xAll, yAll, statOpts)
      if (Number.isFinite(res.pcorr) && Number.isFinite(res.pValue)) {
        adjusted = { r: res.pcorr, statistic: res.statistic, pValue: res.pValue, n: totalN }
      }
    }
    if (hasVariance(tAll, totalN)) {
      if (hasVariance(xAll, totalN)) {
        rTimeX = calculateSpearman(xAll, tAll, statOpts).pcorr
      }
      if (hasVariance(yAll, totalN)) {
        rTimeY = calculateSpearman(yAll, tAll, statOpts).pcorr
      }
    }
  } else {
    adjustmentStrategy = method === 'pearson' ? 'within-era-z' : 'within-era-rank-z'
    const normX =
      method === 'pearson'
        ? zScoreWithinEra(xAll, epochs, 2)
        : standardizeRanksWithinEra(xAll, epochs, 2)
    const normY =
      method === 'pearson'
        ? zScoreWithinEra(yAll, epochs, 2)
        : standardizeRanksWithinEra(yAll, epochs, 2)
    const normT = standardizeRanksWithinEra(tAll, epochs, 2)

    const px = new Float64Array(totalN)
    const py = new Float64Array(totalN)
    const pt = new Float64Array(totalN)
    const activeEpochs = new Set<string>()
    let pooledCount = 0

    for (let i = 0; i < totalN; i++) {
      const zx = normX[i]
      const zy = normY[i]
      if (!Number.isFinite(zx) || !Number.isFinite(zy)) continue
      px[pooledCount] = zx
      py[pooledCount] = zy
      pt[pooledCount] = Number.isFinite(normT[i]) ? normT[i] : 0
      activeEpochs.add(epochs[i])
      pooledCount++
    }

    if (pooledCount >= minSamples && hasVariance(px, pooledCount) && hasVariance(py, pooledCount)) {
      adjusted = computeAdjustedPearsonP(px, py, pooledCount, activeEpochs.size, alternative, alpha)
      if (hasVariance(pt, pooledCount)) {
        rTimeX = calculatePearson(
          px.subarray(0, pooledCount),
          pt.subarray(0, pooledCount),
          statOpts,
        ).pcorr
        rTimeY = calculatePearson(
          py.subarray(0, pooledCount),
          pt.subarray(0, pooledCount),
          statOpts,
        ).pcorr
      }
    }
  }

  if (!adjusted || !Number.isFinite(adjusted.r) || !Number.isFinite(adjusted.pValue)) {
    return null
  }

  const signFlip =
    rawPooled !== null &&
    ((rawPooled.r > 0 && adjusted.r < 0) || (rawPooled.r < 0 && adjusted.r > 0))
  const confoundedByEraShift =
    rawPooled !== null &&
    (Math.abs(rawPooled.r - adjusted.r) >= ERA_SHIFT_DELTA_THRESHOLD || signFlip)
  const timeTrendConfounded =
    Math.abs(rTimeX) >= TIME_TREND_CONFOUND_THRESHOLD &&
    Math.abs(rTimeY) >= TIME_TREND_CONFOUND_THRESHOLD
  const pooledTimeTrendConfounded =
    rTimeRawX !== null &&
    rTimeRawY !== null &&
    Math.abs(rTimeRawX) >= TIME_TREND_CONFOUND_THRESHOLD &&
    Math.abs(rTimeRawY) >= TIME_TREND_CONFOUND_THRESHOLD

  let eraSummary = 'All draws'
  if (isMultiEra) {
    eraSummary = `Era-adj (${uniqueEpochs.join(', ')})`
  } else if (pairHasEpochs && uniqueEpochs.length === 1 && uniqueEpochs[0] !== 'all') {
    eraSummary = uniqueEpochs[0]
  }

  return {
    a: nameA,
    b: nameB,
    method,
    adjustmentStrategy,
    isMultiEra,
    rawScaleBlocked,
    rawPooled,
    strata,
    adjusted,
    confoundedByEraShift,
    timeTrendConfounded,
    pooledTimeTrendConfounded,
    rTimeX: Number.isFinite(rTimeX) ? rTimeX : 0,
    rTimeY: Number.isFinite(rTimeY) ? rTimeY : 0,
    rTimeRawX,
    rTimeRawY,
    qValue: adjusted.pValue,
    eraSummary,
  }
}

export interface EraAwareSeriesInput {
  name: string
  values: ArrayLike<number | string | null | undefined>
  inferredIndices?: readonly boolean[]
}

/**
 * Computes era-aware pairwise correlations across a set of biomarkers and applies
 * Benjamini-Hochberg FDR correction across the entire tested pair family.
 */
export function computeEraAwarePairwiseMatrix(
  items: readonly EraAwareSeriesInput[],
  dates: readonly string[],
  options: EraAwareCorrelationOptions & {
    skipPair?: (nameA: string, nameB: string) => boolean
  } = {},
): EraAwarePairResult[] {
  const results: EraAwarePairResult[] = []
  const skipPair = options.skipPair

  for (let i = 0; i < items.length; i++) {
    const a = items[i]
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j]
      if (skipPair && skipPair(a.name, b.name)) continue
      const res = computeEraAwarePairCorrelation(a.name, a.values, b.name, b.values, dates, {
        ...options,
        inferredIndicesA: a.inferredIndices,
        inferredIndicesB: b.inferredIndices,
      })
      if (res) results.push(res)
    }
  }

  if (results.length > 0) {
    const pVals = new Float64Array(results.length)
    for (let i = 0; i < results.length; i++) pVals[i] = results[i].adjusted.pValue
    const qVals = adjustPValuesBH(pVals)
    for (let i = 0; i < results.length; i++) {
      results[i].qValue = qVals[i]
    }
  }

  results.sort((p1, p2) => {
    if (p1.qValue !== p2.qValue) return p1.qValue - p2.qValue
    if (p1.adjusted.pValue !== p2.adjusted.pValue) return p1.adjusted.pValue - p2.adjusted.pValue
    const absDiff = Math.abs(p2.adjusted.r) - Math.abs(p1.adjusted.r)
    if (absDiff !== 0) return absDiff
    const nameDiff = p1.a.localeCompare(p2.a)
    if (nameDiff !== 0) return nameDiff
    return p1.b.localeCompare(p2.b)
  })

  return results
}
