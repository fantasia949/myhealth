import { memo, useMemo } from 'react'
import { CHART_PALETTE } from '../../../config/chartPalette'
import { DARK_TOOLTIP_STYLE } from '../../../config/echarts'
import { escapeHtml } from '../../../utils/escapeHtml'
import { formatCoeff, formatPValue, selectTopK } from '../../../utils/format'
import EChart from '../../../components/charts/EChart'

interface FocusedCorrelationChartProps {
  correlations: Array<[string, number, number, number]> // name, statistic, pValue, coeff
  alpha: number
  /** When true, the p-value slot holds FDR-adjusted q-values and is labelled accordingly. */
  adjusted?: boolean
}

export default memo(({ correlations, alpha, adjusted = false }: FocusedCorrelationChartProps) => {
  const options = useMemo(() => {
    const displayCorrelations = selectTopK(correlations, 20, (c) => Math.abs(c[3])).sort(
      (a, b) => a[3] - b[3],
    )
    const displayLen = displayCorrelations.length

    const names: string[] = []
    const values: {
      value: number
      pValue: number
      itemStyle: { color: string; opacity: number }
      label: { position: 'inside' | 'left' | 'right' }
    }[] = []

    for (let i = 0; i < displayLen; i++) {
      const c = displayCorrelations[i]
      names.push(c[0])
      const ratio = alpha > 0 ? Math.min(1, Math.max(0, c[2] / alpha)) : 0
      const opacity = Math.max(0.45, 1 - ratio * 0.55)

      values.push({
        value: c[3],
        pValue: c[2],
        itemStyle: {
          color: c[3] > 0 ? CHART_PALETTE[7] : c[3] < 0 ? CHART_PALETTE[0] : '#888888',
          opacity,
        },
        label: {
          position: Math.abs(c[3]) < 0.45 ? (c[3] >= 0 ? 'right' : 'left') : 'inside',
        },
      })
    }

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis' as const,
        confine: true,
        axisPointer: { type: 'shadow' as const },
        ...DARK_TOOLTIP_STYLE,
        formatter: (params: unknown) => {
          if (!Array.isArray(params) || params.length === 0) return ''
          const p = params[0] as { name?: string; value?: number; data?: { pValue?: number } }
          const pText = formatPValue(Number(p?.data?.pValue))
          return `${escapeHtml(String(p.name ?? ''))}<br/>Correlation: <strong>${formatCoeff(Number(p.value), 4, { signed: true })}</strong><br/>${adjusted ? 'Q-Value (FDR)' : 'P-Value'}: <strong>${pText}</strong>`
        },
      },
      grid: {
        left: '3%',
        right: '4%',
        bottom: '3%',
        top: '10%',
        containLabel: true,
      },
      xAxis: {
        type: 'value' as const,
        min: -1,
        max: 1,
        splitLine: {
          lineStyle: { color: '#333', type: 'dashed' as const },
        },
      },
      yAxis: {
        type: 'category' as const,
        data: names,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { width: 120, overflow: 'truncate' as const },
      },
      series: [
        {
          type: 'bar',
          data: values,
          label: {
            show: true,
            formatter: (params: { value?: unknown }) => formatCoeff(Number(params.value), 2),
          },
        },
      ],
    }
  }, [correlations, alpha, adjusted])

  if (correlations.length === 0) return null

  const chartHeight = Math.max(300, Math.min(correlations.length, 20) * 30)

  return (
    <div role="img" aria-label="Significant biomarker correlation coefficients bar chart">
      <EChart
        option={options}
        style={{ height: chartHeight, width: '100%' }}
        theme="dark"
        notMerge={true}
      />
    </div>
  )
})
