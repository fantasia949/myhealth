import { BioMarker } from '../types/biomarker'
import {
  CBC_CHANGE_DATE,
  VERIFIED_CBC_ASSAY_META,
  VERIFIED_CBC_BIOMARKER_NAMES,
} from '../config/assayEpochs'
import { normalizeUnitString, resolveBiomarkerUnit } from '../config/biomarkerDisplay'
import { CORRELATION_EXCLUDED_BIOMARKERS } from '../config/correlations'
import { computeEraAwarePairwiseMatrix, type EraAwarePairResult } from './eraCorrelation'
import { parseFiniteNumber } from './stats'

interface LlmsTxtOptions {
  /** When true, include all earlier historical values beyond the previous draw. */
  includeFullHistory?: boolean
  /** Path to the full history file (e.g. '/llms-full.txt') linked from the concise output. */
  fullHistoryPath?: string
  /** Optional site title override. */
  title?: string
  /** Maximum p-value threshold for including biomarker correlation pairs. Default: 0.01 (or 0.05 in full history). */
  correlationAlpha?: number
  /** Minimum absolute Spearman correlation coefficient |r| to include. Default: 0.5 (or 0.4 in full history). */
  minAbsCorrelation?: number
  /** Minimum number of overlapping numeric draws required to compute a pair correlation. Default: 6. */
  minCorrelationSamples?: number
}

interface Measurement {
  index: number
  date: string
  value: string
  originValue?: string
  originUnit?: string
}

interface NormalizedBiomarker {
  name: string
  unit: string
  originUnit?: string
  categoryKey: string
  measurements: Measurement[]
  numericByIndex: Map<number, number>
}

interface CorrelationPair {
  a: string
  b: string
  r: number
  pValue: number
  qValue: number
  n: number
  eraSummary: string
  rawScaleBlocked: boolean
  confoundedByEraShift: boolean
  timeTrendConfounded: boolean
  pooledTimeTrendConfounded: boolean
}

const DEFAULT_CATEGORY_KEY = 'b-Others'

function formatIsoDate(label: string): string {
  const trimmed = label.trim()
  if (/^\d{4}\/\d{2}\/\d{2}$/.test(trimmed)) {
    return trimmed.replaceAll('/', '-')
  }
  if (/^\d{6}$/.test(trimmed)) {
    return `20${trimmed.slice(0, 2)}-${trimmed.slice(2, 4)}-${trimmed.slice(4, 6)}`
  }
  return trimmed
}

function formatCategoryName(categoryKey: string): string {
  const dashIdx = categoryKey.indexOf('-')
  return dashIdx >= 0 ? categoryKey.slice(dashIdx + 1) : categoryKey
}

function getPrimaryCategoryKey(extra: BioMarker[3] | undefined): string {
  if (!extra) return DEFAULT_CATEGORY_KEY
  if (extra.sortTag) return extra.sortTag
  const tags = extra.tag
  if (tags && tags.length > 0) {
    for (let i = 0; i < tags.length; i++) {
      const t = tags[i]
      if (t !== 'a-PhenoAge' && t !== DEFAULT_CATEGORY_KEY) {
        return t
      }
    }
    return tags[0]
  }
  return DEFAULT_CATEGORY_KEY
}

function normalizeValue(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null
  const str = String(raw).trim()
  return str === '' ? null : str
}

function normalizeUnit(unit: unknown): string {
  return normalizeUnitString(unit)
}

function escapeCell(text: string): string {
  return text.replaceAll('\\', '\\\\').replaceAll('|', '\\|').replaceAll(/\r?\n/g, ' ')
}

function formatMeasuredValue(m: Measurement): string {
  if (m.originValue && m.originUnit) {
    return `${m.value} (${m.originValue} ${m.originUnit})`
  }
  return m.value
}

function isPhenoAgeEntry(name: string, categoryKey: string): boolean {
  return categoryKey === 'a-PhenoAge' || /^pheno\s*age/i.test(name.trim())
}

