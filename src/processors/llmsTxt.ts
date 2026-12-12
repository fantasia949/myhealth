import { BioMarker } from '../types/biomarker'

export interface LlmsTxtOptions {
  /** When true, include all earlier historical values beyond the previous draw. */
  includeFullHistory?: boolean
  /** Path to the full history file (e.g. '/llms-full.txt') linked from the concise output. */
  fullHistoryPath?: string
  /** Optional site title override. */
  title?: string
}

interface Measurement {
  date: string
  value: string
  originValue?: string
}

interface NormalizedBiomarker {
  name: string
  unit: string
  originUnit?: string
  categoryKey: string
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

function formatMeasuredValue(m: Measurement, originUnit?: string): string {
  if (m.originValue && originUnit) {
    return `${m.value} (${m.originValue} ${originUnit})`
  }
  return m.value
}

function isPhenoAgeEntry(name: string, categoryKey: string): boolean {
  return categoryKey === 'a-PhenoAge' || /^pheno\s*age/i.test(name.trim())
}

/**
 * Generates an llms.txt Markdown document summarizing non-inferred biomarkers
 * present in the latest blood draw alongside their previous draw values.
 */
export function generateLlmsTxt(
  biomarkers: BioMarker[],
  dates: string[],
  options: LlmsTxtOptions = {},
): string {
  const { includeFullHistory = false, fullHistoryPath, title = 'MyHealth' } = options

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

    const unit = normalizeUnit(rawUnit)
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

    for (let j = 0; j < values.length; j++) {
      const val = normalizeValue(values[j])
      if (val === null) continue
      const date = isoDates[j] ?? `Index ${j}`
      const rawOrigin = originValues ? normalizeValue(originValues[j]) : null
      record.valuesByIndex.set(j, {
        date,
        value: val,
        originValue: rawOrigin ?? undefined,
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
      for (let i = 0; i < sortedIndices.length; i++) {
        measurements[i] = rec.valuesByIndex.get(sortedIndices[i])!
      }
      normalized.push({
        name: rec.name,
        unit: rec.unit,
        originUnit: rec.originUnit,
        categoryKey: rec.categoryKey,
        measurements,
      })
    }
  }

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

  const sortedCategoryKeys = Array.from(categoryMap.keys()).sort((a, b) => a.localeCompare(b))
  const latestDrawDate = isoDates[latestDrawIndex] ?? 'N/A'
  const prevDrawDate = prevDrawIndex >= 0 ? isoDates[prevDrawIndex] : undefined

  let hasEarlierHistory = false
  for (let i = 0; i < normalized.length; i++) {
    if (normalized[i].measurements.length > 2) {
      hasEarlierHistory = true
      break
    }
  }

  const lines: string[] = []
  lines.push(`# ${title}`)
  lines.push('')
  lines.push(
    '> Personal longitudinal blood biomarker tracking dashboard. This document lists measured (non-inferred) biomarkers from the latest blood draw alongside their previous draw values.',
  )
  lines.push('')

  // Overview section
  lines.push('## Overview')
  lines.push('')
  lines.push(`- **Latest blood draw date**: ${latestDrawDate}`)
  if (prevDrawDate) {
    lines.push(`- **Previous blood draw date**: ${prevDrawDate}`)
  }
  lines.push(
    '- **Conventions**: Values use dashboard display units (with original lab units in parentheses when unit-converted). If a biomarker was not tested on the immediately preceding draw, its most recent prior value is shown with its date.',
  )
  lines.push('')

  if (!includeFullHistory && fullHistoryPath && hasEarlierHistory) {
    lines.push('## Files')
    lines.push('')
    lines.push(
      `- [Complete Biomarker History](${fullHistoryPath}): Full longitudinal record with all earlier blood draws`,
    )
    lines.push('')
  }

  // Biomarkers by category
  lines.push('## Biomarkers by Category')
  lines.push('')

  const latestHeader = `Latest (${latestDrawDate})`
  const prevHeader = prevDrawDate ? `Previous (${prevDrawDate})` : 'Previous'

  for (let c = 0; c < sortedCategoryKeys.length; c++) {
    const categoryKey = sortedCategoryKeys[c]
    const items = categoryMap.get(categoryKey)!
    const categoryName = formatCategoryName(categoryKey)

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
        const formatted = formatMeasuredValue(prev, item.originUnit)
        prevText =
          prevDrawDate && prev.date !== prevDrawDate ? `${formatted} [${prev.date}]` : formatted
      }

      const row = [
        escapeCell(item.name),
        escapeCell(formatMeasuredValue(latest, item.originUnit)),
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

  return lines.join('\n')
}
