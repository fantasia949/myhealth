import { memo, useMemo } from 'react'
import { CHART_PALETTE } from '../../../config/chartPalette'
import { DARK_TOOLTIP_STYLE } from '../../../config/echarts'
import { escapeHtml } from '../../../utils/escapeHtml'
import { formatPValue } from '../../../utils/format'
import EChart from '../../../components/charts/EChart'

interface FocusedCorrelationChartProps {
  correlations: Array<[string, number, number, number]> // name, statistic, pValue, coeff
  alpha: number
}

export default memo(({ correlations, alpha }: FocusedCorrelationChartProps) => {
  const options = useMemo(() => {
    const len = correlations.length
    const isLarge = len > 20
    const displayLen = isLarge ? 20 : len

    let displayCorrelations: typeof correlations = []

    if (isLarge) {
      const topByStrength: typeof correlations = []
      for (let i = 0; i < len; i++) {
        const c = correlations[i]
        const absCoeff = Math.abs(c[3])
        if (topByStrength.length < 20) {
          topByStrength.push(c)
          let k = topByStrength.length - 1
          while (k > 0 && Math.abs(topByStrength[k][3]) < Math.abs(topByStrength[k - 1][3])) {
            const tmp = topByStrength[k]
            topByStrength[k] = topByStrength[k - 1]
            topByStrength[k - 1] = tmp
            k--
          }
        } else if (absCoeff > Math.abs(topByStrength[0][3])) {
          topByStrength[0] = c
          let k = 0
          while (k < 19 && Math.abs(topByStrength[k][3]) > Math.abs(topByStrength[k + 1][3])) {
            const tmp = topByStrength[k]
            topByStrength[k] = topByStrength[k + 1]
            topByStrength[k + 1] = tmp
            k++
          }
        }
      }
      displayCorrelations = topByStrength.sort((a, b) => a[3] - b[3])
    } else {
      displayCorrelations = [...correlations].sort((a, b) => a[3] - b[3])
    }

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
      const opacity = Math.max(0.3, 1 - ratio * 0.7)

      values.push({
        value: c[3],
        pValue: c[2],
        itemStyle: {
          color: c[3] > 0 ? CHART_PALETTE[7] : c[3] < 0 ? CHART_PALETTE[0] : '#888888',
          opacity,
        },
        label: {
          position: Math.abs(c[3]) < 0.25 ? (c[3] >= 0 ? 'right' : 'left') : 'inside',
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
          return `${escapeHtml(String(p.name ?? ''))}<br/>Correlation: <strong>${Number(p.value).toFixed(4)}</strong><br/>P-Value: <strong>${pText}</strong>`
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
            formatter: (params: { value?: unknown }) => Number(params.value).toFixed(2),
          },
        },
      ],
    }
  }, [correlations, alpha])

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