function formatCorrelation(r: number): string {
  if (!Number.isFinite(r)) return 'N/A'
  const rounded = r.toFixed(3)
  if (rounded === '-0.000' || rounded === '0.000') return '0.000'
  return r > 0 ? `+${rounded}` : rounded
}

function formatPValue(pValue: number): string {
  if (!Number.isFinite(pValue) || pValue < 0 || pValue > 1) return 'N/A'
  if (pValue === 0 || pValue < 1e-16) {
    return '<1e-16'
  }
  if (pValue < 0.0001) {
    return pValue.toExponential(2)
  }
  return pValue.toFixed(4)
}

const REDUNDANT_PERCENT_ABSOLUTE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['rdw-cv', 'rdw-sd'],
  ['p-lcr', 'sl tiểu cầu kt lớn'],
  ['p-lcr', 'p-lcc'],
  ['% các tb non lớn', 'sl tb non lớn'],
]

function isTrivialPercentAbsolutePairNormalized(a: string, b: string): boolean {
  // Same biomarker expressed as percentage (`% X`) vs absolute count (`SL X`)
  if (a.startsWith('% ') && b.startsWith('sl ') && a.slice(2).trim() === b.slice(3).trim()) {
    return true
  }
  if (b.startsWith('% ') && a.startsWith('sl ') && b.slice(2).trim() === a.slice(3).trim()) {
    return true
  }

  for (let i = 0; i < REDUNDANT_PERCENT_ABSOLUTE_PAIRS.length; i++) {
    const [p1, p2] = REDUNDANT_PERCENT_ABSOLUTE_PAIRS[i]
    if ((a === p1 && b === p2) || (a === p2 && b === p1)) {
      return true
    }
  }

  return false
}

function mapEraPair(res: EraAwarePairResult): CorrelationPair {
  return {
    a: res.a,
    b: res.b,
    r: res.adjusted.r,
    pValue: res.adjusted.pValue,
    qValue: res.qValue,
    n: res.adjusted.n,
    eraSummary: res.isMultiEra ? `Era-adj (${res.adjustmentStrategy})` : res.eraSummary,
    rawScaleBlocked: res.rawScaleBlocked,
    confoundedByEraShift: res.confoundedByEraShift,
    timeTrendConfounded: res.timeTrendConfounded,
    pooledTimeTrendConfounded: res.pooledTimeTrendConfounded,
  }
}

function formatPairFlags(pair: CorrelationPair): string {
  const flags: string[] = []
  if (pair.rawScaleBlocked) flags.push('raw-scale-blocked')
  if (pair.confoundedByEraShift) flags.push('era-shift')
  if (pair.timeTrendConfounded) flags.push('time-trend')
  else if (pair.pooledTimeTrendConfounded) flags.push('time-trend-pooled')
  return flags.length > 0 ? flags.join(', ') : '-'
}

function computeSignificantCorrelations(
  items: NormalizedBiomarker[],
  isoDates: string[],
  alpha: number,
  minAbsCorrelation: number,
  minSamples: number,
): CorrelationPair[] {
  const totalDates = isoDates.length
  if (items.length < 2 || totalDates < minSamples) return []

  const seriesInputs: Array<{ name: string; values: (number | null)[] }> = []
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    if (
      item.numericByIndex.size >= minSamples &&
      !CORRELATION_EXCLUDED_BIOMARKERS.includes(item.name)
    ) {
      const values = new Array<number | null>(totalDates).fill(null)
      for (const [idx, val] of item.numericByIndex) {
        if (idx >= 0 && idx < totalDates) values[idx] = val
      }
      seriesInputs.push({ name: item.name, values })
    }
  }

  const matrix = computeEraAwarePairwiseMatrix(seriesInputs, isoDates, {
    method: 'spearman',
    alternative: 'two-sided',
    alpha,
    minSamples,
    skipPair: (a, b) =>
      isTrivialPercentAbsolutePairNormalized(a.trim().toLowerCase(), b.trim().toLowerCase()),
  })

  const pairs: CorrelationPair[] = []
  for (let i = 0; i < matrix.length; i++) {
    const res = matrix[i]
    if (res.adjusted.pValue <= alpha && Math.abs(res.adjusted.r) >= minAbsCorrelation) {
      pairs.push(mapEraPair(res))
    }
  }

  pairs.sort((p1, p2) => {
    if (p1.qValue !== p2.qValue) return p1.qValue - p2.qValue
    if (p1.pValue !== p2.pValue) return p1.pValue - p2.pValue
    const absDiff = Math.abs(p2.r) - Math.abs(p1.r)
    if (absDiff !== 0) return absDiff
    const nameDiff = p1.a.localeCompare(p2.a)
    if (nameDiff !== 0) return nameDiff
    return p1.b.localeCompare(p2.b)
  })

  return pairs
}

