import React, { useMemo } from 'react'
import { CHART_PALETTE } from '../../../config/chartPalette'
import { DARK_TOOLTIP_STYLE } from '../../../config/echarts'
import { CorrelationResult } from '../types'
import { escapeHtml } from '../../../utils/escapeHtml'
import { formatCoeff, formatPValue } from '../../../utils/format'
import EChart from '../../../components/charts/EChart'

interface GraphProps {
  biomarkerId: string
  correlations: CorrelationResult[]
  method?: 'spearman' | 'pearson'
}

const BiomarkerCorrelationGraph = React.memo(
  ({ biomarkerId, correlations, method = 'spearman' }: GraphProps) => {
    const options = useMemo(() => {
      if (!correlations || correlations.length === 0) return {}

      const centerNodeId = `biomarker:${biomarkerId}`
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
          name: biomarkerId,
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
        const corr = topCorr[i]
        const isPositive = corr.rho > 0
        const absRho = Math.abs(corr.rho)
        const targetNodeId = `supplement:${corr.name}`
        const size = 10 + Math.pow(absRho, 2) * 80

        nodes.push({
          id: targetNodeId,
          name: corr.name,
          symbolSize: size,
          rho: corr.rho,
          pValue: corr.pValue,
          itemStyle: {
            color: isPositive ? '#10b981' : '#ef4444',
          },
          label: { show: true, color: '#a3a3a3', position: 'bottom' },
        })

        edges.push({
          source: centerNodeId,
          target: targetNodeId,
          sourceName: biomarkerId,
          targetName: corr.name,
          value: corr.rho,
          pValue: corr.pValue,
          lineStyle: {
            width: 1 + Math.pow(absRho, 2) * 8,
            curveness: 0.2,
            color: isPositive ? '#10b981' : '#ef4444',
            opacity: 0.75,
          },
        })
      }

      const metricLabel = method === 'pearson' ? 'r' : 'Rho'

      return {
        backgroundColor: 'transparent',
        tooltip: {
          confine: true,
          ...DARK_TOOLTIP_STYLE,
          formatter: (params: unknown) => {
            const p = params as
              | {
                  dataType?: string
                  name?: string
                  data?: {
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
            if (p.dataType === 'node' && p.data && p.data.rho !== undefined) {
              const rho = formatCoeff(Number(p.data.rho), 3)
              const pVal = formatPValue(Number(p.data.pValue))
              return `${escapeHtml(String(p.name ?? ''))}<br/>${metricLabel}: <strong>${rho}</strong><br/>P-Value: <strong>${pVal}</strong>`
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
              repulsion: 260,
              edgeLength: 110,
            },
            data: nodes,
            edges,
          },
        ],
      }
    }, [biomarkerId, correlations, method])

    if (!correlations || correlations.length === 0) return null

    return (
      <div
        className="w-full h-[500px] border border-gray-700 rounded bg-dark-bg/50 mt-4 overflow-hidden relative"
        role="img"
        aria-label={`Supplement correlation graph for ${biomarkerId}`}
      >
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

export default BiomarkerCorrelationGraph
