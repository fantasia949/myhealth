import React, { useMemo } from 'react'
import { CHART_PALETTE } from '../../../config/chartPalette'
import { DARK_TOOLTIP_STYLE } from '../../../config/echarts'
import { CorrelationResult } from '../types'
import { escapeHtml } from '../../../utils/escapeHtml'
import { formatCoeff, formatPValue } from '../../../utils/format'
import EChart from '../../../components/charts/EChart'

interface GraphProps {
  supplementName: string
  correlations: CorrelationResult[]
  method?: 'spearman' | 'pearson'
}

const SupplementCorrelationGraph = React.memo(
  ({ supplementName, correlations, method = 'spearman' }: GraphProps) => {
    const options = useMemo(() => {
      if (!correlations || correlations.length === 0) return {}

      const centerNodeId = `supplement:${supplementName}`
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
          name: supplementName,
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

      const topCorr: typeof correlations = []
      for (let i = 0; i < correlations.length; i++) {
        const c = correlations[i]
        const absRho = Math.abs(c.rho)

        let insertIdx = topCorr.length
        for (let j = 0; j < topCorr.length; j++) {
          if (absRho > Math.abs(topCorr[j].rho)) {
            insertIdx = j
            break
          }
        }

        if (insertIdx < 15) {
          topCorr.splice(insertIdx, 0, c)
          if (topCorr.length > 15) {
            topCorr.pop()
          }
        }
      }

      for (let i = 0; i < topCorr.length; i++) {
        const c = topCorr[i]
        const isPositive = c.rho > 0
        const signColor = isPositive ? '#10b981' : '#ef4444'
        const targetNodeId = `biomarker:${c.name}`
        nodes.push({
          id: targetNodeId,
          name: c.name,
          symbolSize: Math.max(15, Math.abs(c.rho) * 50),
          itemStyle: { color: signColor },
          label: { show: true, color: '#aaa', position: 'bottom' },
          rho: c.rho,
          pValue: c.pValue,
        })

        edges.push({
          source: centerNodeId,
          target: targetNodeId,
          sourceName: supplementName,
          targetName: c.name,
          value: c.rho,
          pValue: c.pValue,
          lineStyle: {
            width: Math.max(1, Math.pow(Math.abs(c.rho), 2) * 10),
            curveness: 0.2,
            color: signColor,
            opacity: 0.8,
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
              const sourceLabel = escapeHtml(p.data.sourceName ?? p.data.source)
              const targetLabel = escapeHtml(p.data.targetName ?? p.data.target)
              const rho = formatCoeff(Number(p.data.value), 3)
              const pVal = formatPValue(Number(p.data.pValue))
              return `${sourceLabel} ↔ ${targetLabel}<br/>${metricLabel}: <strong>${rho}</strong><br/>P-Value: <strong>${pVal}</strong>`
            }
            if (p.dataType === 'node') {
              if (p.data?.id === centerNodeId) return escapeHtml(p.name)
              if (p.data && p.data.rho !== undefined && p.data.pValue !== undefined) {
                const rho = formatCoeff(Number(p.data.rho), 3)
                const pStr = formatPValue(Number(p.data.pValue))
                return `${escapeHtml(p.name)}<br/>${metricLabel}: <strong>${rho}</strong><br/>P-Value: <strong>${pStr}</strong>`
              }
            }
            return ''
          },
        },
        series: [
          {
            type: 'graph',
            layout: 'force',
            data: nodes,
            edges,
            roam: true,
            label: {
              position: 'right',
            },
            force: {
              repulsion: 200,
              edgeLength: 100,
            },
          },
        ],
      }
    }, [supplementName, correlations, method])

    if (!correlations || correlations.length === 0) return null

    return (
      <div
        className="w-full h-full"
        role="img"
        aria-label={`Biomarker correlation graph for ${supplementName}`}
      >
        <EChart
          option={options}
          theme="dark"
          style={{ height: '100%', width: '100%' }}
          opts={{ renderer: 'svg' }}
          notMerge={true}
        />
      </div>
    )
  },
)

export default SupplementCorrelationGraph
