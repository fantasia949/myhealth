import { memo, useMemo } from 'react'
import { useAtomValue } from 'jotai'
import { dataMapAtom } from '../../../atom/dataAtom'
import { correlationMethodAtom, effectiveCorrelationRangeAtom } from '../../../atom/correlationAtom'
import { CHART_PALETTE } from '../../../config/chartPalette'
import { DARK_TOOLTIP_STYLE, SAVE_AS_IMAGE_TOOLBOX } from '../../../config/echarts'
import { formattedLabels } from '../../../data'
import { CorrelationResult } from '../types'
import { calculatePearson, parseFiniteNumber, rankData } from '../../../processors/stats'
import type { NoteRecord } from '../../../types/notes'
import { escapeHtml } from '../../../utils/escapeHtml'
import { selectTopK } from '../../../utils/format'
import EChart from '../../../components/charts/EChart'

interface BumpChartProps {
  targetBiomarker: string
  correlations: CorrelationResult[]
  noteValues: NoteRecord[]
}

export default memo(({ targetBiomarker, correlations, noteValues }: BumpChartProps) => {
  const dataMap = useAtomValue(dataMapAtom)
  const method = useAtomValue(correlationMethodAtom)
  const { startIndex, endIndex } = useAtomValue(effectiveCorrelationRangeAtom)

  const options = useMemo(() => {
    // Only proceed if we have a target biomarker and correlated supplements
    if (!targetBiomarker || !correlations || correlations.length === 0) return {}

    const topCorrelations = selectTopK(correlations, 5, (c) => Math.abs(c.rho))

    if (topCorrelations.length === 0) return {}

    const biomarkerEntry = dataMap.get(targetBiomarker)
    const rawValues = biomarkerEntry?.[1]
    if (!rawValues) return {}
    const inferredIndices = biomarkerEntry?.[3]?.inferredIndices

    const rangeStart = Math.max(0, startIndex)
    const rangeEnd = Math.min(
      formattedLabels.length - 1,
      rawValues.length - 1,
      noteValues.length - 1,
      endIndex,
    )
    const rangeLen = Math.max(0, rangeEnd - rangeStart + 1)
    const validIndices = new Int32Array(rangeLen)
    const validRawValues = new Float64Array(rangeLen)
    let validCount = 0
    for (let i = rangeStart; i <= rangeEnd; i++) {
      if (inferredIndices?.[i]) continue
      const num = parseFiniteNumber(rawValues[i])
      if (!Number.isNaN(num)) {
        validIndices[validCount] = i
        validRawValues[validCount] = num
        validCount++
      }
    }
    const count = validCount

    // Create binary vectors for top supplements over the entire valid length
    const suppVectors = new Map<string, Int8Array>()
    for (let j = 0; j < topCorrelations.length; j++) {
      suppVectors.set(topCorrelations[j].name, new Int8Array(count))
    }

    for (let k = 0; k < count; k++) {
      const i = validIndices[k]
      const note = noteValues[i]
      if (note && note.supps) {
        for (let j = 0; j < note.supps.length; j++) {
          const supp = note.supps[j]
          const vector = suppVectors.get(supp)
          if (vector) {
            vector[k] = 1
          }
        }
      }
    }

    // Dynamic number of windows based on actual valid data points to ensure enough data per window.
    // stats.ts returns r=0/p=1 when n <= 2, so require at least 2 windows of >= 3 points (>= 6 points).
    if (count < 6) return {}

    let numWindowsDynamic = 2
    if (count >= 30) {
      numWindowsDynamic = 5
    } else if (count >= 12) {
      numWindowsDynamic = 3
    }
    const windowLabelsDynamic: string[] = []

    const getWindowEndIdx = (index: number) =>
      index === numWindowsDynamic - 1
        ? count
        : Math.floor(((index + 1) * count) / numWindowsDynamic)

    const windowedRanksMap = new Map<string, ({ value: number; rho: number } | null)[]>()
    for (let i = 0; i < topCorrelations.length; i++) {
      windowedRanksMap.set(topCorrelations[i].name, [])
    }

    const validRawSlice = validRawValues.subarray(0, count)

    for (let w = 0; w < numWindowsDynamic; w++) {
      // Use floating point division to distribute elements evenly across windows
      const startIdxInValid = Math.floor((w * count) / numWindowsDynamic)
      const endIdxInValid = getWindowEndIdx(w)

      const windowValidIndices = validIndices.subarray(startIdxInValid, endIdxInValid)
      const windowCount = windowValidIndices.length

      // Map to a unique string value to bypass category duplication,
      // and use a formatter to display the clean label.
      windowLabelsDynamic.push(String(w))

      if (windowCount < 3) {
        for (let i = 0; i < topCorrelations.length; i++) {
          windowedRanksMap.get(topCorrelations[i].name)?.push(null)
        }
        continue
      }

      const windowRawSlice = validRawSlice.subarray(startIdxInValid, endIdxInValid)
      let hasBiomarkerVariation = false
      const firstBioVal = windowRawSlice[0]
      for (let i = 1; i < windowCount; i++) {
        if (windowRawSlice[i] !== firstBioVal) {
          hasBiomarkerVariation = true
          break
        }
      }
      if (!hasBiomarkerVariation) {
        for (let i = 0; i < topCorrelations.length; i++) {
          windowedRanksMap.get(topCorrelations[i].name)?.push(null)
        }
        continue
      }

      const windowBiomarkerVec = method === 'pearson' ? windowRawSlice : rankData(windowRawSlice)

      const numCorrelations = topCorrelations.length
      const windowRhos: { name: string; rho: number | null }[] = []

      for (let c = 0; c < numCorrelations; c++) {
        const suppName = topCorrelations[c].name
        const fullVector = suppVectors.get(suppName)
        if (!fullVector) continue

        // ⚡ Bolt Optimization: Use subarray to create a zero-copy view of the TypedArray
        // instead of re-allocating and copying a new Int8Array for every window.
        const suppVector = fullVector.subarray(startIdxInValid, endIdxInValid)

        let hasSuppVariation = false
        const firstVal = suppVector[0]
        for (let i = 1; i < windowCount; i++) {
          if (suppVector[i] !== firstVal) {
            hasSuppVariation = true
            break
          }
        }

        if (!hasSuppVariation) {
          windowRhos.push({ name: suppName, rho: null })
        } else {
          const result = calculatePearson(windowBiomarkerVec, suppVector, {
            alpha: 0.05,
            alternative: 'two-sided',
          })
          windowRhos.push({
            name: suppName,
            rho: Number.isFinite(result.pcorr) ? Math.abs(result.pcorr) : null,
          })
        }
      }

      // ⚡ Bolt Optimization: Replaced O(N log N) Array.sort() with a fast insertion sort
      // Since windowRhos length is bounded to 5, a manual sort avoids closure allocation
      // and standard library overhead inside the window processing loop. Nulls sort last.
      for (let i = 1; i < windowRhos.length; i++) {
        let j = i
        while (j > 0) {
          const prevRho = windowRhos[j - 1].rho
          const currRho = windowRhos[j].rho
          if (currRho === null || (prevRho !== null && prevRho >= currRho)) break
          const temp = windowRhos[j]
          windowRhos[j] = windowRhos[j - 1]
          windowRhos[j - 1] = temp
          j--
        }
      }

      // Assign ranks (1 to 5); omit only entries with null rho (no variation)
      let currentRank = 1
      for (let i = 0; i < windowRhos.length; i++) {
        const wr = windowRhos[i]
        const currentRanks = windowedRanksMap.get(wr.name)
        if (!currentRanks) continue

        if (wr.rho === null) {
          currentRanks.push(null)
        } else {
          const prevRho = i > 0 ? windowRhos[i - 1].rho : null
          if (prevRho !== null && Math.abs(wr.rho - prevRho) < 1e-9) {
            // Same rank as previous
          } else {
            currentRank = i + 1
          }
          currentRanks.push({ value: currentRank, rho: wr.rho })
        }
      }
    }

    let hasAnyRank = false
    for (const ranks of windowedRanksMap.values()) {
      for (let i = 0; i < ranks.length; i++) {
        if (ranks[i] !== null) {
          hasAnyRank = true
          break
        }
      }
      if (hasAnyRank) break
    }
    if (!hasAnyRank) return {}

    // Optimization: Replace chained .map() with classic for-loop and push to avoid holey arrays
    const series = []
    const legendData = []
    for (let i = 0; i < topCorrelations.length; i++) {
      const supp = topCorrelations[i]
      legendData.push(supp.name)
      series.push({
        name: supp.name,
        type: 'line',
        smooth: true,
        connectNulls: false,
        symbol: 'circle',
        symbolSize: 8,
        lineStyle: {
          width: 4,
        },
        data: windowedRanksMap.get(supp.name),
      })
    }

    const xAxisData = windowLabelsDynamic
    const metricLabel = method === 'pearson' ? '|r|' : '|ρ|'

    const getWindowLabelRange = (index: number) => {
      const clamped = Math.max(0, Math.min(numWindowsDynamic - 1, index))
      const endIdx = getWindowEndIdx(clamped)
      const startIdx = Math.floor((clamped * count) / numWindowsDynamic)
      const startLabel = formattedLabels[validIndices[startIdx]] || ''
      const endLabel = formattedLabels[validIndices[endIdx - 1] ?? validIndices[startIdx]] || ''
      return startLabel && endLabel && startLabel !== endLabel
        ? `${startLabel} – ${endLabel}`
        : endLabel || startLabel
    }

    return {
      backgroundColor: 'transparent',
      color: CHART_PALETTE,
      tooltip: {
        trigger: 'axis',
        confine: true,
        ...DARK_TOOLTIP_STYLE,
        formatter: (params: unknown) => {
          const pArray = (Array.isArray(params) ? params : params ? [params] : []) as {
            axisValue?: string
            value?: number
            data?: { value?: number; rho?: number } | null
            marker?: string
            seriesName?: string
          }[]
          if (pArray.length === 0 || !pArray[0]) return ''
          const index = parseInt(String(pArray[0].axisValue ?? ''), 10)
          if (Number.isNaN(index)) return ''
          const rangeLabel = getWindowLabelRange(index)
          let tooltipStr = `<strong>${escapeHtml(rangeLabel)}</strong> (two-sided ${metricLabel})`
          const rankedItems: typeof pArray = []
          for (let i = 0; i < pArray.length; i++) {
            const p = pArray[i]
            if (typeof p?.value === 'number' && Number.isFinite(p.value) && p.value <= 5) {
              rankedItems.push(p)
            }
          }
          rankedItems.sort((a, b) => (a.value ?? Infinity) - (b.value ?? Infinity))
          for (let i = 0; i < rankedItems.length; i++) {
            const p = rankedItems[i]
            const rhoVal =
              typeof p.data?.rho === 'number' && Number.isFinite(p.data.rho)
                ? ` (${metricLabel}=${p.data.rho.toFixed(2)})`
                : ''
            tooltipStr += `<br/>${p.marker ?? ''} ${escapeHtml(p.seriesName ?? '')}: Rank <strong>${escapeHtml(p.value)}</strong>${rhoVal}`
          }
          return tooltipStr
        },
      },
      toolbox: SAVE_AS_IMAGE_TOOLBOX,
      legend: {
        type: 'scroll',
        data: legendData,
        bottom: 0,
        textStyle: { color: '#ccc' },
      },
      grid: {
        top: 28,
        left: 16,
        right: 20,
        bottom: 48,
        containLabel: true,
      },
      xAxis: {
        type: 'category',
        data: xAxisData,
        boundaryGap: false,
        axisLine: { lineStyle: { color: '#555' } },
        splitLine: { show: false },
        axisLabel: {
          formatter: (_value: string, index: number) => getWindowLabelRange(index),
        },
      },
      yAxis: {
        type: 'value',
        inverse: true, // Rank 1 at the top
        min: 1,
        max: Math.min(5, topCorrelations.length),
        interval: 1,
        axisLine: { lineStyle: { color: '#555' } },
        splitLine: { show: false }, // Remove horizontal grid lines
        axisLabel: { formatter: 'Rank {value}' },
      },
      series: series,
    }
  }, [targetBiomarker, correlations, dataMap, noteValues, method, startIndex, endIndex])

  if (Object.keys(options).length === 0) {
    return (
      <div className="w-full mt-8 text-center text-gray-400" role="status" aria-live="polite">
        <h3 className="text-sm mb-2 uppercase tracking-wider">Correlation Ranking Over Time</h3>
        <p className="mt-4 text-sm italic">Insufficient data for timeline</p>
      </div>
    )
  }

  return (
    <div className="w-full mt-8">
      <h3 className="text-gray-400 text-sm mb-2 text-center uppercase tracking-wider">
        Correlation Ranking Over Time
      </h3>
      <div
        role="region"
        aria-label={`Supplement correlation ranking over time for ${targetBiomarker}`}
      >
        <EChart
          option={options}
          style={{ height: 350, width: '100%' }}
          notMerge={true}
          theme="dark"
        />
      </div>
    </div>
  )
})