interface NormalizedResult {
  normalized: NormalizedBiomarker[]
  isoDates: string[]
  latestDrawIndex: number
  prevDrawIndex: number
  totalDates: number
}

interface InternalLlmsTxtOptions extends LlmsTxtOptions {
  precomputedCorrelations?: CorrelationPair[]
  preNormalized?: NormalizedResult
}

/**
 * Generates an llms.txt Markdown document summarizing non-inferred biomarkers
 * present in the latest blood draw alongside their previous draw values and
 * statistically significant pairwise Spearman correlations.
 */
export function generateLlmsTxt(
  biomarkers: BioMarker[],
  dates: string[],
  options: LlmsTxtOptions = {},
): string {
  return buildLlmsTxt(biomarkers, dates, options)
}

/**
 * Generates both concise `llms.txt` and complete `llms-full.txt` while running
 * the normalization and O(N²) pairwise Spearman correlation passes only once.
 */
export function generateLlmsTxtPair(
  biomarkers: BioMarker[],
  dates: string[],
  options: Pick<LlmsTxtOptions, 'fullHistoryPath' | 'title' | 'minCorrelationSamples'> = {},
): { llmsTxt: string; llmsFullTxt: string } {
  const {
    fullHistoryPath = '/llms-full.txt',
    title = 'MyHealth',
    minCorrelationSamples = 6,
  } = options
  const fullAlpha = 0.05
  const fullMinAbs = 0.4
  const conciseAlpha = 0.01
  const conciseMinAbs = 0.5

  const preNormalized = normalizeBiomarkers(biomarkers, dates)
  const fullPairs = computeSignificantCorrelations(
    preNormalized.normalized,
    preNormalized.isoDates,
    fullAlpha,
    fullMinAbs,
    minCorrelationSamples,
  )
  const concisePairs = fullPairs.filter(
    (p) => p.pValue <= conciseAlpha && Math.abs(p.r) >= conciseMinAbs,
  )

  return {
    llmsTxt: buildLlmsTxt(biomarkers, dates, {
      includeFullHistory: false,
      fullHistoryPath,
      title,
      correlationAlpha: conciseAlpha,
      minAbsCorrelation: conciseMinAbs,
      minCorrelationSamples,
      precomputedCorrelations: concisePairs,
      preNormalized,
    }),
    llmsFullTxt: buildLlmsTxt(biomarkers, dates, {
      includeFullHistory: true,
      title,
      correlationAlpha: fullAlpha,
      minAbsCorrelation: fullMinAbs,
      minCorrelationSamples,
      precomputedCorrelations: fullPairs,
      preNormalized,
    }),
  }
}

