import React, { useMemo } from 'react'
import { CHART_PALETTE } from '../../config/chartPalette'
import { DARK_TOOLTIP_STYLE } from '../../config/echarts'
import { CorrelationResult } from './types'
import { escapeHtml } from '../../utils/escapeHtml'
import { formatCoeff, formatPValue, selectTopK } from '../../utils/format'
import EChart from '../../components/charts/EChart'

export interface BipartiteCorrelationGraphProps {
  centerId: string
  centerPrefix: 'biomarker' | 'supplement'
  targetPrefix: 'biomarker' | 'supplement'
  correlations: CorrelationResult[]
  method?: 'spearman' | 'pearson'
  ariaLabel: string
  wrapperClassName: string
  repulsion: number
  edgeLength: number
  edgeOpacity: number
  targetLabelColor: string
  getNodeSize: (absRho: number) => number
  getEdgeWidth: (absRho: number) => number
}

const BipartiteCorrelationGraph = React.memo(
  ({
    centerId,
    centerPrefix,
    targetPrefix,
    correlations,
    method = 'spearman',
    ariaLabel,
    wrapperClassName,
    repulsion,
    edgeLength,
    edgeOpacity,
    targetLabelColor,
    getNodeSize,
    getEdgeWidth,
  }: BipartiteCorrelationGraphProps) => {
    const options = useMemo(() => {
      if (!correlations || correlations.length === 0) return {}

      const centerNodeId = `${centerPrefix}:${centerId}`
      const nodes: Array<{
        id: string
        name: string
        symbolSize: number
        rho?: number
        pValue?: number
        itemStyle: { color: string }
        label: { show: boolean; color: string; position: 'top' | 'bottom' }
      }> = [
        {
          id: centerNodeId,
          name: centerId,
          symbolSize: 40,
          itemStyle: {
            color: CHART_PALETTE[0],
          },
          label: { show: true, color: '#fff', position: 'top' },
        },
      ]

      const edges: Array<{
        source: string
        target: string
        sourceName: string
        targetName: string
        value: number
        pValue: number
        lineStyle: {
          width: number
          curveness: number
          color: string
          opacity: number
        }
      }> = []

      const topCorr = selectTopK(correlations, 15, (c) => Math.abs(c.rho))

      for (let i = 0; i < topCorr.length; i++) {
        const corr = topCorr[i]
        const isPositive = corr.rho > 0
        const absRho = Math.abs(corr.rho)
        const signColor = isPositive ? '#10b981' : '#ef4444'
        const targetNodeId = `${targetPrefix}:${corr.name}`

        nodes.push({
          id: targetNodeId,
          name: corr.name,
          symbolSize: getNodeSize(absRho),
          rho: corr.rho,
          pValue: corr.pValue,
          itemStyle: { color: signColor },
          label: { show: true, color: targetLabelColor, position: 'bottom' },
        })

        edges.push({
          source: centerNodeId,
          target: targetNodeId,
          sourceName: centerId,
          targetName: corr.name,
          value: corr.rho,
          pValue: corr.pValue,
          lineStyle: {
            width: getEdgeWidth(absRho),
            curveness: 0.2,
            color: signColor,
            opacity: edgeOpacity,
          },
        })
      }

      const metricLabel = method === 'pearson' ? 'r' : 'Rho'

      return {
        backgroundColor: 'transparent',
        tooltip: {
          trigger: 'item',
          confine: true,
          ...DARK_TOOLTIP_STYLE,
          formatter: (params: unknown) => {
            const p = params as
              | {
                  dataType?: string
                  name?: string
                  data?: {
                    id?: string
                    value?: number
                    pValue?: number
                    rho?: number
                    sourceName?: string
                    targetName?: string
                    source?: string
                    target?: string
                  }
                }
              | undefined
            if (!p) return ''
            if (p.dataType === 'edge' && p.data) {
              const rho = formatCoeff(Number(p.data.value), 3)
              const pVal = formatPValue(Number(p.data.pValue))
              const sourceLabel = escapeHtml(p.data.sourceName ?? p.data.source)
              const targetLabel = escapeHtml(p.data.targetName ?? p.data.target)
              return `${sourceLabel} ↔ ${targetLabel}<br/>${metricLabel}: <strong>${rho}</strong><br/>P-Value: <strong>${pVal}</strong>`
            }
            if (p.dataType === 'node') {
              if (p.data?.id === centerNodeId) return escapeHtml(String(p.name ?? ''))
              if (p.data && p.data.rho !== undefined && p.data.pValue !== undefined) {
                const rho = formatCoeff(Number(p.data.rho), 3)
                const pVal = formatPValue(Number(p.data.pValue))
                return `${escapeHtml(String(p.name ?? ''))}<br/>${metricLabel}: <strong>${rho}</strong><br/>P-Value: <strong>${pVal}</strong>`
              }
            }
            return escapeHtml(String(p.name ?? ''))
          },
        },
        series: [
          {
            type: 'graph',
            layout: 'force',
            roam: true,
            label: {
              show: true,
            },
            force: {
              repulsion,
              edgeLength,
            },
            data: nodes,
            edges,
          },
        ],
      }
    }, [
      centerId,
      centerPrefix,
      targetPrefix,
      correlations,
      method,
      repulsion,
      edgeLength,
      edgeOpacity,
      targetLabelColor,
      getNodeSize,
      getEdgeWidth,
    ])

    if (!correlations || correlations.length === 0) return null

    return (
      <div className={wrapperClassName} role="region" aria-label={ariaLabel}>
        <EChart
          option={options}
          style={{ height: '100%', width: '100%' }}
          notMerge={true}
          theme="dark"
        />
      </div>
    )
  },
)

export default BipartiteCorrelationGraph
