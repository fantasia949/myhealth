import React, { useMemo, useState } from 'react'
import { useAtomValue } from 'jotai'
import { visibleDataAtom } from '../../../atom/dataAtom'
import {
  correlationAdjustmentAtom,
  correlationAlphaAtom,
  correlationAlternativeAtom,
  correlationMethodAtom,
  effectiveCorrelationRangeAtom,
} from '../../../atom/correlationAtom'
import { applyPAdjustment, calculatePearson, calculateSpearman } from '../../../processors/stats'
import {
  extractPairedFromParsed,
  filterCorrelationEligible,
  parseBiomarkerNumericSeries,
} from '../../../processors/correlationHelpers'
import { DARK_TOOLTIP_STYLE, SAVE_AS_IMAGE_TOOLBOX } from '../../../config/echarts'
import { escapeHtml } from '../../../utils/escapeHtml'
import { formatCoeff, formatPValue } from '../../../utils/format'
import type { HeatmapSeriesOption } from 'echarts'
import EChart from '../../../components/charts/EChart'
import CorrelationSettings from '../CorrelationSettings'

const CorrelationHeatmap = React.memo(() => {
  const visibleData = useAtomValue(visibleDataAtom)
  const alpha = useAtomValue(correlationAlphaAtom)
  const alternative = useAtomValue(correlationAlternativeAtom)
  const method = useAtomValue(correlationMethodAtom)
  const adjustment = useAtomValue(correlationAdjustmentAtom)
  const { startIndex, endIndex } = useAtomValue(effectiveCorrelationRangeAtom)

  const [colorMode, setColorMode] = useState<'rho' | 'pvalue'>('rho')

  const eligibleVisibleData = useMemo(() => {
    if (!visibleData) return []
    const nonInferred = visibleData.filter((item) => !item[3]?.inferred)
    return filterCorrelationEligible(nonInferred)
  }, [visibleData])

  // alpha is intentionally omitted here: matrixData only stores raw pValue/pcorr,
  // and options applies alpha during rendering/visualMap coloring.
  const matrixData = useMemo(() => {
    if (eligibleVisibleData.length < 2) return null

    const numData = eligibleVisibleData.length
    const parsedSeries = eligibleVisibleData.map(parseBiomarkerNumericSeries)
    const optionsStats = { alpha: 0.05, alternative }

    const rawPairs: [number, number, number, number][] = []
    const connectedIndices = new Set<number>()

    let maxDatasetLen = 0
    for (let i = 0; i < numData; i++) {
      if (parsedSeries[i].values.length > maxDatasetLen) {
        maxDatasetLen = parsedSeries[i].values.length
      }
    }

    const x = new Float64Array(maxDatasetLen)
    const y = new Float64Array(maxDatasetLen)

    for (let i = 0; i < numData; i++) {
      const source = parsedSeries[i]
      for (let j = i + 1; j < numData; j++) {
        const target = parsedSeries[j]
        const count = extractPairedFromParsed(source, target, x, y, startIndex, endIndex)
        if (count < 4) continue

        let xMin = Infinity
        let xMax = -Infinity
        let yMin = Infinity
        let yMax = -Infinity
        for (let k = 0; k < count; k++) {
          const sx = x[k]
          const ty = y[k]
          if (sx < xMin) xMin = sx
          if (sx > xMax) xMax = sx
          if (ty < yMin) yMin = ty
          if (ty > yMax) yMax = ty
        }
        if (xMax <= xMin || yMax <= yMin) continue

        const xSlice = x.subarray(0, count)
        const ySlice = y.subarray(0, count)
        const result =
          method === 'pearson'
            ? calculatePearson(xSlice, ySlice, optionsStats)
            : calculateSpearman(xSlice, ySlice, optionsStats)

        rawPairs.push([i, j, result.pValue, result.pcorr])
        rawPairs.push([j, i, result.pValue, result.pcorr])
        connectedIndices.add(i)
        connectedIndices.add(j)
      }
    }

    if (rawPairs.length === 0) return null

    const names: string[] = []
    const indexMap = new Map<number, number>()
    for (let i = 0; i < numData; i++) {
      if (connectedIndices.has(i)) {
        indexMap.set(i, names.length)
        names.push(parsedSeries[i].name)
      }
    }

    const mappedPairs: [number, number, number, number][] = []
    for (let p = 0; p < rawPairs.length; p++) {
      const [xi, yi, pValue, pcorr] = rawPairs[p]
      const mx = indexMap.get(xi)
      const my = indexMap.get(yi)
      if (mx !== undefined && my !== undefined) {
        mappedPairs.push([mx, my, pValue, pcorr])
      }
    }

    return { names, mappedPairs }
  }, [eligibleVisibleData, alternative, method, startIndex, endIndex])

  const { options, hasData } = useMemo(() => {
    if (!matrixData) return { options: {}, hasData: false }

    const { names, mappedPairs } = matrixData
    const isRho = colorMode === 'rho'
    const pLabel = adjustment === 'fdr' ? 'q' : 'p'

    // mappedPairs holds each unique pair twice (symmetric cells), so the correction family is
    // the unique pairs only; both mirrored cells share the same adjusted value.
    const uniquePairCount = mappedPairs.length >> 1
    const uniqueP = new Float64Array(uniquePairCount)
    for (let k = 0; k < uniquePairCount; k++) {
      uniqueP[k] = mappedPairs[2 * k][2]
    }
    const effectiveP = applyPAdjustment(uniqueP, adjustment)

    const selfPVal = alternative === 'less' ? 1 : 0
    const selfSig = selfPVal <= alpha
    const selfDisplay = isRho ? (selfSig ? 1 : 0) : selfPVal
    const dataPoints: [number, number, number, number, number][] = []
    for (let i = 0; i < names.length; i++) {
      dataPoints.push([i, i, selfDisplay, selfPVal, 1])
    }
    for (let p = 0; p < mappedPairs.length; p++) {
      const [xi, yi, , pcorr] = mappedPairs[p]
      const pValue = effectiveP[p >> 1]
      const displayVal = isRho ? (pValue <= alpha ? pcorr : 0) : pValue
      dataPoints.push([xi, yi, displayVal, pValue, pcorr])
    }

    return {
      hasData: true,
      options: {
        backgroundColor: 'transparent',
        toolbox: SAVE_AS_IMAGE_TOOLBOX,
        tooltip: {
          position: 'top' as const,
          confine: true,
          ...DARK_TOOLTIP_STYLE,
          formatter: (params: unknown) => {
            const val = (params as { data?: unknown } | undefined)?.data
            if (!Array.isArray(val) || val.length < 5) return ''
            const rho = formatCoeff(Number(val[4]), 3)
            const pvalFormatted = formatPValue(Number(val[3]))
            const pNameLabel = adjustment === 'fdr' ? 'Q-Value (FDR)' : 'P-Value'
            const pNum = Number(val[3])

            const sigIndicator =
              Number.isFinite(pNum) && pNum <= alpha
                ? '<strong style="color:#10b981">Significant</strong>'
                : '<strong style="color:#ef4444">Not Significant</strong>'

            const metricLabel = method === 'pearson' ? 'r' : 'Rho'
            return `${escapeHtml(names[val[0]] ?? '')} ↔ ${escapeHtml(names[val[1]] ?? '')}<br/>${metricLabel}: <strong>${rho}</strong><br/>${pNameLabel}: <strong>${pvalFormatted}</strong><br/>${sigIndicator}`
          },
        },
        animation: false,
        grid: {
          top: 32,
          bottom: 24,
          right: 110,
          left: 16,
          containLabel: true,
        },
        xAxis: {
          type: 'category' as const,
          data: names,
          splitArea: {
            show: true,
            areaStyle: { color: ['rgba(255,255,255,0.02)', 'rgba(255,255,255,0.04)'] },
          },
          axisLabel: {
            interval: 'auto' as const,
            rotate: 45,
            width: 90,
            overflow: 'truncate' as const,
          },
        },
        yAxis: {
          type: 'category' as const,
          data: names,
          splitArea: {
            show: true,
            areaStyle: { color: ['rgba(255,255,255,0.02)', 'rgba(255,255,255,0.04)'] },
          },
          axisLabel: { width: 110, overflow: 'truncate' as const },
        },
        visualMap: isRho
          ? {
              dimension: 2,
              min: -1,
              max: 1,
              calculable: true,
              orient: 'vertical' as const,
              right: '3%',
              top: 'center',
              textStyle: { color: '#ccc' },
              inRange: {
                color: ['#ef4444', '#222222', '#10b981'],
              },
            }
          : {
              type: 'piecewise' as const,
              dimension: 3,
              orient: 'vertical' as const,
              right: '2%',
              top: 'center',
              textStyle: { color: '#ccc', fontSize: 10 },
              pieces: [
                { min: 0, max: alpha, color: '#10b981', label: `${pLabel} ≤ ${alpha}` },
                { gt: alpha, max: 1, color: '#222222', label: `${pLabel} > ${alpha}` },
              ],
            },
        series: [
          {
            name: 'Correlation Matrix',
            type: 'heatmap',
            data: dataPoints,
            label: {
              show: false,
            },
            emphasis: {
              itemStyle: {
                shadowBlur: 10,
                shadowColor: 'rgba(0, 0, 0, 0.5)',
              },
            },
            encode: {
              x: 0,
              y: 1,
              value: isRho ? 2 : 3,
            },
          } as HeatmapSeriesOption,
        ],
      },
    }
  }, [matrixData, alpha, alternative, method, colorMode, adjustment])

  return (
    <div className="w-full h-[520px] sm:h-[680px] lg:h-[800px] border border-gray-700 rounded bg-dark-bg/75 backdrop-blur-sm mt-4 overflow-hidden relative flex flex-col">
      <div className="flex flex-wrap justify-between items-center gap-2 px-4 py-2 bg-[#222222] border-b border-gray-700">
        <h3 className="text-sm font-medium text-gray-200">Correlation Significance Matrix</h3>
        <div className="flex flex-wrap gap-1 rounded bg-gray-800 p-1">
          <button
            type="button"
            aria-pressed={colorMode === 'rho'}
            onClick={() => setColorMode('rho')}
            className={`min-h-[24px] px-3 py-1 text-xs rounded transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              colorMode === 'rho' ? 'bg-blue-600 text-white' : 'text-gray-300 hover:text-white'
            }`}
          >
            Strength ({method === 'pearson' ? 'r' : 'Rho'})
          </button>
          <button
            type="button"
            aria-pressed={colorMode === 'pvalue'}
            onClick={() => setColorMode('pvalue')}
            className={`min-h-[24px] px-3 py-1 text-xs rounded transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              colorMode === 'pvalue' ? 'bg-blue-600 text-white' : 'text-gray-300 hover:text-white'
            }`}
          >
            Significance (P-Value)
          </button>
        </div>
      </div>
      <CorrelationSettings
        idPrefix="matrix-corr"
        className="px-4 py-2 border-b border-gray-700/80 bg-[#1a1a1a]/90 flex flex-col gap-2 shrink-0"
      />
      {!hasData ? (
        <div
          className="flex-1 flex items-center justify-center text-gray-300 text-sm italic p-6 text-center"
          role="status"
          aria-live="polite"
        >
          At least two non-inferred biomarkers with 4 or more measurements in the selected date
          range are needed to build the correlation matrix.
        </div>
      ) : (
        <div
          className="flex-1 min-h-0"
          role="region"
          aria-label="Biomarker correlation significance heatmap matrix"
        >
          <EChart
            option={options}
            style={{ height: '100%', width: '100%' }}
            notMerge={true}
            theme="dark"
          />
        </div>
      )}
    </div>
  )
})

export default CorrelationHeatmap
