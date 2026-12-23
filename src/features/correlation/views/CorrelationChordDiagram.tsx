import React, { useMemo } from 'react'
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
import { CHART_PALETTE } from '../../../config/chartPalette'
import { DARK_TOOLTIP_STYLE, SAVE_AS_IMAGE_TOOLBOX } from '../../../config/echarts'
import { escapeHtml } from '../../../utils/escapeHtml'
import { formatCoeff, formatPValue } from '../../../utils/format'
import type { GraphSeriesOption } from 'echarts'
import EChart from '../../../components/charts/EChart'
import CorrelationSettings from '../CorrelationSettings'

const CorrelationChordDiagram = React.memo(() => {
  const filteredData = useAtomValue(visibleDataAtom)
  const visibleData = useMemo(() => {
    const nonInferred = filteredData.filter((item) => !item[3]?.inferred)
    return filterCorrelationEligible(nonInferred)
  }, [filteredData])
  const alpha = useAtomValue(correlationAlphaAtom)
  const alternative = useAtomValue(correlationAlternativeAtom)
  const method = useAtomValue(correlationMethodAtom)
  const adjustment = useAtomValue(correlationAdjustmentAtom)
  const { startIndex, endIndex } = useAtomValue(effectiveCorrelationRangeAtom)

  // alpha only filters visible edges; keep raw correlations cached across alpha changes.
  const allPairs = useMemo(() => {
    if (!visibleData || visibleData.length === 0) return []

    const corrOptions = { alpha: 0.05, alternative }
    const validPairs: { source: string; target: string; rho: number; pValue: number }[] = []

    const numData = visibleData.length
    const parsedSeries = visibleData.map(parseBiomarkerNumericSeries)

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
            ? calculatePearson(xSlice, ySlice, corrOptions)
            : calculateSpearman(xSlice, ySlice, corrOptions)

        validPairs.push({
          source: source.name,
          target: target.name,
          rho: result.pcorr,
          pValue: result.pValue,
        })
      }
    }
    return validPairs
  }, [visibleData, alternative, method, startIndex, endIndex])

  const options = useMemo(() => {
    // The correction family is every tested pair, not just the ones that survive the filter.
    const rawP = new Float64Array(allPairs.length)
    for (let i = 0; i < allPairs.length; i++) rawP[i] = allPairs[i].pValue
    const effectiveP = applyPAdjustment(rawP, adjustment)
    const validPairs: typeof allPairs = []
    for (let i = 0; i < allPairs.length; i++) {
      if (effectiveP[i] <= alpha) validPairs.push({ ...allPairs[i], pValue: effectiveP[i] })
    }
    if (validPairs.length === 0) return null

    const nodes: Array<{
      id: string
      name: string
      symbolSize: number
      itemStyle: { color?: string }
      label: {
        show: boolean
        position: 'right'
        color: string
        width: number
        overflow: 'truncate'
        formatter: string
      }
    }> = []
    const edges: Array<{
      source: string
      target: string
      value: number
      pValue: number
      lineStyle: {
        width: number
        curveness: number
        type: 'solid'
        color: string
        opacity: number
      }
    }> = []

    const degreeMap = new Map<string, number>()

    for (let i = 0; i < validPairs.length; i++) {
      const pair = validPairs[i]
      const isPositive = pair.rho > 0
      const absRho = Math.abs(pair.rho)
      const width = 1 + Math.pow(absRho, 3) * 7
      const opacity = 0.35 + absRho * 0.45

      edges.push({
        source: pair.source,
        target: pair.target,
        value: pair.rho,
        pValue: pair.pValue,
        lineStyle: {
          width,
          curveness: 0.3,
          type: 'solid',
          color: isPositive ? '#10b981' : '#ef4444',
          opacity,
        },
      })

      degreeMap.set(pair.source, (degreeMap.get(pair.source) || 0) + 1)
      degreeMap.set(pair.target, (degreeMap.get(pair.target) || 0) + 1)
    }

    const nodeItems = visibleData
      .map((item) => ({
        name: item[0],
        degree: degreeMap.get(item[0]) || 0,
        sortTag: item[3]?.sortTag || item[3]?.tag?.[0] || 'ZZZ',
      }))
      .filter((item) => item.degree > 0)
    nodeItems.sort((a, b) => a.sortTag.localeCompare(b.sortTag) || a.name.localeCompare(b.name))

    const tagGroupsSet = new Set<string>()
    for (let i = 0; i < nodeItems.length; i++) {
      tagGroupsSet.add(nodeItems[i].sortTag)
    }
    const tagColors = new Map<string, string>()
    let colorIdx = 0
    for (const tg of tagGroupsSet) {
      tagColors.set(tg, CHART_PALETTE[colorIdx++ % CHART_PALETTE.length])
    }

    for (let i = 0; i < nodeItems.length; i++) {
      const node = nodeItems[i]
      nodes.push({
        id: node.name,
        name: node.name,
        symbolSize: 10 + node.degree * 2,
        itemStyle: {
          color: tagColors.get(node.sortTag),
        },
        label: {
          show: true,
          position: 'right',
          color: '#a3a3a3',
          width: 120,
          overflow: 'truncate',
          formatter: '{b}',
        },
      })
    }

    return {
      backgroundColor: 'transparent',
      tooltip: {
        confine: true,
        ...DARK_TOOLTIP_STYLE,
        formatter: (params: unknown) => {
          const p = params as
            | {
                dataType?: string
                data?: { value?: number; pValue?: number; source?: string; target?: string }
                name?: string
              }
            | undefined
          if (!p) return ''
          if (p.dataType === 'edge' && p.data) {
            const rho = formatCoeff(Number(p.data.value), 3, { signed: true })
            const pVal = formatPValue(Number(p.data.pValue))
            const metricLabel = method === 'pearson' ? 'r' : 'Rho'
            const pNameLabel = adjustment === 'fdr' ? 'Q-Value (FDR)' : 'P-Value'
            return `${escapeHtml(String(p.data.source ?? ''))} ↔ ${escapeHtml(String(p.data.target ?? ''))}<br/>${metricLabel}: <strong>${rho}</strong><br/>${pNameLabel}: <strong>${pVal}</strong>`
          }
          return escapeHtml(String(p.name ?? ''))
        },
      },
      toolbox: SAVE_AS_IMAGE_TOOLBOX,
      series: [
        {
          type: 'graph',
          layout: 'circular',
          circular: {
            rotateLabel: true,
          },
          roam: true,
          scaleLimit: { min: 0.1, max: 10 },
          label: {
            show: true,
          },
          emphasis: {
            focus: 'adjacency',
            lineStyle: {
              width: 10,
            },
          },
          data: nodes,
          edges,
        } as GraphSeriesOption,
      ],
    }
  }, [visibleData, allPairs, alpha, method, adjustment])

  if (!visibleData || visibleData.length < 2) {
    return (
      <div
        className="w-full h-64 border border-gray-700 rounded bg-dark-bg/80 backdrop-blur-sm mt-4 flex items-center justify-center text-gray-300 text-sm italic"
        role="status"
        aria-live="polite"
      >
        At least two non-inferred biomarkers are needed to display the chord diagram.
      </div>
    )
  }

  return (
    <div className="w-full h-[520px] sm:h-[680px] lg:h-[820px] border border-gray-700 rounded bg-dark-bg/75 backdrop-blur-sm mt-4 overflow-hidden relative flex flex-col">
      <div className="flex flex-wrap justify-between items-center gap-2 px-4 py-2 bg-[#222222] border-b border-gray-700">
        <h3 className="text-sm font-medium text-gray-200">Correlation Chord Diagram</h3>
      </div>
      <CorrelationSettings
        idPrefix="chord-corr"
        className="px-4 py-2 border-b border-gray-700/80 bg-[#1a1a1a]/90 flex flex-col gap-2 shrink-0"
      />
      {!options ? (
        <div
          className="flex-1 flex items-center justify-center text-gray-300 text-sm italic p-6 text-center"
          role="status"
          aria-live="polite"
        >
          No significant correlations found ({adjustment === 'fdr' ? 'q' : 'p'} ≤ {alpha}) to
          display in chord diagram.
        </div>
      ) : (
        <div
          className="flex-1 min-h-0"
          role="region"
          aria-label="Biomarker correlation network chord diagram"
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

export default CorrelationChordDiagram
