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
      !d[0].startsWith('HOMA') &&
      !d[0].startsWith('eGFR') &&
      !d[0].startsWith('SL ')
    ) {
      candidates.push(d)
    }
  }

  const related = new Map<string, string>()
  const options = { alpha: 0.05, alternative: 'two-sided' } as const
  let maxLen = 0
  for (let i = 0; i < fullData.length; i++) {
    if (fullData[i][1].length > maxLen) maxLen = fullData[i][1].length
  }
  const xBuf = new Float64Array(maxLen)
  const yBuf = new Float64Array(maxLen)

  for (const source of selectedEntries) {
    const sourceValues = source[1]
    for (const target of candidates) {
      if (related.has(target[0])) continue
      const targetValues = target[1]
      const len = Math.min(sourceValues.length, targetValues.length)
      let count = 0
      for (let k = 0; k < len; k++) {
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
      if (res.pValue <= 0.05 && Math.abs(res.pcorr) >= 0.4) {
        const val = target[1][target[1].length - 1]
        if (val === null || val === undefined || (val as unknown) === '') continue
        const unit = target[2] || ''
        related.set(
          target[0],
          `- ${target[0]}: ${val} ${unit} (Correlation: ${res.pcorr.toFixed(2)}, P-Value: ${res.pValue.toFixed(4)})`,
        )
      }
    }
  }

  if (related.size === 0) return undefined
  return (
    'Related Biomarkers (Significant Correlations):\n' + Array.from(related.values()).join('\n')
  )
}

export async function askBiomarkerAnalysis({
  selected,
  fullData,
  nonInferredData,
  apiKey,
  model,
  filterTag,
}: AskBiomarkerAnalysisParams): Promise<string> {
  const selectedSet = new Set(selected)
  const pairs: string[] = []
  const prevPairs: string[] = []
  const seenSelected = new Set<string>()

  for (let i = 0; i < fullData.length; i++) {
    const entry = fullData[i]
    const key = entry[0]
    if (selectedSet.has(key) && !seenSelected.has(key)) {
      seenSelected.add(key)
      const values = entry[1]
      const unit = entry[2] || ''
      const latest = values[values.length - 1]
      if (latest !== null && latest !== undefined && String(latest).trim() !== '') {
        pairs.push(`${key} ${latest} ${unit}`.trim())
      } else {
        pairs.push(`${key} N/A`)
      }
      if (values.length > 1) {
        const prev = values[values.length - 2]
        if (prev !== null && prev !== undefined && String(prev).trim() !== '') {
          prevPairs.push(`${key} ${prev} ${unit}`.trim())
        }
      }
    }
  }

  const relatedContext = buildRelatedContext(selectedSet, fullData, nonInferredData)
  return askBioMarkers(pairs, apiKey, model, filterTag, prevPairs, relatedContext)
}
