import { BioMarker } from '../types/biomarker'

export interface LlmsTxtOptions {
  /** Maximum number of previous values to list per biomarker. Omit or pass Infinity for all. */
  maxPreviousValues?: number
  /** Whether to include a link to /llms-full.txt when history is truncated. */
  fullHistoryPath?: string
  /** Optional site title override. */
  title?: string
}

interface Measurement {
  date: string
  value: string
  originValue?: string
  isNotOptimal: boolean
}

interface NormalizedBiomarker {
  name: string
  unit: string
  originUnit?: string
  range?: string
  description?: string
  categoryKey: string
  categoryName: string
  measurements: Measurement[]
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
  if (typeof unit !== 'string') return ''
  return unit.trim()
}

function escapeCell(text: string): string {
  return text.replaceAll('|', '\\|').replaceAll(/\r?\n/g, ' ')
}

function formatChange(latestValue: string, prevValue: string): string {
  const latestNum = Number(latestValue)
  const prevNum = Number(prevValue)
  if (Number.isNaN(latestNum) || Number.isNaN(prevNum)) {
    return '-'
  }
  const diff = latestNum - prevNum
  if (diff === 0) return '0'
  const sign = diff > 0 ? '+' : ''
  const absDiff = Math.abs(diff)
  const formattedDiff = absDiff >= 100 ? diff.toFixed(1) : diff.toFixed(2)
  if (prevNum === 0) {
    return `${sign}${formattedDiff}`
  }
  const pct = (diff / Math.abs(prevNum)) * 100
  const rawPct = pct.toFixed(1)
  const formattedPct = rawPct === '-0.0' || rawPct === '0.0' ? '0.0' : `${sign}${rawPct}`
  return `${sign}${formattedDiff} (${formattedPct}%)`
}

function formatLatestValue(m: Measurement, originUnit?: string): string {
  if (m.originValue && originUnit) {
    return `${m.value} (${m.originValue} ${originUnit})`
  }
  return m.value
}

function formatStatus(m: Measurement, range?: string): string {
  if (!range) return 'No range'
  return m.isNotOptimal ? 'Out of range' : 'Optimal'
}

/**
 * Generates an llms.txt Markdown document summarizing non-inferred biomarkers,
 * their latest measurements, reference ranges, and previous historical values.
 */
