import React, { useMemo, useState } from 'react'
import ReactECharts from 'echarts-for-react'
import { useAtomValue } from 'jotai'
import { visibleDataAtom, dataMapAtom } from '../../../atom/dataAtom'
import {
  correlationAlphaAtom,
  correlationAlternativeAtom,
  correlationMethodAtom,
} from '../../../atom/correlationAtom'
import { calculatePearson, calculateSpearman, parseFiniteNumber } from '../../../processors/stats'
import { CORRELATION_EXCLUDED_BIOMARKERS } from '../../../config/correlations'
import { escapeHtml } from '../../../utils/escapeHtml'
import type { HeatmapSeriesOption } from 'echarts'

const CorrelationHeatmap = React.memo(() => {
  const visibleData = useAtomValue(visibleDataAtom)
  const dataMap = useAtomValue(dataMapAtom)
  const alpha = useAtomValue(correlationAlphaAtom)
  const alternative = useAtomValue(correlationAlternativeAtom)
  const method = useAtomValue(correlationMethodAtom)

  // Toggle for visualization mode
  const [colorMode, setColorMode] = useState<'rho' | 'pvalue'>('rho')

  const eligibleVisibleData = useMemo(() => {
    if (!visibleData) return []
    return visibleData.filter(
      (item) => !item[3]?.inferred && !CORRELATION_EXCLUDED_BIOMARKERS.includes(item[0]),
    )
  }, [visibleData])

  const matrixData = useMemo(() => {
    if (eligibleVisibleData.length < 2) return null

    const numData = eligibleVisibleData.length
    const allNames: string[] = []
    for (let i = 0; i < numData; i++) {
      allNames.push(eligibleVisibleData[i][0])
    }

    const optionsStats = { alpha, alternative }

    // Data format: [xIndex, yIndex, pValue, actualRho]
    const rawPairs: [number, number, number, number][] = []
    const connectedIndices = new Set<number>()

    let maxDatasetLen = 0
    for (let i = 0; i < numData; i++) {
      const len = dataMap.get(allNames[i])?.[1].length || 0
      if (len > maxDatasetLen) maxDatasetLen = len
    }

    const parsedSource = new Float64Array(maxDatasetLen)
    const validIndicesArray = new Int32Array(maxDatasetLen)
    const x = new Float64Array(maxDatasetLen)
    const y = new Float64Array(maxDatasetLen)

    for (let i = 0; i < numData; i++) {
      const sourceName = allNames[i]
      const sourceValuesRaw = dataMap.get(sourceName)?.[1]
      if (!sourceValuesRaw) continue

      const len = sourceValuesRaw.length
      let validCount = 0

      for (let k = 0; k < len; k++) {
        const vNum = parseFiniteNumber(sourceValuesRaw[k])
        if (!Number.isNaN(vNum)) {
          parsedSource[k] = vNum
          validIndicesArray[validCount++] = k
        }
      }

      if (validCount < 4) continue

      for (let j = i + 1; j < numData; j++) {
        const targetName = allNames[j]
        const targetValuesRaw = dataMap.get(targetName)?.[1]
        if (!targetValuesRaw) continue

        let count = 0
        for (let k = 0; k < validCount; k++) {
          const idx = validIndicesArray[k]
          const tNum = parseFiniteNumber(targetValuesRaw[idx])
          if (!Number.isNaN(tNum)) {
            x[count] = parsedSource[idx]
            y[count] = tNum
            count++
          }
        }

        if (count < 4) continue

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
        names.push(allNames[i])
      }
    }

    const mappedPairs: [number, number, number, number][] = []
    for (let p = 0; p < rawPairs.length; p++) {
      const [xi, yi, pValue, pcorr] = rawPairs[p]
      mappedPairs.push([indexMap.get(xi)!, indexMap.get(yi)!, pValue, pcorr])
    }

    return { names, mappedPairs }
  }, [eligibleVisibleData, dataMap, alpha, alternative, method])

  const { options, hasData } = useMemo(() => {
    if (!matrixData) return { options: {}, hasData: false }

    const { names, mappedPairs } = matrixData
    const isRho = colorMode === 'rho'

    const selfPVal = alternative === 'less' ? 1 : 0
    const selfSig = selfPVal <= alpha
    const selfDisplay = isRho ? (selfSig ? 1 : 0) : selfPVal
    const dataPoints: [number, number, number, number, number][] = []
    for (let i = 0; i < names.length; i++) {
      dataPoints.push([i, i, selfDisplay, selfPVal, 1])
    }
    for (let p = 0; p < mappedPairs.length; p++) {
      const [xi, yi, pValue, pcorr] = mappedPairs[p]
      const displayVal = isRho ? (pValue <= alpha ? pcorr : 0) : pValue
      dataPoints.push([xi, yi, displayVal, pValue, pcorr])
    }

    return {
      hasData: true,
      options: {
        backgroundColor: 'transparent',
        tooltip: {
          position: 'top',
          confine: true,
          backgroundColor: '#111111',
          borderColor: '#3a3a3a80',
          textStyle: { color: '#f0f0f0' },
          formatter: (params: any) => {
            const val = params.data
            const rho = val[4].toFixed(3)
            const pvalFormatted = val[3] < 0.0001 ? '< 0.0001' : val[3].toFixed(4)

            const sigIndicator =
              val[3] <= alpha
                ? '<strong style="color:#10b981">Significant</strong>'
                : '<strong style="color:#ef4444">Not Significant</strong>'

            const metricLabel = method === 'pearson' ? 'r' : 'Rho'

            return `${escapeHtml(names[val[0]])} ↔ ${escapeHtml(names[val[1]])}<br/>${metricLabel}: <strong>${rho}</strong><br/>P-Value: <strong>${pvalFormatted}</strong><br/>${sigIndicator}`
          },
        },
        animation: false,
        grid: {
          top: 24,
          bottom: 24,
          right: 110,
          left: 16,
          containLabel: true,
        },
        xAxis: {
          type: 'category',
          data: names,
          splitArea: { show: true },
          axisLabel: { interval: 0, rotate: 45, width: 90, overflow: 'truncate' },
        },
        yAxis: {
          type: 'category',
          data: names,
          splitArea: { show: true },
          axisLabel: { width: 110, overflow: 'truncate' },
        },
        visualMap: isRho
          ? {
              dimension: 2,
              min: -1,
              max: 1,
              calculable: true,
              orient: 'vertical',
              right: '3%',
              top: 'center',
              inRange: {
                color: ['#ef4444', '#222222', '#10b981'],
              },
            }
          : {
              type: 'piecewise',
              dimension: 3,
              orient: 'vertical',
              right: '2%',
              top: 'center',
              textStyle: { color: '#ccc', fontSize: 10 },
              pieces: [
                { min: 0, max: alpha, color: '#10b981', label: `p ≤ ${alpha}` },
                { gt: alpha, max: 1, color: '#222222', label: `p > ${alpha}` },
              ],
            },
        series: [
          {
            name: 'Correlation Matrix',
            type: 'heatmap',
            data: dataPoints,
            label: {
              show: false, // Too many cells, keep it clean
            },
            emphasis: {
              itemStyle: {
                shadowBlur: 10,
                shadowColor: 'rgba(0, 0, 0, 0.5)',
              },
            },
            // In ECharts, dataset is structured to provide value by dimensions.
            // We need to map which array index maps to value
            encode: {
              x: 0,
              y: 1,
              value: isRho ? 2 : 3, // VisualMap dimension
            },
          } as HeatmapSeriesOption,
        ],
      },
    }
  }, [matrixData, alpha, alternative, method, colorMode])

  if (!hasData) {
    return (
      <div
        className="w-full h-64 border border-gray-700 rounded bg-dark-bg/50 mt-4 flex items-center justify-center text-gray-400 text-sm italic"
        role="status"
        aria-live="polite"
      >
        At least two non-inferred biomarkers with 4 or more measurements are needed to build the
        correlation matrix.
      </div>
    )
  }

  return (
    <div className="w-full h-[800px] border border-gray-700 rounded bg-dark-bg/50 mt-4 overflow-hidden relative flex flex-col">
      <div className="flex justify-between items-center px-4 py-2 bg-[#222222] border-b border-gray-700">
        <h3 className="text-sm font-medium text-gray-200">Correlation Significance Matrix</h3>
        <div className="flex space-x-1 rounded bg-gray-800 p-1">
          <button
            type="button"
            aria-pressed={colorMode === 'rho'}
            aria-label="View correlation strength"
            onClick={() => setColorMode('rho')}
            className={`px-3 py-1 text-xs rounded transition-colors ${
              colorMode === 'rho' ? 'bg-blue-600 text-white' : 'text-gray-300 hover:text-white'
            }`}
          >
            Strength ({method === 'pearson' ? 'r' : 'Rho'})
          </button>
          <button
            type="button"
            aria-pressed={colorMode === 'pvalue'}
            aria-label="View correlation significance"
            onClick={() => setColorMode('pvalue')}
            className={`px-3 py-1 text-xs rounded transition-colors ${
              colorMode === 'pvalue' ? 'bg-blue-600 text-white' : 'text-gray-300 hover:text-white'
            }`}
          >
            Significance (P-Value)
          </button>
        </div>
      </div>
      <div
        className="flex-1 min-h-0"
        role="img"
        aria-label="Biomarker correlation significance heatmap matrix"
      >
        <ReactECharts
          option={options}
          style={{ height: '100%', width: '100%' }}
          notMerge={true}
          theme="dark"
        />
      </div>
    </div>
  )
})

export default CorrelationHeatmap
