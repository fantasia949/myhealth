import React, { useMemo } from 'react'
import { useAtomValue } from 'jotai'
import { visibleDataAtom } from '../../../atom/dataAtom'
import {
  correlationAlphaAtom,
  correlationAlternativeAtom,
  correlationMethodAtom,
} from '../../../atom/correlationAtom'
import { calculatePearson, calculateSpearman } from '../../../processors/stats'
import {
  extractPairedFromParsed,
  filterCorrelationEligible,
  parseBiomarkerNumericSeries,
} from '../../../processors/correlationHelpers'
import { CHART_PALETTE } from '../../../config/chartPalette'
import { DARK_TOOLTIP_STYLE, SAVE_AS_IMAGE_TOOLBOX } from '../../../config/echarts'
import { escapeHtml } from '../../../utils/escapeHtml'
import { formatCoeff } from '../../../utils/format'
import type { GraphSeriesOption } from 'echarts'
import EChart from '../../../components/charts/EChart'

const CorrelationChordDiagram = React.memo(() => {
  const filteredData = useAtomValue(visibleDataAtom)
  const visibleData = useMemo(() => {
    const nonInferred = filteredData.filter((item) => !item[3]?.inferred)
    return filterCorrelationEligible(nonInferred)
  }, [filteredData])
  const alpha = useAtomValue(correlationAlphaAtom)
  const alternative = useAtomValue(correlationAlternativeAtom)
  const method = useAtomValue(correlationMethodAtom)

  const options = useMemo(() => {
    if (!visibleData || visibleData.length === 0) return {}

    const nodes: Array<{
      id: string
      name: string
      symbolSize: number
      itemStyle: { color?: string }
      label: { show: boolean; position: 'right'; color: string; formatter: string }
    }> = []
    const edges: Array<{
      source: string
      target: string
      value: number
      lineStyle: {
        width: number
        curveness: number
        type: 'solid'
        color: string
        opacity: number
      }
    }> = []

    const corrOptions = { alpha, alternative }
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
        const count = extractPairedFromParsed(source, target, x, y)
        if (count < 4) continue

        const xSlice = x.subarray(0, count)
        const ySlice = y.subarray(0, count)
        const result =
          method === 'pearson'
            ? calculatePearson(xSlice, ySlice, corrOptions)
            : calculateSpearman(xSlice, ySlice, corrOptions)

        if (result.pValue <= alpha) {
          validPairs.push({
            source: source.name,
            target: target.name,
            rho: result.pcorr,
            pValue: result.pValue,
          })
        }
      }
    }

    if (validPairs.length === 0) return null

    const degreeMap = new Map<string, number>()

    for (let i = 0; i < validPairs.length; i++) {
      const pair = validPairs[i]
      const isPositive = pair.rho > 0
      const absRho = Math.abs(pair.rho)
      const width = 0.5 + Math.pow(absRho, 4) * 8
      const opacity = 0.1 + absRho * 0.4

      edges.push({
        source: pair.source,
        target: pair.target,
        value: pair.rho,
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

    const nodeItems = visibleData.map((item) => ({
      name: item[0],
      degree: degreeMap.get(item[0]) || 0,
      sortTag: item[3]?.sortTag || item[3]?.tag?.[0] || 'ZZZ',
    }))
    nodeItems.sort((a, b) => a.sortTag.localeCompare(b.sortTag))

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
                data?: { value?: number; source?: string; target?: string }
                name?: string
              }
            | undefined
          if (!p) return ''
          if (p.dataType === 'edge' && p.data) {
            const rho = formatCoeff(Number(p.data.value), 3)
            const metricLabel = method === 'pearson' ? 'r' : 'Rho'
            return `${escapeHtml(String(p.data.source ?? ''))} ↔ ${escapeHtml(String(p.data.target ?? ''))}<br/>${metricLabel}: <strong>${rho}</strong>`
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
  }, [visibleData, alpha, alternative, method])

  if (!visibleData || visibleData.length < 2) {
    return (
      <div
        className="w-full h-64 border border-gray-700 rounded bg-dark-bg/50 mt-4 flex items-center justify-center text-gray-400 text-sm italic"
        role="status"
        aria-live="polite"
      >
        At least two non-inferred biomarkers are needed to display the chord diagram.
      </div>
    )
  }

  if (!options) {
    return (
      <div
        className="w-full h-64 border border-gray-700 rounded bg-dark-bg/50 mt-4 flex items-center justify-center text-gray-400 text-sm italic"
        role="status"
        aria-live="polite"
      >
        No significant correlations found (p ≤ {alpha}) to display in chord diagram.
      </div>
    )
  }

  return (
    <div
      className="w-full h-[800px] border border-gray-700 rounded bg-dark-bg/50 mt-4 overflow-hidden relative"
      role="img"
      aria-label="Biomarker correlation network chord diagram"
    >
      <EChart
        option={options}
        style={{ height: '100%', width: '100%' }}
        notMerge={true}
        theme="dark"
      />
    </div>
  )
})

export default CorrelationChordDiagram