export function generateLlmsTxt(
  biomarkers: BioMarker[],
  dates: string[],
  options: LlmsTxtOptions = {},
): string {
  const {
    maxPreviousValues = Number.POSITIVE_INFINITY,
    fullHistoryPath,
    title = 'MyHealth',
  } = options

  const isoDates = dates.map(formatIsoDate)
  const excludedInferredNames: string[] = []

  // Merge duplicate biomarker names (e.g. entries mapped to the same canonical name
  // after mergeEntries) while strictly excluding inferred biomarkers.
  const mergedMap = new Map<
    string,
    {
      name: string
      unit: string
      originUnit?: string
      range?: string
      description?: string
      categoryKey: string
      valuesByIndex: Map<number, Measurement>
    }
  >()

  for (let i = 0; i < biomarkers.length; i++) {
    const [name, values, rawUnit, extra] = biomarkers[i]
    if (extra?.inferred) {
      excludedInferredNames.push(name)
      continue
    }

    const unit = normalizeUnit(rawUnit)
    const originUnit = extra?.hasOrigin ? normalizeUnit(extra.originUnit) : undefined
    const range = extra?.range?.trim() || undefined
    const description = extra?.description?.trim() || undefined
    const categoryKey = getPrimaryCategoryKey(extra)

    let record = mergedMap.get(name)
    if (!record) {
      record = {
        name,
        unit,
        originUnit,
        range,
        description,
        categoryKey,
        valuesByIndex: new Map<number, Measurement>(),
      }
      mergedMap.set(name, record)
    } else {
      if (!record.unit && unit) record.unit = unit
      if (!record.originUnit && originUnit) record.originUnit = originUnit
      if (!record.range && range) record.range = range
      if (!record.description && description) record.description = description
      if (record.categoryKey === DEFAULT_CATEGORY_KEY && categoryKey !== DEFAULT_CATEGORY_KEY) {
        record.categoryKey = categoryKey
      }
    }

    const originValues = extra?.originValues
    const optimality = extra?.optimality

    for (let j = 0; j < values.length; j++) {
      const val = normalizeValue(values[j])
      if (val === null) continue
      const date = isoDates[j] ?? `Index ${j}`
      const rawOrigin = originValues ? normalizeValue(originValues[j]) : null
      const isNotOptimal = Boolean(optimality?.[j])
      record.valuesByIndex.set(j, {
        date,
        value: val,
        originValue: rawOrigin ?? undefined,
        isNotOptimal,
      })
    }
  }

  // Convert to ordered NormalizedBiomarker list, skipping biomarkers with zero values.
  const normalized: NormalizedBiomarker[] = []
  for (const rec of mergedMap.values()) {
    if (rec.valuesByIndex.size === 0) continue
    const sortedIndices = Array.from(rec.valuesByIndex.keys()).sort((a, b) => a - b)
    const measurements: Measurement[] = new Array(sortedIndices.length)
    for (let i = 0; i < sortedIndices.length; i++) {
      measurements[i] = rec.valuesByIndex.get(sortedIndices[i])!
    }
    normalized.push({
      name: rec.name,
      unit: rec.unit,
      originUnit: rec.originUnit,
      range: rec.range,
      description: rec.description,
      categoryKey: rec.categoryKey,
      categoryName: formatCategoryName(rec.categoryKey),
      measurements,
    })
  }

  // Group by categoryKey in canonical order (numeric categories 1-9, then a-PhenoAge, then b-Others)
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

  const sortedCategoryKeys = Array.from(categoryMap.keys()).sort((a, b) => a.localeCompare(b))
  const firstDate = isoDates[0] ?? 'N/A'
  const latestDrawDate = isoDates[isoDates.length - 1] ?? 'N/A'

  let testedOnLatestCount = 0
  const outOfRangeLatestDraw: NormalizedBiomarker[] = []
  const outOfRangeOlderDraw: NormalizedBiomarker[] = []
  let hasTruncatedHistory = false

  for (let i = 0; i < normalized.length; i++) {
    const item = normalized[i]
    const latest = item.measurements[item.measurements.length - 1]
    const prevCount = item.measurements.length - 1
    if (prevCount > maxPreviousValues) {
      hasTruncatedHistory = true
    }
    if (latest.date === latestDrawDate) {
      testedOnLatestCount++
      if (item.range && latest.isNotOptimal) {
        outOfRangeLatestDraw.push(item)
      }
    } else if (item.range && latest.isNotOptimal) {
      outOfRangeOlderDraw.push(item)
    }
  }

  const lines: string[] = []
  lines.push(`# ${title}`)
  lines.push('')
  lines.push(
    `> Personal longitudinal blood biomarker tracking dashboard. This document lists all measured (non-inferred) biomarkers with their latest values, reference ranges, status, and previous historical values.`,
  )
  lines.push('')

  // Overview section
  lines.push('## Overview')
  lines.push('')
  lines.push(`- **Latest blood draw date**: ${latestDrawDate}`)
  lines.push(
    `- **Tracking range**: ${firstDate} to ${latestDrawDate} (${isoDates.length} blood draws)`,
  )
  lines.push(
    `- **Measured biomarkers**: ${normalized.length} total (${testedOnLatestCount} measured on ${latestDrawDate})`,
  )
  if (excludedInferredNames.length > 0) {
    const sortedExcluded = [...excludedInferredNames].sort((a, b) => a.localeCompare(b))
    lines.push(
      `- **Excluded inferred biomarkers (${sortedExcluded.length})**: ${sortedExcluded.join(', ')}`,
    )
  }
  if (Number.isFinite(maxPreviousValues)) {
    lines.push(
      `- **History depth**: Latest value plus up to ${maxPreviousValues} most recent previous values per biomarker${
        fullHistoryPath && hasTruncatedHistory
          ? ` (see [${fullHistoryPath}](${fullHistoryPath}) for complete history across all ${isoDates.length} draws)`
          : ''
      }`,
    )
  } else {
    lines.push(`- **History depth**: Complete history across all ${isoDates.length} blood draws`)
  }
  lines.push(
    '- **Conventions**: Dates use `YYYY-MM-DD`. Values use dashboard display units (with original lab units in parentheses when unit-converted). `Previous Values` are ordered newest to oldest (`YYYY-MM-DD: value`).',
  )
  lines.push('')

  if (fullHistoryPath && hasTruncatedHistory) {
    lines.push('## Files')
    lines.push('')
    lines.push(
      `- [Complete Biomarker History](${fullHistoryPath}): Full longitudinal record with all previous values across every blood draw (${firstDate} to ${latestDrawDate})`,
    )
    lines.push('')
  }

  // Out-of-range highlights
  if (outOfRangeLatestDraw.length > 0 || outOfRangeOlderDraw.length > 0) {
    lines.push('## Latest Out-of-Range Highlights')
    lines.push('')
    if (outOfRangeLatestDraw.length > 0) {
      lines.push(`### From Latest Draw (${latestDrawDate})`)
      lines.push('')
      for (const item of outOfRangeLatestDraw) {
        const latest = item.measurements[item.measurements.length - 1]
        const prev =
          item.measurements.length > 1 ? item.measurements[item.measurements.length - 2] : undefined
        const unitSuffix = item.unit ? ` ${item.unit}` : ''
        const prevNote = prev ? `, prev: ${prev.value}${unitSuffix} on ${prev.date}` : ''
        lines.push(
          `- **${item.name}** (${item.categoryName}): ${formatLatestValue(latest, item.originUnit)}${unitSuffix} — range: ${item.range}${prevNote}`,
        )
      }
      lines.push('')
    }
    if (outOfRangeOlderDraw.length > 0) {
      lines.push('### From Earlier Draws (Not Tested on Latest Draw)')
      lines.push('')
      for (const item of outOfRangeOlderDraw) {
        const latest = item.measurements[item.measurements.length - 1]
        const prev =
          item.measurements.length > 1 ? item.measurements[item.measurements.length - 2] : undefined
        const unitSuffix = item.unit ? ` ${item.unit}` : ''
        const prevNote = prev ? `, prev: ${prev.value}${unitSuffix} on ${prev.date}` : ''
        lines.push(
          `- **${item.name}** (${item.categoryName}): ${formatLatestValue(latest, item.originUnit)}${unitSuffix} on ${latest.date} — range: ${item.range}${prevNote}`,
        )
      }
      lines.push('')
    }
  }

  // Biomarkers by category
  lines.push('## Biomarkers by Category')
  lines.push('')

  for (let c = 0; c < sortedCategoryKeys.length; c++) {
    const categoryKey = sortedCategoryKeys[c]
    const items = categoryMap.get(categoryKey)!
    const categoryName = formatCategoryName(categoryKey)

    lines.push(`### ${categoryName}`)
    lines.push('')
    lines.push(
      '| Biomarker | Latest | Date | Unit | Reference Range | Status | Change vs Prev | Previous Values (newest first) |',
    )
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |')

    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      const latest = item.measurements[item.measurements.length - 1]
      const prevList = item.measurements.slice(0, -1).reverse()
      const immediatePrev = prevList[0]
      const change = immediatePrev ? formatChange(latest.value, immediatePrev.value) : '-'

      let previousText = '-'
      if (prevList.length > 0) {
        const shown = Number.isFinite(maxPreviousValues)
          ? prevList.slice(0, maxPreviousValues)
          : prevList
        const formattedPrev = shown.map((m) => `${m.date}: ${m.value}`).join(', ')
        const hiddenCount = prevList.length - shown.length
        previousText = hiddenCount > 0 ? `${formattedPrev} (+${hiddenCount} older)` : formattedPrev
      }

      const row = [
        escapeCell(item.name),
        escapeCell(formatLatestValue(latest, item.originUnit)),
        escapeCell(latest.date),
        escapeCell(item.unit || '-'),
        escapeCell(item.range || '-'),
        escapeCell(formatStatus(latest, item.range)),
        escapeCell(change),
        escapeCell(previousText),
      ]
      lines.push(`| ${row.join(' | ')} |`)
    }
    lines.push('')
  }

  // Blood draw timeline
  if (isoDates.length > 0) {
    lines.push('## Blood Draw Dates')
    lines.push('')
    lines.push([...isoDates].reverse().join(', '))
    lines.push('')
  }

  return lines.join('\n')
}
