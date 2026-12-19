import { memo, useMemo } from 'react'
import ReactECharts from 'echarts-for-react'
import { CHART_PALETTE } from '../../../config/chartPalette'
import type { EChartsOption } from 'echarts'
import { escapeHtml } from '../../../utils/escapeHtml'

interface CorrelationVolcanoPlotProps {
  correlations: Array<[string, number, number, number]> // name, statistic, pValue, coeff
  alpha: number
}

const CHART_STYLE = { height: 400, width: '100%' }

export default memo(({ correlations, alpha }: CorrelationVolcanoPlotProps) => {
  const options = useMemo<EChartsOption>(() => {
    let maxNonZeroLogP = 0
    for (let i = 0; i < correlations.length; i++) {
      const pValue = correlations[i][2]
      if (pValue > 0) {
        const logP = -Math.log10(pValue)
        if (logP > maxNonZeroLogP) maxNonZeroLogP = logP
      }
    }
    const zeroLogPCap = Math.max(10, Math.ceil(maxNonZeroLogP) + 1)
    let maxPlotLogP = maxNonZeroLogP

    // Optimization: Replace Array.map() with a classic for-loop and dense array push
    // to avoid closure allocation and function call overhead for each element.
    const data = []
    for (let i = 0; i < correlations.length; i++) {
      const c = correlations[i]
      const name = c[0]
      const pValue = c[2]
      const coeff = c[3]
      const logPValue = pValue === 0 ? zeroLogPCap : -Math.log10(pValue)
      if (logPValue > maxPlotLogP) maxPlotLogP = logPValue

      let color = '#888888' // Default Gray for insignificant

      if (pValue <= alpha) {
        if (coeff > 0) {
          color = CHART_PALETTE[7] // Blue for positive significant
        } else if (coeff < 0) {
          color = CHART_PALETTE[0] // Red for negative significant
        }
      }

      data.push({
        value: [coeff, logPValue, pValue, name],
        itemStyle: { color },
      })
    }

    const alphaThreshold = -Math.log10(alpha)
    const yAxisMax = Number((Math.max(maxPlotLogP, alphaThreshold) * 1.1).toFixed(2))

    return {
      backgroundColor: 'transparent',
      grid: {
        left: '5%',
        right: '5%',
        bottom: '10%',
        top: '10%',
        containLabel: true,
      },
      tooltip: {
        trigger: 'item',
        formatter: (params: any) => {
          const p = params.data.value
          return `${escapeHtml(p[3])}<br/>Correlation: <strong>${p[0].toFixed(4)}</strong><br/>P-Value: <strong>${p[2].toExponential(2)}</strong>`
        },
      },
      xAxis: {
        name: 'Correlation Coefficient (Effect Size)',
        nameLocation: 'middle',
        nameGap: 30,
        type: 'value',
        min: -1,
        max: 1,
        splitLine: {
          lineStyle: { color: '#333', type: 'dashed' },
        },
      },
      yAxis: {
        name: '-log10(p-value) (Significance)',
        nameLocation: 'middle',
        nameGap: 40,
        type: 'value',
        min: 0,
        max: yAxisMax,
        splitLine: {
          lineStyle: { color: '#333', type: 'dashed' },
        },
      },
      series: [
        {
          type: 'scatter',
          data: data,
          symbolSize: 8,
          markLine: {
            silent: true,
            lineStyle: { type: 'dashed', color: '#ccc' },
            data: [
              { xAxis: 0, label: { formatter: ' ' } },
              { yAxis: alphaThreshold, label: { formatter: `alpha=${alpha}` } },
            ],
          },
        },
      ],
    }
  }, [correlations, alpha])

  if (correlations.length === 0) return null

  return (
    <div role="img" aria-label={`Correlation volcano plot at alpha ${alpha}`}>
      <ReactECharts option={options} style={CHART_STYLE} theme="dark" notMerge={true} />
    </div>
  )
})
