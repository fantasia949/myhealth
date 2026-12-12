import { calculateSpearmanRanked } from '../../processors/stats'
import { askBioMarkers } from '../../service/askAI'
import type { BioMarker } from '../../types/biomarker'

interface AskBiomarkerAnalysisParams {
  selected: string[]
  visibleData: BioMarker[]
  fullData: BioMarker[]
  nonInferredData: BioMarker[]
  rankedDataMap: Map<string, Float64Array>
  apiKey: string | null
  model: string
  filterTag: string | null
}

function buildRelatedContext(
  selectedSet: Set<string>,
  fullData: BioMarker[],
  nonInferredData: BioMarker[],
  rankedDataMap: Map<string, Float64Array>,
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

  for (const source of selectedEntries) {
    const sourceRanks = rankedDataMap.get(source[0])
    if (!sourceRanks) continue
    for (const target of candidates) {
      if (related.has(target[0])) continue
      const targetRanks = rankedDataMap.get(target[0])
      if (!targetRanks) continue
      const res = calculateSpearmanRanked(sourceRanks, targetRanks, options)
      if (res.pValue <= 0.05 && Math.abs(res.statistic) >= 0.4) {
        const val = target[1][target[1].length - 1]
        if (!val) continue
        const unit = target[2] || ''
        related.set(
          target[0],
          `- ${target[0]}: ${val} ${unit} (Correlation: ${res.statistic.toFixed(2)}, P-Value: ${res.pValue.toFixed(4)})`,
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
  visibleData,
  fullData,
  nonInferredData,
  rankedDataMap,
  apiKey,
  model,
  filterTag,
}: AskBiomarkerAnalysisParams): Promise<string> {
  const selectedSet = new Set(selected)
  const pairs: string[] = []
  const prevPairs: string[] = []

  for (let i = 0; i < visibleData.length; i++) {
    const entry = visibleData[i]
    const key = entry[0]
    if (selectedSet.has(key)) {
      const values = entry[1]
      const unit = entry[2] || ''
      pairs.push(`${key} ${values[values.length - 1]} ${unit}`)
      if (values.length > 1) {
        prevPairs.push(`${key} ${values[values.length - 2]} ${unit}`)
      }
    }
  }

  const relatedContext = buildRelatedContext(selectedSet, fullData, nonInferredData, rankedDataMap)
  return askBioMarkers(pairs, apiKey, model, filterTag, prevPairs, relatedContext)
}
