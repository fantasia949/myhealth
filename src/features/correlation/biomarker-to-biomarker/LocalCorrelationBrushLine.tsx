import { memo, useMemo, useState, useCallback, useRef } from 'react'
import { useAtomValue } from 'jotai'
import ReactECharts from 'echarts-for-react'
import { dataMapAtom, nonInferredDataAtom } from '../../../atom/dataAtom'
import {
  correlationAlphaAtom,
  correlationAlternativeAtom,
  correlationMethodAtom,
} from '../../../atom/correlationAtom'
import {
  calculatePearson,
  calculateSpearman,
  parseFiniteNumber,
  rankData,
} from '../../../processors/stats'
import { formattedLabels } from '../../../data'
import { CHART_PALETTE } from '../../../config/chartPalette'
import { CORRELATION_EXCLUDED_BIOMARKERS } from '../../../config/correlations'
import { escapeHtml } from '../../../utils/escapeHtml'

interface LocalCorrelationBrushLineProps {
  target: string
}

export default memo(({ target }: LocalCorrelationBrushLineProps) => {
  const nonInferredData = useAtomValue(nonInferredDataAtom)
  const dataMap = useAtomValue(dataMapAtom)
  const alpha = useAtomValue(correlationAlphaAtom)
  const alternative = useAtomValue(correlationAlternativeAtom)
  const method = useAtomValue(correlationMethodAtom)

  // Candidate biomarkers list (non-inferred, non-excluded, excluding target)
  const candidateBiomarkers = useMemo(() => {
    const list: string[] = []
    for (let i = 0; i < nonInferredData.length; i++) {
      const name = nonInferredData[i][0]
      if (name !== target && !CORRELATION_EXCLUDED_BIOMARKERS.includes(name)) {
        list.push(name)
      }
    }
    return list.sort()
  }, [nonInferredData, target])

  // Automatically select the top correlate by default
  const defaultSecondary = useMemo(() => {
    if (candidateBiomarkers.length === 0) return ''

    const options = { alpha, alternative }
    let bestName = candidateBiomarkers[0]
    let bestPVal = Infinity

    const sourceVal = dataMap.get(target)?.[1]
    if (!sourceVal) return candidateBiomarkers[0]

    const len = sourceVal.length
    const parsedSource = new Float64Array(len)
    const validIndices = new Int32Array(len)
    let count = 0
    for (let i = 0; i < len; i++) {
      const vNum = parseFiniteNumber(sourceVal[i])
      if (!Number.isNaN(vNum)) {
        parsedSource[i] = vNum
        validIndices[count++] = i
      }
    }

    const x = new Float64Array(count)
    const y = new Float64Array(count)

    for (const name of candidateBiomarkers) {
      const tVal = dataMap.get(name)?.[1]
      if (!tVal) continue

      let pairCount = 0
      for (let j = 0; j < count; j++) {
        const idx = validIndices[j]
        const tNum = parseFiniteNumber(tVal[idx])
        if (!Number.isNaN(tNum)) {
          x[pairCount] = parsedSource[idx]
          y[pairCount] = tNum
          pairCount++
        }
      }
      if (pairCount < 4) continue
      const xSlice = x.subarray(0, pairCount)
      const ySlice = y.subarray(0, pairCount)
      const res =
        method === 'pearson'
          ? calculatePearson(xSlice, ySlice, options)
          : calculateSpearman(xSlice, ySlice, options)
      if (res.pValue < bestPVal) {
        bestPVal = res.pValue
        bestName = name
      }
    }

    return bestName
  }, [candidateBiomarkers, target, method, alpha, alternative, dataMap])

  const [selectionState, setSelectionState] = useState<{ target: string; secondary: string }>({
    target,
    secondary: '',
  })
  const selectedSecondary = selectionState.target === target ? selectionState.secondary : ''
  const secondary =
    selectedSecondary && candidateBiomarkers.includes(selectedSecondary)
      ? selectedSecondary
      : defaultSecondary

  // Brush state: startIndex and endIndex in formattedLabels array
  const [brushState, setBrushState] = useState<{
    target: string
    secondary: string
    range: [number, number] | null
  }>({ target, secondary: '', range: null })
  const brushedRange =
    brushState.target === target && brushState.secondary === secondary ? brushState.range : null

  // Align trajectories over formattedLabels (z-scores for Pearson, pairwise complete-case ranks for Spearman)
  const trajectoryData = useMemo(() => {
    if (!target || !secondary) return null

    const targetRaw = dataMap.get(target)?.[1]
    const secondaryRaw = dataMap.get(secondary)?.[1]

    if (!targetRaw || !secondaryRaw) return null

    const len = formattedLabels.length
    const series1: [string, number | null][] = []
    const series2: [string, number | null][] = []

    if (method === 'pearson') {
      const computeZStats = (raw: (string | number | null | undefined)[]) => {
        let sum = 0
        let count = 0
        for (let i = 0; i < len; i++) {
          const v = parseFiniteNumber(raw[i])
          if (!Number.isNaN(v)) {
            sum += v
            count++
          }
        }
        const mean = count > 0 ? sum / count : 0
        let sumSq = 0
        for (let i = 0; i < len; i++) {
          const v = parseFiniteNumber(raw[i])
          if (!Number.isNaN(v)) {
            const d = v - mean
            sumSq += d * d
          }
        }
        const sd = count > 1 ? Math.sqrt(sumSq / count) : 0
        return { mean, sd }
      }

      const z1 = computeZStats(targetRaw)
      const z2 = computeZStats(secondaryRaw)

      for (let i = 0; i < len; i++) {
        const dateLabel = formattedLabels[i]
        const v1 = parseFiniteNumber(targetRaw[i])
        const v2 = parseFiniteNumber(secondaryRaw[i])
        series1.push([
          dateLabel,
          !Number.isNaN(v1) ? (z1.sd > 0 ? (v1 - z1.mean) / z1.sd : 0) : null,
        ])
        series2.push([
          dateLabel,
          !Number.isNaN(v2) ? (z2.sd > 0 ? (v2 - z2.mean) / z2.sd : 0) : null,
        ])
      }
    } else {
      const pairedIndices: number[] = []
      const pairedTargetVals: number[] = []
      const pairedSecondaryVals: number[] = []

      for (let i = 0; i < len; i++) {
        const v1 = parseFiniteNumber(targetRaw[i])
        const v2 = parseFiniteNumber(secondaryRaw[i])
        if (!Number.isNaN(v1) && !Number.isNaN(v2)) {
          pairedIndices.push(i)
          pairedTargetVals.push(v1)
          pairedSecondaryVals.push(v2)
        }
      }

      if (pairedIndices.length === 0) return null

      const ranked1 = rankData(new Float64Array(pairedTargetVals))
      const ranked2 = rankData(new Float64Array(pairedSecondaryVals))
      const pairedRankByIndex = new Map<number, [number, number]>()
      for (let k = 0; k < pairedIndices.length; k++) {
        pairedRankByIndex.set(pairedIndices[k], [ranked1[k], ranked2[k]])
      }

      for (let i = 0; i < len; i++) {
        const dateLabel = formattedLabels[i]
        const pair = pairedRankByIndex.get(i)
        series1.push([dateLabel, pair ? pair[0] : null])
        series2.push([dateLabel, pair ? pair[1] : null])
      }
    }

    return { series1, series2, targetRaw, secondaryRaw }
  }, [target, secondary, dataMap, method])

  // Compute local or overall correlation stats
  const stats = useMemo(() => {
    if (!trajectoryData || !target || !secondary) return null

    const { targetRaw, secondaryRaw } = trajectoryData
    if (!targetRaw || !secondaryRaw) return null

    const options = { alpha, alternative }

    const startIndex = brushedRange ? Math.max(0, brushedRange[0]) : 0
    const endIndex = brushedRange
      ? Math.min(formattedLabels.length - 1, brushedRange[1])
      : formattedLabels.length - 1

    const xVals: number[] = []
    const yVals: number[] = []

    for (let i = startIndex; i <= endIndex; i++) {
      const v1 = parseFiniteNumber(targetRaw[i])
      const v2 = parseFiniteNumber(secondaryRaw[i])
      if (!Number.isNaN(v1) && !Number.isNaN(v2)) {
        xVals.push(v1)
        yVals.push(v2)
      }
    }

    if (xVals.length < 4) {
      return {
        pcorr: 0,
        pValue: 1,
        n: xVals.length,
        isSignificant: false,
        isBrushed: !!brushedRange,
      }
    }

    const xArr = new Float64Array(xVals)
    const yArr = new Float64Array(yVals)
    const res =
      method === 'pearson'
        ? calculatePearson(xArr, yArr, options)
        : calculateSpearman(xArr, yArr, options)

    return {
      pcorr: res.pcorr,
      pValue: res.pValue,
      n: xVals.length,
      isSignificant: res.pValue <= alpha,
      isBrushed: !!brushedRange,
    }
  }, [trajectoryData, target, secondary, method, alpha, alternative, brushedRange])

  // Commit brushed window only once the brush drag ends to avoid calling setOption mid-drag
  const onBrushEnd = useCallback(
    (params: any) => {
      const area = params.areas?.[0] ?? params.batch?.[0]?.areas?.[0]
      if (!area || !area.coordRange || area.coordRange.length < 2) {
        setBrushState((prev) =>
          prev.target === target && prev.secondary === secondary && prev.range === null
            ? prev
            : { target, secondary, range: null },
        )
        return
      }
      if (formattedLabels.length === 0) return
      const maxIdx = formattedLabels.length - 1
      const clampIndex = (value: number) => Math.max(0, Math.min(maxIdx, Math.round(value)))
      const startIdx = clampIndex(area.coordRange[0])
      const endIdx = clampIndex(area.coordRange[1])
      setBrushState({
        target,
        secondary,
        range: [Math.min(startIdx, endIdx), Math.max(startIdx, endIdx)],
      })
    },
    [target, secondary],
  )

  // Only clear state when user clicks the ECharts 'clear' brush button (areas becomes empty)
  const onBrushSelected = useCallback(
    (params: any) => {
      const brushComponent = params.batch?.[0]
      if (!brushComponent || !brushComponent.areas || brushComponent.areas.length === 0) {
        setBrushState((prev) =>
          prev.target === target && prev.secondary === secondary && prev.range === null
            ? prev
            : { target, secondary, range: null },
        )
      }
    },
    [target, secondary],
  )

  const echartsEvents = useMemo(() => {
    return {
      brushEnd: onBrushEnd,
      brushSelected: onBrushSelected,
    }
  }, [onBrushEnd, onBrushSelected])

  const chartRef = useRef<ReactECharts | null>(null)

  // ECharts options
  const option = useMemo(() => {
    if (!trajectoryData) return null

    const markAreaPoints = []
    if (brushedRange && formattedLabels.length > 0) {
      const clampedStart = Math.max(0, Math.min(formattedLabels.length - 1, brushedRange[0]))
      const clampedEnd = Math.max(0, Math.min(formattedLabels.length - 1, brushedRange[1]))
      const startLabel = formattedLabels[clampedStart]
      const endLabel = formattedLabels[clampedEnd]
      const isSig = !!stats?.isSignificant
      markAreaPoints.push([
        {
          xAxis: startLabel,
          itemStyle: {
            color: isSig ? 'rgba(59, 130, 246, 0.25)' : 'rgba(156, 163, 175, 0.16)',
            borderColor: isSig ? 'rgba(59, 130, 246, 0.6)' : 'rgba(156, 163, 175, 0.5)',
            borderWidth: 1,
          },
        },
        {
          xAxis: endLabel,
        },
      ])
    }

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: '#111111',
        borderColor: '#3a3a3a80',
        textStyle: { color: '#f0f0f0' },
        formatter: (params: any) => {
          if (!Array.isArray(params) || params.length === 0) return ''
          const dateStr = escapeHtml(params[0].name)
          let html = `<strong>${dateStr}</strong><br/>`
          for (const p of params) {
            const val = p.value?.[1]
            const displayVal = val !== null && val !== undefined ? Number(val).toFixed(2) : 'N/A'
            html += `${p.marker} ${escapeHtml(p.seriesName)}: <strong>${displayVal}</strong><br/>`
          }
          return html
        },
      },
      legend: {
        data: [target, secondary],
        textStyle: { color: '#e5e7eb' },
        top: 0,
      },
      grid: {
        left: '3%',
        right: '4%',
        bottom: '12%',
        top: '15%',
        containLabel: true,
      },
      brush: {
        toolbox: ['lineX', 'clear'],
        xAxisIndex: 0,
        brushLink: 'all',
        outOfBrush: {
          colorAlpha: 0.3,
        },
        brushStyle: {
          borderWidth: 1,
          color: 'rgba(59, 130, 246, 0.15)',
          borderColor: 'rgba(59, 130, 246, 0.8)',
        },
      },
      xAxis: {
        type: 'category',
        data: formattedLabels,
        axisLine: { lineStyle: { color: '#4b5563' } },
        axisLabel: { color: '#9ca3af', rotate: 30, fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        name: method === 'pearson' ? 'Standardized Value (Z-Score)' : 'Spearman Rank',
        nameLocation: 'middle',
        nameGap: 40,
        axisLine: { show: false },
        splitLine: { lineStyle: { color: '#374151', type: 'dashed' } },
        axisLabel: { color: '#9ca3af' },
      },
      series: [
        {
          name: target,
          type: 'line',
          smooth: true,
          showSymbol: false,
          data: trajectoryData.series1,
          lineStyle: { width: 2, color: CHART_PALETTE[7] }, // Blue
          itemStyle: { color: CHART_PALETTE[7] },
          markArea: {
            silent: true,
            data: markAreaPoints,
          },
        },
        {
          name: secondary,
          type: 'line',
          smooth: true,
          showSymbol: false,
          data: trajectoryData.series2,
          lineStyle: { width: 2, color: CHART_PALETTE[3] }, // Amber/Orange
          itemStyle: { color: CHART_PALETTE[3] },
        },
      ],
    }
  }, [trajectoryData, target, secondary, brushedRange, stats, method])

  const dispatchBrushRange = useCallback((nextStart: number, nextEnd: number) => {
    const instance = chartRef.current?.getEchartsInstance()
    if (!instance) return
    if (nextStart === 0 && nextEnd === formattedLabels.length - 1) {
      instance.dispatchAction({ type: 'brush', areas: [] })
    } else {
      instance.dispatchAction({
        type: 'brush',
        areas: [
          {
            brushType: 'lineX',
            coordRange: [nextStart, nextEnd],
            xAxisIndex: 0,
          },
        ],
      })
    }
  }, [])

  if (candidateBiomarkers.length === 0) {
    return (
      <div className="p-4 text-center text-gray-400 text-sm" role="status" aria-live="polite">
        No additional biomarkers available for time-window correlation comparison.
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Introductory Guide Card */}
      <div className="p-3 bg-blue-950/20 border border-blue-800/40 rounded-lg text-xs text-gray-300 leading-relaxed">
        <div className="font-semibold text-blue-400 mb-1 flex items-center gap-1.5">
          <svg
            className="w-4 h-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          Longitudinal Time-Window Correlation Analysis
        </div>
        This chart plots rank trajectories across time. Use the <strong>brush tool</strong> or date
        window selectors below to analyze a specific time window. Unlike static all-time averages,
        this reveals temporary periods of strong physiological coupling (e.g., during acute illness
        or specific interventions) that would otherwise be masked across multi-year spans.
      </div>

      {/* Selector & Badge controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-dark-bg/60 p-3 border border-gray-700 rounded-lg">
        <div className="flex items-center gap-2">
          <label htmlFor="secondary-biomarker-select" className="text-xs font-medium text-gray-300">
            Compare with:
          </label>
          <select
            id="secondary-biomarker-select"
            value={secondary}
            onChange={(e) => {
              const nextSecondary = e.target.value
              setSelectionState({ target, secondary: nextSecondary })
              setBrushState({ target, secondary: nextSecondary, range: null })
            }}
            className="px-2 py-1 bg-dark-bg border border-gray-600 rounded text-xs text-white focus:border-blue-500 outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer max-w-[200px] truncate"
          >
            {candidateBiomarkers.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>

        {/* Stats Summary Badge */}
        {stats && (
          <div
            className={`px-3 py-1.5 rounded text-xs font-mono border flex items-center gap-2 ${
              stats.isSignificant
                ? 'bg-blue-900/30 border-blue-500/50 text-blue-300'
                : 'bg-gray-800/50 border-gray-700 text-gray-400'
            }`}
          >
            <span className="font-sans font-semibold text-gray-300">
              {stats.isBrushed ? 'Brushed Window' : 'Full Timeline'}:
            </span>
            <span>
              {method === 'pearson' ? 'r' : 'ρ'}: <strong>{stats.pcorr.toFixed(3)}</strong>
            </span>
            <span>
              p: <strong>{stats.pValue < 0.001 ? '< 0.001' : stats.pValue.toFixed(4)}</strong>
            </span>
            <span>
              N: <strong>{stats.n}</strong>
            </span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-sans font-bold ${
                stats.isSignificant ? 'bg-green-800/80 text-green-200' : 'bg-gray-700 text-gray-200'
              }`}
            >
              {stats.isSignificant ? 'Significant' : 'Non-sig'}
            </span>
          </div>
        )}
      </div>

      <div className="text-xs text-gray-400 flex flex-wrap justify-between items-center gap-2 px-1">
        <span>Drag/brush horizontally on the chart or select dates to analyze a local window.</span>
        <div className="flex flex-wrap items-center gap-2">
          {formattedLabels.length > 1 && (
            <>
              <label htmlFor="window-start-select" className="text-xs text-gray-400">
                From:
              </label>
              <select
                id="window-start-select"
                value={brushedRange ? brushedRange[0] : 0}
                onChange={(e) => {
                  const nextStart = Number(e.target.value)
                  const currentEnd = brushedRange ? brushedRange[1] : formattedLabels.length - 1
                  const nextEnd = Math.max(nextStart, currentEnd)
                  const isFull = nextStart === 0 && nextEnd === formattedLabels.length - 1
                  setBrushState({
                    target,
                    secondary,
                    range: isFull ? null : [nextStart, nextEnd],
                  })
                  dispatchBrushRange(nextStart, nextEnd)
                }}
                className="px-2 py-0.5 bg-dark-bg border border-gray-600 rounded text-xs text-white focus:border-blue-500 outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
              >
                {formattedLabels.map((lbl, idx) => (
                  <option key={`${lbl}-${idx}`} value={idx}>
                    {lbl}
                  </option>
                ))}
              </select>
              <label htmlFor="window-end-select" className="text-xs text-gray-400">
                To:
              </label>
              <select
                id="window-end-select"
                value={brushedRange ? brushedRange[1] : formattedLabels.length - 1}
                onChange={(e) => {
                  const nextEnd = Number(e.target.value)
                  const currentStart = brushedRange ? brushedRange[0] : 0
                  const nextStart = Math.min(currentStart, nextEnd)
                  const isFull = nextStart === 0 && nextEnd === formattedLabels.length - 1
                  setBrushState({
                    target,
                    secondary,
                    range: isFull ? null : [nextStart, nextEnd],
                  })
                  dispatchBrushRange(nextStart, nextEnd)
                }}
                className="px-2 py-0.5 bg-dark-bg border border-gray-600 rounded text-xs text-white focus:border-blue-500 outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
              >
                {formattedLabels.map((lbl, idx) => (
                  <option key={`${lbl}-${idx}`} value={idx}>
                    {lbl}
                  </option>
                ))}
              </select>
            </>
          )}
          {brushedRange && (
            <button
              type="button"
              onClick={() => {
                setBrushState({ target, secondary, range: null })
                chartRef.current?.getEchartsInstance()?.dispatchAction({ type: 'brush', areas: [] })
              }}
              className="text-xs text-blue-400 hover:underline focus:outline-none focus-visible:ring-1 focus-visible:ring-blue-500 rounded px-1"
            >
              Clear Brush Selection
            </button>
          )}
        </div>
      </div>

      <div
        className="relative border border-gray-800 rounded-lg p-2 bg-black/20"
        role={trajectoryData && option ? 'img' : undefined}
        aria-label={
          trajectoryData && option
            ? `Time-window correlation chart comparing ${target} and ${secondary}`
            : undefined
        }
      >
        {trajectoryData && option ? (
          <ReactECharts
            ref={chartRef}
            key={`${target}::${secondary}`}
            option={option}
            style={{ height: 380, width: '100%' }}
            theme="dark"
            notMerge={false}
            onEvents={echartsEvents}
          />
        ) : (
          <div
            className="flex h-64 items-center justify-center text-sm text-gray-400 italic"
            role="status"
            aria-live="polite"
          >
            Not enough paired measurements to display local correlation trajectory.
          </div>
        )}
      </div>
    </div>
  )
})