function normalizeBiomarkers(biomarkers: BioMarker[], dates: string[]) {
  const isoDates = dates.map(formatIsoDate)
  const latestDrawIndex = isoDates.length - 1
  const prevDrawIndex = latestDrawIndex - 1

  // Merge duplicate biomarker names (e.g. entries mapped to the same canonical name
  // after mergeEntries) while strictly excluding inferred and PhenoAge items.
  const mergedMap = new Map<
    string,
    {
      name: string
      unit: string
      originUnit?: string
      categoryKey: string
      valuesByIndex: Map<number, Measurement>
    }
  >()

  for (let i = 0; i < biomarkers.length; i++) {
    const [name, values, rawUnit, extra] = biomarkers[i]
    const categoryKey = getPrimaryCategoryKey(extra)
    if (extra?.inferred || isPhenoAgeEntry(name, categoryKey)) {
      continue
    }

    const unit = resolveBiomarkerUnit(name, rawUnit)
    const originUnit = extra?.hasOrigin ? normalizeUnit(extra.originUnit) : undefined

    let record = mergedMap.get(name)
    if (!record) {
      record = {
        name,
        unit,
        originUnit,
        categoryKey,
        valuesByIndex: new Map<number, Measurement>(),
      }
      mergedMap.set(name, record)
    } else {
      if (!record.unit && unit) record.unit = unit
      if (!record.originUnit && originUnit) record.originUnit = originUnit
      if (record.categoryKey === DEFAULT_CATEGORY_KEY && categoryKey !== DEFAULT_CATEGORY_KEY) {
        record.categoryKey = categoryKey
      }
    }

    const originValues = extra?.originValues

    const limit = Math.min(values.length, isoDates.length)
    for (let j = 0; j < limit; j++) {
      if (extra?.inferredIndices?.[j]) continue
      const val = normalizeValue(values[j])
      if (val === null) continue
      const date = isoDates[j] ?? `Index ${j}`
      const rawOrigin = originValues ? normalizeValue(originValues[j]) : null
      record.valuesByIndex.set(j, {
        index: j,
        date,
        value: val,
        originValue: rawOrigin ?? undefined,
        originUnit: rawOrigin !== null ? originUnit : undefined,
      })
    }
  }

  // Only keep biomarkers measured on the latest draw.
  const normalized: NormalizedBiomarker[] = []
  if (latestDrawIndex >= 0) {
    for (const rec of mergedMap.values()) {
      if (!rec.valuesByIndex.has(latestDrawIndex)) continue
      const sortedIndices = Array.from(rec.valuesByIndex.keys()).sort((a, b) => a - b)
      const measurements: Measurement[] = new Array(sortedIndices.length)
      const numericByIndex = new Map<number, number>()
      for (let i = 0; i < sortedIndices.length; i++) {
        const idx = sortedIndices[i]
        const m = rec.valuesByIndex.get(idx)!
        measurements[i] = m
        const num = parseFiniteNumber(m.value)
        if (!Number.isNaN(num)) {
          numericByIndex.set(idx, num)
        }
      }
      normalized.push({
        name: rec.name,
        unit: rec.unit,
        originUnit: rec.originUnit,
        categoryKey: rec.categoryKey,
        measurements,
        numericByIndex,
      })
    }
  }

  return { normalized, isoDates, latestDrawIndex, prevDrawIndex, totalDates: isoDates.length }
}

