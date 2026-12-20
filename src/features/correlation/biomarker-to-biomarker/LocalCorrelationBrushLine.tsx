import { memo, useMemo, useState, useCallback, useRef } from 'react'
import { useAtomValue } from 'jotai'
import { dataMapAtom, nonInferredDataAtom, noteValuesAtom } from '../../../atom/dataAtom'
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
import { extractPairedValues } from '../../../processors/correlationHelpers'
import { formattedLabels } from '../../../data'
import { CHART_PALETTE } from '../../../config/chartPalette'
import { CORRELATION_EXCLUDED_BIOMARKERS } from '../../../config/correlations'
import { DARK_TOOLTIP_STYLE } from '../../../config/echarts'
import { escapeHtml } from '../../../utils/escapeHtml'
import { formatCoeff, formatPValue } from '../../../utils/format'
import EChart, { type EChartInstance } from '../../../components/charts/EChart'

interface LocalCorrelationBrushLineProps {
  target: string
  defaultSecondary?: string
}

export default memo(
  ({ target, defaultSecondary: defaultSecondaryProp }: LocalCorrelationBrushLineProps) => {
    const nonInferredData = useAtomValue(nonInferredDataAtom)
    const dataMap = useAtomValue(dataMapAtom)
    const noteValues = useAtomValue(noteValuesAtom)
    const alpha = useAtomValue(correlationAlphaAtom)
    const alternative = useAtomValue(correlationAlternativeAtom)
    const method = useAtomValue(correlationMethodAtom)
    const [showSuppMarkers, setShowSuppMarkers] = useState(false)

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

    // Prefer caller-provided top correlate to avoid an extra O(N×M) scan on tab open
    const defaultSecondary = useMemo(() => {
      if (candidateBiomarkers.length === 0) return ''
      if (defaultSecondaryProp && candidateBiomarkers.includes(defaultSecondaryProp)) {
        return defaultSecondaryProp
      }

      const sourceEntry = dataMap.get(target)
      if (!sourceEntry) return candidateBiomarkers[0]

      const options = { alpha, alternative }
      let bestName = candidateBiomarkers[0]
      let bestPVal = Infinity
      const maxLen = sourceEntry[1].length
      const x = new Float64Array(maxLen)
      const y = new Float64Array(maxLen)

      for (const name of candidateBiomarkers) {
        const tEntry = dataMap.get(name)
        if (!tEntry) continue
        const pairCount = extractPairedValues(sourceEntry, tEntry, x, y)
        if (pairCount < 4) continue
        const res =
          method === 'pearson'
            ? calculatePearson(x.subarray(0, pairCount), y.subarray(0, pairCount), options)
            : calculateSpearman(x.subarray(0, pairCount), y.subarray(0, pairCount), options)
        if (res.pValue < bestPVal) {
          bestPVal = res.pValue
          bestName = name
        }
      }

      return bestName
    }, [candidateBiomarkers, defaultSecondaryProp, target, method, alpha, alternative, dataMap])

    const [selectionState, setSelectionState] = useState<{ target: string; secondary: string }>({
      target,
      secondary: defaultSecondary,
    })
    if (selectionState.target !== target && defaultSecondary) {
      setSelectionState({ target, secondary: defaultSecondary })
    } else if (selectionState.target === target && !selectionState.secondary && defaultSecondary) {
      setSelectionState({ target, secondary: defaultSecondary })
    }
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

    const currentStartIdx = brushedRange ? brushedRange[0] : 0
    const currentEndIdx = brushedRange ? brushedRange[1] : Math.max(0, formattedLabels.length - 1)

    const suppChangeDates = useMemo(() => {
      if (!showSuppMarkers) return []
      const dates: { xAxis: string; name: string }[] = []
      for (let i = 0; i < noteValues.length && i < formattedLabels.length; i++) {
        const items = noteValues[i]?.items
        if (items && items.length > 0) {
          dates.push({ xAxis: formattedLabels[i], name: items.join(', ') })
        }
      }
      return dates
    }, [noteValues, showSuppMarkers])

    // Align trajectories over formattedLabels (z-scores for Pearson, pairwise complete-case ranks for Spearman)
    const trajectoryData = useMemo(() => {
      if (!target || !secondary) return null

      const targetEntry = dataMap.get(target)
      const secondaryEntry = dataMap.get(secondary)
      const targetRaw = targetEntry?.[1]
      const secondaryRaw = secondaryEntry?.[1]

      if (!targetEntry || !secondaryEntry || !targetRaw || !secondaryRaw) return null
      const targetInferred = targetEntry[3]?.inferredIndices
      const secondaryInferred = secondaryEntry[3]?.inferredIndices

      const len = formattedLabels.length
      const series1: [string, number | null][] = []
      const series2: [string, number | null][] = []

      if (method === 'pearson') {
        const pairedIndices: number[] = []
        const pairedV1: number[] = []
        const pairedV2: number[] = []
        let sum1 = 0
        let sum2 = 0

        for (let i = 0; i < len; i++) {
          if (targetInferred?.[i] || secondaryInferred?.[i]) continue
          const v1 = parseFiniteNumber(targetRaw[i])
          const v2 = parseFiniteNumber(secondaryRaw[i])
          if (!Number.isNaN(v1) && !Number.isNaN(v2)) {
            pairedIndices.push(i)
            pairedV1.push(v1)
            pairedV2.push(v2)
            sum1 += v1
            sum2 += v2
          }
        }

        const count = pairedIndices.length
        if (count === 0) return null

        const mean1 = sum1 / count
        const mean2 = sum2 / count
        let sumSq1 = 0
        let sumSq2 = 0
        for (let k = 0; k < count; k++) {
          const d1 = pairedV1[k] - mean1
          const d2 = pairedV2[k] - mean2
          sumSq1 += d1 * d1
          sumSq2 += d2 * d2
        }
        const sd1 = count > 1 ? Math.sqrt(sumSq1 / (count - 1)) : 0
        const sd2 = count > 1 ? Math.sqrt(sumSq2 / (count - 1)) : 0

        const zByIndex = new Map<number, [number, number]>()
        for (let k = 0; k < count; k++) {
          zByIndex.set(pairedIndices[k], [
            sd1 > 0 ? (pairedV1[k] - mean1) / sd1 : 0,
            sd2 > 0 ? (pairedV2[k] - mean2) / sd2 : 0,
          ])
        }

        for (let i = 0; i < len; i++) {
          const dateLabel = formattedLabels[i]
          const pair = zByIndex.get(i)
          series1.push([dateLabel, pair ? pair[0] : null])
          series2.push([dateLabel, pair ? pair[1] : null])
        }
      } else {
        const pairedIndices: number[] = []
        const pairedTargetVals: number[] = []
        const pairedSecondaryVals: number[] = []

        for (let i = 0; i < len; i++) {
          if (targetInferred?.[i] || secondaryInferred?.[i]) continue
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

      return { series1, series2, targetEntry, secondaryEntry }
    }, [target, secondary, dataMap, method])

    // Compute local or overall correlation stats
    const stats = useMemo(() => {
      if (!trajectoryData || !target || !secondary) return null

      const { targetEntry, secondaryEntry } = trajectoryData
      const options = { alpha, alternative }

      const startIndex = brushedRange ? Math.max(0, brushedRange[0]) : 0
      const endIndex = brushedRange
        ? Math.min(formattedLabels.length - 1, brushedRange[1])
        : formattedLabels.length - 1

      const maxLen = Math.min(targetEntry[1].length, secondaryEntry[1].length)
      const xArr = new Float64Array(maxLen)
      const yArr = new Float64Array(maxLen)
      const count = extractPairedValues(
        targetEntry,
        secondaryEntry,
        xArr,
        yArr,
        startIndex,
        endIndex,
      )

      if (count < 4) {
        return {
          pcorr: null as number | null,
          pValue: null as number | null,
          n: count,
          isSignificant: false,
          isBrushed: !!brushedRange,
        }
      }

      const xSlice = xArr.subarray(0, count)
      const ySlice = yArr.subarray(0, count)
      const res =
        method === 'pearson'
          ? calculatePearson(xSlice, ySlice, options)
          : calculateSpearman(xSlice, ySlice, options)

      return {
        pcorr: res.pcorr,
        pValue: res.pValue,
        n: count,
        isSignificant: res.pValue <= alpha,
        isBrushed: !!brushedRange,
      }
    }, [trajectoryData, target, secondary, method, alpha, alternative, brushedRange])

    // Commit brushed window only once the brush drag ends to avoid calling setOption mid-drag
    const onBrushEnd = useCallback(
      (params: {
        areas?: { coordRange?: unknown[] }[]
        batch?: { areas?: { coordRange?: unknown[] }[] }[]
      }) => {
        const area = params.areas?.[0] ?? params.batch?.[0]?.areas?.[0]
        if (!area || !area.coordRange || area.coordRange.length < 2) {
          setBrushState((prev) =>
            prev.target === target && prev.secondary === secondary && prev.range === null
              ? prev
              : { target, secondary, range: null },
          )
          return
        }
        const r0 = area.coordRange[0]
        const r1 = area.coordRange[1]
        if (
          typeof r0 !== 'number' ||
          typeof r1 !== 'number' ||
          !Number.isFinite(r0) ||
          !Number.isFinite(r1)
        ) {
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
        const startIdx = clampIndex(r0)
        const endIdx = clampIndex(r1)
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
      (params: { batch?: { areas?: unknown[] }[] }) => {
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

    const chartRef = useRef<EChartInstance | null>(null)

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
          ...DARK_TOOLTIP_STYLE,
          formatter: (params: unknown) => {
            if (!Array.isArray(params) || params.length === 0) return ''
            const dateStr = escapeHtml(String((params[0] as { name?: string })?.name ?? ''))
            let html = `<strong>${dateStr}</strong><br/>`
            for (const raw of params) {
              const p = raw as { value?: unknown[]; marker?: string; seriesName?: string }
              const rawVal = p?.value?.[1]
              const numVal = rawVal !== null && rawVal !== undefined ? Number(rawVal) : NaN
              const displayVal = Number.isFinite(numVal) ? numVal.toFixed(2) : 'N/A'
              html += `${p?.marker ?? ''} ${escapeHtml(String(p?.seriesName ?? ''))}: <strong>${displayVal}</strong><br/>`
            }
            return html
          },
        },
        legend: {
          type: 'scroll',
          data: [target, secondary],
          textStyle: { color: '#e5e7eb' },
          top: 0,
          left: 0,
          right: 80,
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
            markLine:
              suppChangeDates.length > 0
                ? {
                    symbol: 'none',
                    silent: false,
                    lineStyle: { color: '#6b7280', type: 'dashed', width: 1, opacity: 0.6 },
                    label: { show: false },
                    tooltip: {
                      formatter: (param: { name?: string }) =>
                        `<strong>Supplement change</strong><br/>${escapeHtml(param?.name ?? '')}`,
                    },
                    data: suppChangeDates,
                  }
                : undefined,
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
    }, [trajectoryData, target, secondary, brushedRange, stats, method, suppChangeDates])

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
          This chart plots {method === 'pearson' ? 'Z-score' : 'rank'} trajectories across time. Use
          the <strong>brush tool</strong> or date window selectors below to analyze a specific time
          window. Unlike static all-time averages, this reveals temporary periods of strong
          physiological coupling (e.g., during acute illness or specific interventions) that would
          otherwise be masked across multi-year spans.
        </div>

        {/* Selector & Badge controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-dark-bg/60 p-3 border border-gray-700 rounded-lg">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label
                htmlFor="secondary-biomarker-select"
                className="text-xs font-medium text-gray-300"
              >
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
            <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showSuppMarkers}
                onChange={(e) => setShowSuppMarkers(e.target.checked)}
                className="h-3 w-3 rounded border-gray-600 bg-dark-bg text-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              />
              Supplement changes
            </label>
          </div>

          {/* Stats Summary Badge */}
          {stats && (
            <div
              className={`px-3 py-1.5 rounded text-xs font-mono border flex flex-wrap items-center gap-x-2 gap-y-1 ${
                stats.isSignificant
                  ? 'bg-blue-900/30 border-blue-500/50 text-blue-300'
                  : 'bg-gray-800/50 border-gray-700 text-gray-400'
              }`}
            >
              <span className="font-sans font-semibold text-gray-300">
                {stats.isBrushed ? 'Brushed Window' : 'Full Timeline'}:
              </span>
              <span>
                {method === 'pearson' ? 'r' : 'ρ'}:{' '}
                <strong>{stats.pcorr === null ? '—' : formatCoeff(stats.pcorr)}</strong>
              </span>
              <span>
                p: <strong>{stats.pValue === null ? '—' : formatPValue(stats.pValue)}</strong>
              </span>
              <span>
                N: <strong>{stats.n}</strong>
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-sans font-bold ${
                  stats.isSignificant
                    ? 'bg-green-800/80 text-green-200'
                    : 'bg-gray-700 text-gray-200'
                }`}
              >
                {stats.pcorr === null || stats.pValue === null
                  ? 'Insufficient (N < 4)'
                  : stats.isSignificant
                    ? 'Significant'
                    : 'Non-sig'}
              </span>
            </div>
          )}
        </div>

        <div className="text-xs text-gray-400 flex flex-wrap justify-between items-center gap-2 px-1">
          <span>
            Drag/brush horizontally on the chart or select dates to analyze a local window.
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {formattedLabels.length > 1 && (
              <>
                <label htmlFor="window-start-select" className="text-xs text-gray-400">
                  From:
                </label>
                <select
                  id="window-start-select"
                  value={currentStartIdx}
                  onChange={(e) => {
                    const nextStart = Number(e.target.value)
                    const nextEnd = Math.max(nextStart, currentEndIdx)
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
                    <option key={`${lbl}-${idx}`} value={idx} disabled={idx > currentEndIdx}>
                      {lbl}
                    </option>
                  ))}
                </select>
                <label htmlFor="window-end-select" className="text-xs text-gray-400">
                  To:
                </label>
                <select
                  id="window-end-select"
                  value={currentEndIdx}
                  onChange={(e) => {
                    const nextEnd = Number(e.target.value)
                    const nextStart = Math.min(currentStartIdx, nextEnd)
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
                    <option key={`${lbl}-${idx}`} value={idx} disabled={idx < currentStartIdx}>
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
                  chartRef.current
                    ?.getEchartsInstance()
                    ?.dispatchAction({ type: 'brush', areas: [] })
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
            <EChart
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
  },
)
