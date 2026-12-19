import React, { useMemo, useState } from 'react'
import ReactECharts from 'echarts-for-react'
import { EChartsOption } from 'echarts'
import { useAtomValue } from 'jotai'
import { nonInferredDataAtom } from '../../../atom/dataAtom'
import { correlationMethodAtom } from '../../../atom/correlationAtom'
import { calculatePearson, calculateSpearman, parseFiniteNumber } from '../../../processors/stats'
import { CORRELATION_EXCLUDED_BIOMARKERS } from '../../../config/correlations'
import { CHART_PALETTE } from '../../../config/chartPalette'
import { escapeHtml } from '../../../utils/escapeHtml'

interface KeystoneCentralityScatterProps {
  target: string
}

export default React.memo(function KeystoneCentralityScatter({
  target,
}: KeystoneCentralityScatterProps) {
  const [showOptimal, setShowOptimal] = useState(false)
  const data = useAtomValue(nonInferredDataAtom)
  const method = useAtomValue(correlationMethodAtom)

  const baseData = useMemo(() => {
    if (!Array.isArray(data) || data.length === 0) return []

    const validData = data.filter((d) => !CORRELATION_EXCLUDED_BIOMARKERS.includes(d[0]))
    const n = validData.length

    if (n < 2) return []

    const results: { name: string; centrality: number; oorFrequency: number }[] = []

    let maxLen = 0
    for (let i = 0; i < n; i++) {
      const len = validData[i][1].length
      if (len > maxLen) maxLen = len
    }
    const parsedSource = new Float64Array(maxLen)
    const validSourceIndices = new Int32Array(maxLen)
    const xPair = new Float64Array(maxLen)
    const yPair = new Float64Array(maxLen)
    const corrOptions = { alpha: 0.05, alternative: 'two-sided' as const }

    for (let i = 0; i < n; i++) {
      const sourceItem = validData[i]
      const sourceName = sourceItem[0]
      const sourceValues = sourceItem[1]
      const extra = sourceItem[3]

      // Un-ranged biomarkers have no reference bounds, so skip them from OOR frequency plot
      if (!extra.range) continue

      let oorCount = 0
      const optimality = extra.optimality
      let totalValidOOR = 0
      let validSourceCount = 0

      for (let k = 0; k < sourceValues.length; k++) {
        const num = parseFiniteNumber(sourceValues[k])
        if (!Number.isNaN(num)) {
          parsedSource[k] = num
          validSourceIndices[validSourceCount++] = k
          if (optimality && optimality.length > 0) {
            totalValidOOR++
            if (optimality[k]) {
              oorCount++
            }
          }
        }
      }

      if (totalValidOOR < 4) continue

      const oorFrequency = (oorCount / totalValidOOR) * 100

      // Compute Centrality
      let sumAbsCorr = 0
      let validCorrelations = 0

      for (let j = 0; j < n; j++) {
        if (i === j) continue // Exclude self

        const targetItem = validData[j]
        const targetValues = targetItem[1]
        let count = 0
        let xMin = Infinity
        let xMax = -Infinity
        let yMin = Infinity
        let yMax = -Infinity

        for (let k = 0; k < validSourceCount; k++) {
          const idx = validSourceIndices[k]
          const tNum = parseFiniteNumber(targetValues[idx])
          if (!Number.isNaN(tNum)) {
            const sNum = parsedSource[idx]
            xPair[count] = sNum
            yPair[count] = tNum
            if (sNum < xMin) xMin = sNum
            if (sNum > xMax) xMax = sNum
            if (tNum < yMin) yMin = tNum
            if (tNum > yMax) yMax = tNum
            count++
          }
        }

        if (count >= 4 && xMax > xMin && yMax > yMin) {
          const xSlice = xPair.subarray(0, count)
          const ySlice = yPair.subarray(0, count)
          const result =
            method === 'pearson'
              ? calculatePearson(xSlice, ySlice, corrOptions)
              : calculateSpearman(xSlice, ySlice, corrOptions)
          const absCorr = Math.abs(result.pcorr)
          if (Number.isFinite(absCorr)) {
            sumAbsCorr += absCorr
            validCorrelations++
          }
        }
      }

      const centrality = validCorrelations > 0 ? sumAbsCorr / validCorrelations : 0

      results.push({
        name: sourceName,
        centrality,
        oorFrequency,
      })
    }

    return results
  }, [data, method])

  const chartData = useMemo(() => {
    const filtered: {
      name: string
      centrality: number
      oorFrequency: number
      isTarget: boolean
    }[] = []
    for (let i = 0; i < baseData.length; i++) {
      const item = baseData[i]
      if (!showOptimal && item.oorFrequency === 0) continue
      filtered.push({
        name: item.name,
        centrality: item.centrality,
        oorFrequency: item.oorFrequency,
        isTarget: item.name === target,
      })
    }
    return filtered
  }, [baseData, target, showOptimal])

  const option = useMemo<EChartsOption>(() => {
    if (chartData.length === 0) return {}
    const metricSymbol = method === 'pearson' ? 'r' : 'ρ'

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'item',
        confine: true,
        formatter: (params: any) => {
          const data = params.data
          return `
            <div style="font-weight:bold;margin-bottom:4px;">${escapeHtml(data.name)}</div>
            Centrality: ${data.value[0].toFixed(3)}<br/>
            Out-of-Range: ${data.value[1].toFixed(1)}%
          `
        },
        backgroundColor: '#1f2937',
        borderColor: '#374151',
        textStyle: { color: '#f3f4f6' },
      },
      grid: {
        top: 24,
        right: 40,
        bottom: 40,
        left: 50,
        containLabel: true,
      },
      xAxis: {
        type: 'value',
        name: `Centrality (Avg |${metricSymbol}|)`,
        nameLocation: 'middle',
        nameGap: 30,
        splitLine: {
          lineStyle: { color: '#333', type: 'dashed' },
        },
        axisLabel: { color: '#9ca3af' },
        nameTextStyle: { color: '#9ca3af' },
      },
      yAxis: {
        type: 'value',
        name: 'Out-of-Range Freq (%)',
        nameLocation: 'middle',
        nameGap: 35,
        splitLine: {
          lineStyle: { color: '#333', type: 'dashed' },
        },
        axisLabel: { color: '#9ca3af' },
        nameTextStyle: { color: '#9ca3af' },
      },
      series: [
        {
          type: 'scatter',
          data: (() => {
            // ⚡ Bolt Optimization: Replace chained .map() with classic for-loop
            // to avoid closure allocation per render and speed up ECharts data mapping.
            const dataLen = chartData.length
            const mappedData = []
            for (let i = 0; i < dataLen; i++) {
              const item = chartData[i]
              mappedData.push({
                name: item.name,
                value: [item.centrality, item.oorFrequency],
                itemStyle: {
                  color: item.isTarget ? '#3b82f6' : CHART_PALETTE[1],
                  opacity: item.isTarget ? 1 : 0.6,
                  borderColor: item.isTarget ? '#60a5fa' : 'transparent',
                  borderWidth: item.isTarget ? 2 : 0,
                },
                symbolSize: item.isTarget ? 14 : 10,
              })
            }
            return mappedData
          })(),
        },
      ],
    }
  }, [chartData, method])

  if (baseData.length === 0) {
    return (
      <div
        className="flex items-center justify-center h-[400px] text-gray-400 text-sm"
        role="status"
        aria-live="polite"
      >
        Not enough data to compute centrality.
      </div>
    )
  }

  return (
    <div className="flex flex-col">
      <div className="flex justify-end items-center gap-2 px-2 pb-1">
        <input
          type="checkbox"
          id="showOptimal"
          checked={showOptimal}
          onChange={(e) => setShowOptimal(e.target.checked)}
          className="rounded border-gray-600 bg-dark-bg text-blue-500 focus:ring-blue-500 focus:ring-offset-gray-900 cursor-pointer"
        />
        <label htmlFor="showOptimal" className="text-xs text-gray-400 cursor-pointer select-none">
          Show 100% Optimal Biomarkers
        </label>
      </div>
      {chartData.length === 0 ? (
        <div
          className="flex items-center justify-center h-[360px] text-gray-400 text-sm"
          role="status"
          aria-live="polite"
        >
          All ranged biomarkers are 100% optimal. Enable &ldquo;Show 100% Optimal Biomarkers&rdquo;
          to view them.
        </div>
      ) : (
        <div role="img" aria-label={`Keystone centrality scatter plot for ${target}`}>
          <ReactECharts
            option={option}
            style={{ height: '400px', width: '100%' }}
            theme="dark"
            notMerge={true}
            lazyUpdate={true}
          />
        </div>
      )}
    </div>
  )
})
