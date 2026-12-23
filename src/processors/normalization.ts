import { getReferenceRangeForDate } from '../config/assayEpochs'
import { parseFiniteNumber, rankData } from './stats'

/**
 * UI-ONLY reference-interval normalization (`%RI`).
 *
 * Maps a raw measurement onto the percentage scale of its era-specific reference interval:
 *   `pctRI = ((value - refMin) / (refMax - refMin)) * 100`
 *
 * Values can fall below `0%` (below lower limit) or above `100%` (above upper limit).
 * Example: `PCT = 0.15` within `0.19–0.36` yields `-23.5%`.
 *
 * WARNING: Do NOT pass `%RI` outputs into the correlation engine — changing reference
 * widths across analyzer eras (e.g. MCV doubling, PCT shrinking >5x) distorts scale/variance.
 * Use within-era normalization helpers (`standardizeRanksWithinEra` / `centerWithinEra`) for correlations.
 */
export function computePctRI(value: number, refMin: number, refMax: number): number {
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(refMin) ||
    !Number.isFinite(refMax) ||
    refMax <= refMin
  ) {
    return NaN
  }
  return ((value - refMin) / (refMax - refMin)) * 100
}

/**
 * UI-ONLY helper that converts a biomarker's time series into `%RI` values using
 * the effective-dated reference interval for each draw date.
 */
export function normalizeSeriesPctRI(
  biomarkerName: string,
  values: ArrayLike<number | string | null | undefined>,
  dates: readonly string[],
  fallbackRange?: readonly [number, number],
): (number | null)[] {
  const len = Math.min(values.length, dates.length)
  const out: (number | null)[] = new Array(len)

  for (let i = 0; i < len; i++) {
    const num = parseFiniteNumber(values[i])
    if (!Number.isFinite(num)) {
      out[i] = null
      continue
    }
    const ref = getReferenceRangeForDate(biomarkerName, dates[i], fallbackRange)
    if (!ref) {
      out[i] = null
      continue
    }
    const pct = computePctRI(num, ref.min, ref.max)
    out[i] = Number.isFinite(pct) ? pct : null
  }

  return out
}

function groupFiniteIndicesByEpoch(
  values: ArrayLike<number>,
  epochIds: readonly string[],
): Map<string, number[]> {
  const len = Math.min(values.length, epochIds.length)
  const groups = new Map<string, number[]>()

  for (let i = 0; i < len; i++) {
    if (!Number.isFinite(values[i])) continue
    const epoch = epochIds[i]
    let list = groups.get(epoch)
    if (!list) {
      list = []
      groups.set(epoch, list)
    }
    list.push(i)
  }

  return groups
}

/**
 * CORRELATION-ONLY normalization: centers finite observations within each assay era
 * by subtracting the era mean or median. Removes between-era level shifts.
 */
export function centerWithinEra(
  values: ArrayLike<number>,
  epochIds: readonly string[],
  method: 'mean' | 'median' = 'mean',
): Float64Array {
  const len = Math.min(values.length, epochIds.length)
  const out = new Float64Array(len)
  out.fill(NaN)

  const groups = groupFiniteIndicesByEpoch(values, epochIds)
  for (const indices of groups.values()) {
    const k = indices.length
    if (k === 0) continue

    let center = 0
    if (method === 'median') {
      const sorted = new Float64Array(k)
      for (let i = 0; i < k; i++) sorted[i] = values[indices[i]]
      sorted.sort()
      const mid = k >> 1
      center = k % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
    } else {
      let sum = 0
      for (let i = 0; i < k; i++) sum += values[indices[i]]
      center = sum / k
    }

    for (let i = 0; i < k; i++) {
      const idx = indices[i]
      out[idx] = values[idx] - center
    }
  }

  return out
}

/**
 * CORRELATION-ONLY normalization: converts finite observations within each era into
 * average ranks (`rankData`), then standardizes each era's ranks to mean 0 and unit variance.
 *
 * Strictly invariant to monotonic rescaling and level shifts across eras (e.g., MCV width
 * doubling, PCT shrinking >5x, or PDW changing raw scale completely).
 * Eras with fewer than `minPerEra` observations remain `NaN` so they are excluded cleanly.
 * Constant eras (zero variance) map to `0` so they contribute no spurious signal.
 */
export function standardizeRanksWithinEra(
  values: ArrayLike<number>,
  epochIds: readonly string[],
  minPerEra = 2,
): Float64Array {
  const len = Math.min(values.length, epochIds.length)
  const out = new Float64Array(len)
  out.fill(NaN)

  const groups = groupFiniteIndicesByEpoch(values, epochIds)
  for (const indices of groups.values()) {
    const k = indices.length
    if (k < minPerEra) continue

    const subset = new Float64Array(k)
    for (let i = 0; i < k; i++) subset[i] = values[indices[i]]
    const ranks = rankData(subset)

    let sum = 0
    for (let i = 0; i < k; i++) sum += ranks[i]
    const mean = sum / k

    let sumSq = 0
    for (let i = 0; i < k; i++) {
      const d = ranks[i] - mean
      sumSq += d * d
    }
    const sd = Math.sqrt(sumSq / k)

    for (let i = 0; i < k; i++) {
      const idx = indices[i]
      out[idx] = sd > 0 ? (ranks[i] - mean) / sd : 0
    }
  }

  return out
}

/**
 * CORRELATION-ONLY normalization: z-scores finite observations within each era (for Pearson mode).
 */
export function zScoreWithinEra(
  values: ArrayLike<number>,
  epochIds: readonly string[],
  minPerEra = 2,
): Float64Array {
  const len = Math.min(values.length, epochIds.length)
  const out = new Float64Array(len)
  out.fill(NaN)

  const groups = groupFiniteIndicesByEpoch(values, epochIds)
  for (const indices of groups.values()) {
    const k = indices.length
    if (k < minPerEra) continue

    let sum = 0
    for (let i = 0; i < k; i++) sum += values[indices[i]]
    const mean = sum / k

    let sumSq = 0
    for (let i = 0; i < k; i++) {
      const d = values[indices[i]] - mean
      sumSq += d * d
    }
    const sd = Math.sqrt(sumSq / k)

    for (let i = 0; i < k; i++) {
      const idx = indices[i]
      out[idx] = sd > 0 ? (values[idx] - mean) / sd : 0
    }
  }

  return out
}
