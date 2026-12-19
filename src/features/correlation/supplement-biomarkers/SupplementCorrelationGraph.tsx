import React, { useMemo } from 'react'
import ReactECharts from 'echarts-for-react'
import { CHART_PALETTE } from '../../../config/chartPalette'
import { CorrelationResult } from '../types'
import { escapeHtml } from '../../../utils/escapeHtml'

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
      const nodes = [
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

      const edges: any[] = []

      // ⚡ Bolt Optimization: Replace O(N log N) full sort and slice with an O(N) top-K loop
      // to eliminate intermediate array allocations and avoid sorting thousands of correlations
      // when we only need the top 15 to avoid clutter.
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

      // ⚡ Bolt Optimization: Replace .forEach() with a standard for-loop to eliminate closure allocation overhead.
      for (let i = 0; i < topCorr.length; i++) {
        const c = topCorr[i]
        const isPositive = c.rho > 0
        const signColor = isPositive ? '#10b981' : '#ef4444'
        const targetNodeId = `biomarker:${c.name}`
        nodes.push({
          id: targetNodeId,
          name: c.name,
          symbolSize: Math.max(15, Math.abs(c.rho) * 50),
          itemStyle: {
            color: signColor,
          },
          label: { show: true, color: '#aaa', position: 'bottom' },
          rho: c.rho,
          pValue: c.pValue,
        } as any)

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
          backgroundColor: '#111111',
          borderColor: '#3a3a3a80',
          textStyle: { color: '#f0f0f0' },
          formatter: (params: any) => {
            if (params.dataType === 'edge' && params.data) {
              const sourceLabel = escapeHtml(params.data.sourceName ?? params.data.source)
              const targetLabel = escapeHtml(params.data.targetName ?? params.data.target)
              const rho = Number(params.data.value).toFixed(4)
              const pVal = Number(params.data.pValue).toFixed(4)
              return `${sourceLabel} ↔ ${targetLabel}<br/>${metricLabel}: <strong>${rho}</strong><br/>P-Value: <strong>${pVal}</strong>`
            }
            if (params.dataType === 'node') {
              if (params.data?.id === centerNodeId) return escapeHtml(params.name)

              // ⚡ Bolt Optimization: Replaced O(N) Array.find() inside the tooltip formatter
              // with O(1) direct property access. Tooltip formatters fire continuously on mousemove,
              // making Array.find an expensive operation that can cause main thread hitching.
              if (
                params.data &&
                params.data.rho !== undefined &&
                params.data.pValue !== undefined
              ) {
                return `${escapeHtml(params.name)}<br/>${metricLabel}: <strong>${params.data.rho.toFixed(
                  4,
                )}</strong><br/>P-Value: <strong>${params.data.pValue.toFixed(4)}</strong>`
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
            edges: edges,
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

    return (
      <div
        className="w-full h-full"
        role="img"
        aria-label={`Biomarker correlation graph for ${supplementName}`}
      >
        <ReactECharts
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
