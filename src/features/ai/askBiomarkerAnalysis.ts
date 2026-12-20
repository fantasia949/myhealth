import { CORRELATION_EXCLUDED_BIOMARKERS } from '../../config/correlations'
import { formattedLabels } from '../../data'
import { calculateSpearman, parseFiniteNumber } from '../../processors/stats'
import { askBioMarkers } from '../../service/askAI'
import type { BioMarker } from '../../types/biomarker'

interface AskBiomarkerAnalysisParams {
  selected: string[]
  fullData: BioMarker[]
  nonInferredData: BioMarker[]
  apiKey: string | null
  model: string
  filterTag: string | null
  signal?: AbortSignal
}

function isRecordedValue(val: unknown): val is string | number {
  if (val === null || val === undefined) return false
  if (typeof val === 'number' && !Number.isFinite(val)) return false
  return String(val).trim() !== ''
}

function getLatestRecordedValue(
  entry: BioMarker,
): { value: string | number; index: number } | null {
  const values = entry[1]
  const inferredIndices = entry[3]?.inferredIndices
  for (let i = values.length - 1; i >= 0; i--) {
    if (inferredIndices?.[i]) continue
    const val = values[i]
    if (isRecordedValue(val)) {
      return { value: val, index: i }
    }
  }
  return null
}

function buildRelatedContext(
  selectedSet: Set<string>,
  fullData: BioMarker[],
  nonInferredData: BioMarker[],
): string | undefined {
  if (!fullData || fullData.length === 0) return undefined

  const selectedEntries: BioMarker[] = []
  for (let i = 0; i < fullData.length; i++) {
    if (selectedSet.has(fullData[i][0])) {
      selectedEntries.push(fullData[i])
    }
  }

  const candidates: BioMarker[] = []
  for (let i = 0; i < nonInferredData.length; i++) {
    const d = nonInferredData[i]
    if (
      !selectedSet.has(d[0]) &&
      !CORRELATION_EXCLUDED_BIOMARKERS.includes(d[0]) &&
      !d[3]?.tag?.includes('a-PhenoAge') &&
      !/^pheno\s*age/i.test(d[0].trim()) &&
      !d[0].startsWith('HOMA') &&
      !d[0].startsWith('eGFR') &&
      !d[0].startsWith('SL ') &&
      getLatestRecordedValue(d) !== null
    ) {
      candidates.push(d)
    }
  }

  const related = new Map<string, { line: string; pValue: number; absR: number }>()
  const options = { alpha: 0.05, alternative: 'two-sided' } as const
  let maxLen = 0
  for (let i = 0; i < fullData.length; i++) {
    if (fullData[i][1].length > maxLen) maxLen = fullData[i][1].length
  }
  const xBuf = new Float64Array(maxLen)
  const yBuf = new Float64Array(maxLen)

  for (const source of selectedEntries) {
    const sourceValues = source[1]
    const sourceInferred = source[3]?.inferredIndices
    for (const target of candidates) {
      const targetValues = target[1]
      const targetInferred = target[3]?.inferredIndices
      const len = Math.min(sourceValues.length, targetValues.length)
      let count = 0
      for (let k = 0; k < len; k++) {
        if (sourceInferred?.[k] || targetInferred?.[k]) continue
        const sNum = parseFiniteNumber(sourceValues[k])
        const tNum = parseFiniteNumber(targetValues[k])
        if (!Number.isNaN(sNum) && !Number.isNaN(tNum)) {
          xBuf[count] = sNum
          yBuf[count] = tNum
          count++
        }
      }
      if (count < 4) continue

      const res = calculateSpearman(xBuf.subarray(0, count), yBuf.subarray(0, count), options)
      const absR = Math.abs(res.pcorr)
      if (res.pValue <= 0.05 && absR >= 0.4) {
        const existing = related.get(target[0])
        if (
          existing &&
          (res.pValue > existing.pValue ||
            (res.pValue === existing.pValue && absR <= existing.absR))
        ) {
          continue
        }
        const latest = getLatestRecordedValue(target)
        if (!latest) continue
        const unit = target[2] || ''
        const dateNote =
          latest.index < target[1].length - 1 && formattedLabels[latest.index]
            ? ` on ${formattedLabels[latest.index]}`
            : ''
        related.set(target[0], {
          line: `- ${target[0]}: ${latest.value}${unit ? ` ${unit}` : ''}${dateNote} (Correlation: ${res.pcorr.toFixed(2)}, P-Value: ${res.pValue.toFixed(4)})`,
          pValue: res.pValue,
          absR,
        })
      }
    }
  }

  if (related.size === 0) return undefined
  return (
    'Related Biomarkers (Significant Correlations):\n' +
    Array.from(related.values(), (item) => item.line).join('\n')
  )
}

export async function askBiomarkerAnalysis({
  selected,
  fullData,
  nonInferredData,
  apiKey,
  model,
  filterTag,
  signal,
}: AskBiomarkerAnalysisParams): Promise<string> {
  const selectedSet = new Set(selected)
  const pairs: string[] = []
  const prevPairs: string[] = []
  const seenSelected = new Set<string>()
  const prevDates = new Set<string>()
  const defaultPrevDate =
    formattedLabels.length >= 2 ? formattedLabels[formattedLabels.length - 2] : ''

  for (let i = 0; i < fullData.length; i++) {
    const entry = fullData[i]
    const key = entry[0]
    if (selectedSet.has(key) && !seenSelected.has(key)) {
      seenSelected.add(key)
      const values = entry[1]
      const unit = entry[2] || ''
      const latest = getLatestRecordedValue(entry)
      if (latest) {
        const dateNote =
          latest.index < values.length - 1 && formattedLabels[latest.index]
            ? ` (${formattedLabels[latest.index]})`
            : ''
        pairs.push(`${key} ${latest.value}${unit ? ` ${unit}` : ''}${dateNote}`.trim())
        // Find most recent prior recorded value before `latest.index`
        for (let p = latest.index - 1; p >= 0; p--) {
          if (entry[3]?.inferredIndices?.[p]) continue
          const prev = values[p]
          if (isRecordedValue(prev)) {
            if (formattedLabels[p]) {
              prevDates.add(formattedLabels[p])
            }
            const prevDate = formattedLabels[p] ? ` (${formattedLabels[p]})` : ''
            prevPairs.push(`${key} ${prev}${unit ? ` ${unit}` : ''}${prevDate}`.trim())
            break
          }
        }
      } else {
        pairs.push(`${key} N/A`)
      }
    }
  }

  const prevLabel =
    prevDates.size === 1 && defaultPrevDate && prevDates.has(defaultPrevDate)
      ? `Previous draw (${defaultPrevDate})`
      : prevDates.size === 1
        ? `Previous draw (${[...prevDates][0]})`
        : 'Previous recorded draw'

  const relatedContext = buildRelatedContext(selectedSet, fullData, nonInferredData)
  return askBioMarkers(
    pairs,
    apiKey,
    model,
    filterTag,
    prevPairs,
    relatedContext,
    prevLabel,
    signal,
  )
}
