import React, { useMemo } from 'react'
import EChart from './EChart'
import { useAtomValue } from 'jotai'
import { nonInferredDataAtom, rankedDataMapAtom } from '../../atom/dataAtom'
import { labels, formattedLabels } from '../../data'
import { CHART_PALETTE } from '../../config/chartPalette'
import { DARK_TOOLTIP_STYLE } from '../../config/echarts'
import { parseFiniteNumber } from '../../processors/stats'
import { escapeHtml } from '../../utils/escapeHtml'

// Longitudinal Rank Inversion Parallel Coordinates Chart component
const LongitudinalRankParallel = React.memo(() => {
  const nonInferredData = useAtomValue(nonInferredDataAtom)
  const rankedDataMap = useAtomValue(rankedDataMapAtom)

  // 1. Calculate Coefficient of Variation (CV) for each measured biomarker
  const volatileBiomarkers = useMemo(() => {
    if (!nonInferredData || nonInferredData.length === 0) return []

    const candidates: { name: string; unit: string; cv: number; values: (number | null)[] }[] = []

    for (let i = 0; i < nonInferredData.length; i++) {
      const entry = nonInferredData[i]
      const name = entry[0]
      const rawValues = entry[1]
      const inferredIndices = entry[3]?.inferredIndices
      const unit = entry[2] || ''

      // Filter to get valid measured numbers
      const validValues: number[] = []
      const processedValues: (number | null)[] = []
      for (let j = 0; j < rawValues.length; j++) {
        if (inferredIndices?.[j]) {
          processedValues.push(null)
          continue
        }
        const num = parseFiniteNumber(rawValues[j])
        if (!Number.isNaN(num)) {
          validValues.push(num)
          processedValues.push(num)
          continue
        }
        processedValues.push(null)
      }

      if (validValues.length < 3) continue

      // Calculate Mean
      let sum = 0
      for (let j = 0; j < validValues.length; j++) {
        sum += validValues[j]
      }
      const mean = sum / validValues.length

      if (mean === 0) continue

      // Calculate Standard Deviation (SD)
      let sumSqDiff = 0
      for (let j = 0; j < validValues.length; j++) {
        const diff = validValues[j] - mean
        sumSqDiff += diff * diff
      }
      const sd = validValues.length > 1 ? Math.sqrt(sumSqDiff / (validValues.length - 1)) : 0

      // Coefficient of Variation (CV)
      const cv = sd / Math.abs(mean)

      // Only include if there is some variation
      if (cv > 0) {
        candidates.push({ name, unit, cv, values: processedValues })
      }
    }

    // Sort by CV descending to get top 10 most volatile
    candidates.sort((a, b) => b.cv - a.cv)
    return candidates.slice(0, 10)
  }, [nonInferredData])

  // Map for fast lookup in tooltip formatter
  const volatileMap = useMemo(() => {
    const map = new Map<string, (typeof volatileBiomarkers)[0]>()
    for (let i = 0; i < volatileBiomarkers.length; i++) {
      map.set(volatileBiomarkers[i].name, volatileBiomarkers[i])
    }
    return map
  }, [volatileBiomarkers])

  // 2. Build the Parallel Coordinates options
  const option = useMemo(() => {
    if (volatileBiomarkers.length === 0) return {}

    // Calculate label step to prevent date label crowding at the bottom of parallel axes
    const labelStep = labels.length > 12 ? Math.ceil(labels.length / 8) : 1

    // Axis represents dates (oldest to newest)
    // ⚡ Bolt Optimization: Replace labels.map() with a classic for-loop to avoid closure allocation
    const parallelAxis = []
    for (let idx = 0; idx < labels.length; idx++) {
      const label = labels[idx]
      const displayDate = formattedLabels[idx] || label
      // Only display date name on spaced interval axes to prevent horizontal text truncation/overlap
      const lastIdx = labels.length - 1
      const showName =
        idx === 0 || idx === lastIdx || (idx % labelStep === 0 && lastIdx - idx >= labelStep)

      parallelAxis.push({
        dim: idx,
        name: showName ? displayDate : '',
        type: 'value' as const,
        min: 0,
        max: 100,
        nameLocation: 'start' as const,
        nameRotate: 30,
        axisLabel: {
          show: idx === 0,
          formatter: (val: number) => (val === 0 ? 'Low' : val === 100 ? 'High' : ''),
          fontSize: 10,
          color: '#9ca3af',
        },
        axisTick: {
          show: false,
        },
      })
    }

    // Series represents line data for each biomarker
    // ⚡ Bolt Optimization: Combine legendData, seriesData and series creation into a single loop
    const legendData = []
    const series = []

    for (let i = 0; i < volatileBiomarkers.length; i++) {
      const bm = volatileBiomarkers[i]
      const ranks = rankedDataMap.get(bm.name)
      const name = bm.name

      legendData.push(name)

      // Hoist minRank and maxRank calculations outside the date iteration loop
      // to avoid O(N^2) complexity.
      let minRank = 0
      let maxRank = 0
      let hasValidRanks = false
      if (ranks) {
        let validCount = 0
        let localMin = Infinity
        let localMax = -Infinity
        for (let rIdx = 0; rIdx < ranks.length; rIdx++) {
          const r = ranks[rIdx]
          if (!Number.isNaN(r)) {
            validCount++
            if (r < localMin) localMin = r
            if (r > localMax) localMax = r
          }
        }
        if (validCount > 1) {
          hasValidRanks = true
          minRank = localMin
          maxRank = localMax
        }
      }

      // Create an array aligned with each date
      // ⚡ Bolt Optimization: Replace labels.map() with a classic for-loop
      const dataLine = []
      for (let dateIdx = 0; dateIdx < labels.length; dateIdx++) {
        const rawVal = bm.values[dateIdx]
        if (rawVal === null || rawVal === undefined || Number.isNaN(rawVal) || !ranks) {
          dataLine.push('-') // ECharts missing value sentinel to leave gap
          continue
        }

        // Convert Spearman rank back to percentile relative to its own history
        // ranks is a Float64Array aligned with the same rawValues length (and dates)
        const rankVal = ranks[dateIdx]
        if (Number.isNaN(rankVal)) {
          dataLine.push('-')
          continue
        }

        if (!hasValidRanks) {
          dataLine.push('-')
          continue
        }

        // Prevent division by zero
        if (maxRank === minRank) {
          dataLine.push(50)
          continue
        }

        // Percentile from 0 to 100
        const pct = ((rankVal - minRank) / (maxRank - minRank)) * 100
        dataLine.push(Math.round(pct))
      }

      series.push({
        name: name,
        type: 'parallel',
        lineStyle: {
          width: 2.5,
          opacity: 0.7,
        },
        emphasis: {
          lineStyle: {
            width: 4.5,
            opacity: 1,
          },
        },
        data: [{ name: name, value: dataLine }],
      })
    }

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'item',
        confine: true,
        ...DARK_TOOLTIP_STYLE,
        formatter: (params: unknown) => {
          const p = params as {
            seriesName?: string
            name?: string
            color?: string
            value?: unknown
            data?: { name?: string; value?: unknown }
          }
          const bmName = p.seriesName || p.name || p.data?.name || ''
          let valArray: unknown[] = []
          if (Array.isArray(p.value)) {
            valArray = p.value
          } else if (Array.isArray(p.data?.value)) {
            valArray = p.data.value
          }
          const bmObj = volatileMap.get(bmName)
          const unitStr = bmObj && bmObj.unit ? ` ${escapeHtml(bmObj.unit)}` : ''

          const measuredRows: string[] = []
          for (let idx = labels.length - 1; idx >= 0; idx--) {
            const label = labels[idx]
            const val = valArray[idx]
            if (val === '-' || val === null || val === undefined || Number.isNaN(val)) {
              continue
            }
            const dateStr = escapeHtml(formattedLabels[idx] || label)
            const rawVal = bmObj ? bmObj.values[idx] : null
            const rawValStr =
              rawVal !== null && rawVal !== undefined && Number.isFinite(rawVal)
                ? `${Math.abs(rawVal) > 0 && Math.abs(rawVal) < 0.1 ? rawVal.toPrecision(3) : rawVal.toFixed(2)}${unitStr}`
                : 'N/A'
            measuredRows.push(`${dateStr}: <strong>${escapeHtml(val)}%</strong> (${rawValStr})`)
          }

          const headerColor =
            typeof p.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(p.color) ? p.color : '#60a5fa'
          let tooltipHtml = `<strong style="color: ${headerColor}">${escapeHtml(bmName || 'Biomarker')}</strong><br/>`
          if (measuredRows.length === 0) {
            return `${tooltipHtml}<span style="color:#888">No Measurements</span>`
          }
          const maxRows = 10
          const shown = measuredRows.slice(0, maxRows)
          tooltipHtml += shown.join('<br/>')
          if (measuredRows.length > maxRows) {
            tooltipHtml += `<br/><span style="color:#888">…and ${measuredRows.length - maxRows} earlier dates</span>`
          }
          return tooltipHtml
        },
      },
      legend: {
        top: 'bottom',
        data: legendData,
        textStyle: {
          color: '#ccc',
          fontSize: 11,
        },
        type: 'scroll',
      },
      parallelAxis,
      parallel: {
        left: '8%',
        right: '8%',
        bottom: '16%',
        top: '14%',
        parallelAxisDefault: {
          type: 'value',
          nameTextStyle: {
            color: '#aaa',
            fontSize: 10,
            width: 80,
            overflow: 'truncate',
          },
          axisLine: {
            lineStyle: {
              color: '#555',
            },
          },
          axisTick: {
            show: false,
          },
          axisLabel: {
            show: false,
          },
          splitLine: {
            show: false,
          },
        },
      },
      color: CHART_PALETTE,
      series,
    }
  }, [volatileBiomarkers, rankedDataMap, volatileMap])

  if (volatileBiomarkers.length === 0) {
    return (
      <div
        className="flex flex-col items-center justify-center p-12 text-gray-300 bg-dark-bg/80 backdrop-blur-sm rounded-lg"
        role="status"
        aria-live="polite"
      >
        <span>No measured biomarkers found with sufficient historical records.</span>
      </div>
    )
  }

  return (
    <div className="w-full h-[520px] sm:h-[600px] border border-gray-700 rounded bg-dark-bg/75 backdrop-blur-sm mt-4 overflow-hidden relative flex flex-col">
      <div className="flex justify-between items-center px-4 py-2 bg-[#222222] border-b border-gray-700">
        <div>
          <h3 className="text-sm font-medium text-gray-200">Longitudinal Rank Inversion</h3>
          <p className="text-[10px] text-gray-400 mt-0.5">
            Spearman Rank Percentile over time for the top 10 most volatile biomarkers (by
            Coefficient of Variation)
          </p>
        </div>
      </div>
      <div
        className="flex-grow min-h-0 overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
        tabIndex={0}
        role="region"
        aria-label="Scrollable longitudinal rank percentile chart"
      >
        <div
          className="h-full min-w-[640px] w-full"
          role="img"
          aria-label="Longitudinal Spearman rank percentile parallel coordinates chart"
        >
          <EChart
            option={option}
            style={{ height: '100%', width: '100%' }}
            notMerge={true}
            theme="dark"
          />
        </div>
      </div>
    </div>
  )
})

export default LongitudinalRankParallel