function buildLlmsTxt(
  biomarkers: BioMarker[],
  dates: string[],
  options: InternalLlmsTxtOptions = {},
): string {
  const {
    includeFullHistory = false,
    fullHistoryPath,
    title = 'MyHealth',
    correlationAlpha = includeFullHistory ? 0.05 : 0.01,
    minAbsCorrelation = includeFullHistory ? 0.4 : 0.5,
    minCorrelationSamples = 6,
    precomputedCorrelations,
    preNormalized,
  } = options

  const { normalized, isoDates, latestDrawIndex, prevDrawIndex } =
    preNormalized ?? normalizeBiomarkers(biomarkers, dates)

  // Group by categoryKey in canonical order (numeric categories 1-9, then b-Others)
  const categoryMap = new Map<string, NormalizedBiomarker[]>()
  for (let i = 0; i < normalized.length; i++) {
    const item = normalized[i]
    let group = categoryMap.get(item.categoryKey)
    if (!group) {
      group = []
      categoryMap.set(item.categoryKey, group)
    }
    group.push(item)
  }

  const sortedCategoryKeys = Array.from(categoryMap.keys()).sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  )
  const latestDrawDate = isoDates[latestDrawIndex] ?? 'N/A'
  const prevDrawDate = prevDrawIndex >= 0 ? isoDates[prevDrawIndex] : undefined

  let hasEarlierHistory = false
  for (let i = 0; i < normalized.length; i++) {
    if (normalized[i].measurements.length > 2) {
      hasEarlierHistory = true
      break
    }
  }

  const correlationPairs =
    precomputedCorrelations ??
    computeSignificantCorrelations(
      normalized,
      isoDates,
      correlationAlpha,
      minAbsCorrelation,
      minCorrelationSamples,
    )

  const lines: string[] = []
  lines.push(`# ${title.replaceAll(/\r?\n/g, ' ')}`)
  lines.push('')
  lines.push(
    '> Personal longitudinal blood biomarker tracking dashboard. This document lists measured (non-inferred) biomarkers from the latest blood draw alongside their previous draw values and statistically significant pairwise correlations.',
  )
  lines.push('')

  // Overview section
  lines.push('## Overview')
  lines.push('')
  lines.push(`- **Latest blood draw date**: ${escapeCell(latestDrawDate)}`)
  if (prevDrawDate) {
    lines.push(`- **Previous blood draw date**: ${escapeCell(prevDrawDate)}`)
  }
  lines.push(
    '- **Conventions**: Values use dashboard display units (with original lab units in parentheses in Latest/Previous columns when unit-converted). If a biomarker was not tested on the immediately preceding draw, its most recent prior value is shown with its date.',
  )
  lines.push('')

  if (!includeFullHistory && fullHistoryPath && hasEarlierHistory) {
    lines.push('## Files')
    lines.push('')
    lines.push(
      `- [Complete Biomarker History](${fullHistoryPath}): Full longitudinal record with all earlier blood draws and extended correlations`,
    )
    lines.push('')
  }

  if (includeFullHistory) {
    lines.push('## Assay / Reference Range Changes')
    lines.push('')
    lines.push(
      `The laboratory switched CBC hematology analyzers starting **\`${CBC_CHANGE_DATE}\`** (same lab, updated measurement algorithms, numeric precision, and reference intervals). Raw historical measurements are preserved verbatim.`,
    )
    lines.push('')
    lines.push(
      `- **\`cbc_v1\`**: \`< ${CBC_CHANGE_DATE}\` (through \`2025-11-20\`; integer \`MCV\`, 2-decimal \`% Neutrophil\`)`,
    )
    lines.push(
      `- **\`cbc_v2\`**: \`>= ${CBC_CHANGE_DATE}\` (1-decimal \`MCV\` and \`% Neutrophil\`)`,
    )
    lines.push(
      '- **Note**: `PDW` has non-overlapping reference ranges across eras (`incompatibleRawScale: true`); raw pooled correlations crossing the boundary are blocked.',
    )
    lines.push('')
    lines.push('| Biomarker | Panel | `cbc_v1` (< 2025-12-28) | `cbc_v2` (>= 2025-12-28) | Notes |')
    lines.push('| --- | --- | --- | --- | --- |')
    for (let i = 0; i < VERIFIED_CBC_BIOMARKER_NAMES.length; i++) {
      const markerName = VERIFIED_CBC_BIOMARKER_NAMES[i]
      const meta = VERIFIED_CBC_ASSAY_META[markerName]
      const v1 = meta.epochs[0]
      const v2 = meta.epochs[1]
      const scaleTag = meta.incompatibleRawScale ? ' (`incompatibleRawScale: true`)' : ''
      const noteText = `${meta.note ?? '-'}${scaleTag}`
      lines.push(
        `| ${escapeCell(markerName)} | ${escapeCell(meta.panel)} | ${v1.min} – ${v1.max} | ${v2.min} – ${v2.max} | ${escapeCell(noteText)} |`,
      )
    }
    lines.push('')
  }

  // Biomarkers by category
  lines.push('## Biomarkers by Category')
  lines.push('')

  const latestHeader = `Latest (${escapeCell(latestDrawDate)})`
  const prevHeader = prevDrawDate ? `Previous (${escapeCell(prevDrawDate)})` : 'Previous'

  for (let c = 0; c < sortedCategoryKeys.length; c++) {
    const categoryKey = sortedCategoryKeys[c]
    const items = categoryMap.get(categoryKey)!
    const categoryName = formatCategoryName(categoryKey).replaceAll(/\r?\n/g, ' ')

    lines.push(`### ${categoryName}`)
    lines.push('')
    if (includeFullHistory) {
      lines.push(
        `| Biomarker | ${latestHeader} | ${prevHeader} | Unit | Earlier Values (newest first) |`,
      )
      lines.push('| --- | --- | --- | --- | --- |')
    } else {
      lines.push(`| Biomarker | ${latestHeader} | ${prevHeader} | Unit |`)
      lines.push('| --- | --- | --- | --- |')
    }

    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      const latest = item.measurements[item.measurements.length - 1]
      const prev =
        item.measurements.length > 1 ? item.measurements[item.measurements.length - 2] : undefined

      let prevText = '-'
      if (prev) {
        const formatted = formatMeasuredValue(prev)
        prevText =
          prevDrawDate && prev.date !== prevDrawDate ? `${formatted} [${prev.date}]` : formatted
      }

      const row = [
        escapeCell(item.name),
        escapeCell(formatMeasuredValue(latest)),
        escapeCell(prevText),
        escapeCell(item.unit || '-'),
      ]

      if (includeFullHistory) {
        const earlier = item.measurements.slice(0, -2).reverse()
        const earlierText =
          earlier.length > 0 ? earlier.map((m) => `${m.date}: ${m.value}`).join(', ') : '-'
        row.push(escapeCell(earlierText))
      }

      lines.push(`| ${row.join(' | ')} |`)
    }
    lines.push('')
  }

  if (correlationPairs.length > 0) {
    lines.push('## Significant Biomarker Correlations')
    lines.push('')
    if (includeFullHistory) {
      lines.push(
        `Era-aware pairwise Spearman correlations across overlapping blood draws (\`n >= ${minCorrelationSamples}\`, two-sided \`p <= ${correlationAlpha}\`, \`|r| >= ${minAbsCorrelation}\`). Multi-era pairs (CBC \`cbc_v1\` vs \`cbc_v2\`) use **within-era standardized rank residuals** (\`within-era-rank-z\`, \`df = N - 2K\`) rather than raw pooled values; raw pooled \`PDW\` correlations are blocked. Benjamini–Hochberg FDR \`q-value\` is adjusted across the full tested family.`,
      )
      lines.push('')
      lines.push(
        '| Biomarker A | Biomarker B | r | p-value | q-value (FDR) | n | Method / Era | Flags |',
      )
      lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |')
      for (let i = 0; i < correlationPairs.length; i++) {
        const pair = correlationPairs[i]
        lines.push(
          `| ${escapeCell(pair.a)} | ${escapeCell(pair.b)} | ${formatCorrelation(pair.r)} | ${formatPValue(pair.pValue)} | ${formatPValue(pair.qValue)} | ${pair.n} | ${escapeCell(pair.eraSummary)} | ${escapeCell(formatPairFlags(pair))} |`,
        )
      }
    } else {
      lines.push(
        `Era-aware pairwise Spearman rank correlations across overlapping blood draws (\`n >= ${minCorrelationSamples}\`, two-sided \`p <= ${correlationAlpha}\`, \`|r| >= ${minAbsCorrelation}\`; multi-era CBC pairs use within-era standardized rank residuals), sorted by BH-FDR significance:`,
      )
      lines.push('')
      lines.push('| Biomarker A | Biomarker B | Spearman r | p-value | n |')
      lines.push('| --- | --- | --- | --- | --- |')
      for (let i = 0; i < correlationPairs.length; i++) {
        const pair = correlationPairs[i]
        lines.push(
          `| ${escapeCell(pair.a)} | ${escapeCell(pair.b)} | ${formatCorrelation(pair.r)} | ${formatPValue(pair.pValue)} | ${pair.n} |`,
        )
      }
    }
    lines.push('')
  }

  return lines.join('\n')
}
