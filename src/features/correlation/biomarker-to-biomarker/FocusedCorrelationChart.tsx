import { memo, useMemo } from 'react'
import ReactECharts from 'echarts-for-react'
import { CHART_PALETTE } from '../../../config/chartPalette'
import { escapeHtml } from '../../../utils/escapeHtml'

interface FocusedCorrelationChartProps {
  correlations: Array<[string, number, number, number]> // name, statistic, pValue, coeff
  alpha: number
}

export default memo(({ correlations, alpha }: FocusedCorrelationChartProps) => {
  const options = useMemo(() => {
    const len = correlations.length
    const isLarge = len > 20
    const displayLen = isLarge ? 20 : len

    // ⚡ Bolt Optimization: Replace O(N log N) full array sort and [...correlations] spread
    // with an O(N) single-pass loop that maintains bounded top 20 strongest correlations by |coeff|.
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
      itemStyle: { color: string; opacity: number }
      label: { position: 'inside' | 'left' | 'right' }
    }[] = []

    for (let i = 0; i < displayLen; i++) {
      const c = displayCorrelations[i]

      names.push(c[0])

      // Scale opacity based on how close the pValue is to the chosen alpha threshold
      // Closer to 0 -> 1.0 opacity. Closer to alpha -> 0.3 opacity.
      const ratio = Math.min(1, Math.max(0, c[2] / alpha))
      const opacity = Math.max(0.3, 1 - ratio * 0.7)

      values.push({
        value: c[3],
        itemStyle: {
          color: c[3] > 0 ? CHART_PALETTE[7] : CHART_PALETTE[0], // Blue for positive, Red for negative
          opacity: opacity,
        },
        label: {
          position: Math.abs(c[3]) < 0.25 ? (c[3] >= 0 ? 'right' : 'left') : 'inside',
        },
      })
    }

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        confine: true,
        axisPointer: { type: 'shadow' },
        formatter: (params: any) => {
          if (!Array.isArray(params) || params.length === 0) return ''
          const p = params[0]
          return `${escapeHtml(String(p.name ?? ''))}<br/>Correlation: <strong>${Number(p.value).toFixed(4)}</strong>`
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
        type: 'value',
        min: -1,
        max: 1,
        splitLine: {
          lineStyle: { color: '#333', type: 'dashed' },
        },
      },
      yAxis: {
        type: 'category',
        data: names,
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [
        {
          type: 'bar',
          data: values,
          label: {
            show: true,
            formatter: (params: any) => Number(params.value).toFixed(2),
          },
        },
      ],
    }
  }, [correlations, alpha])

  if (correlations.length === 0) return null

  const chartHeight = Math.max(300, Math.min(correlations.length, 20) * 30)

  return (
    <div role="img" aria-label="Significant biomarker correlation coefficients bar chart">
      <ReactECharts
        option={options}
        style={{ height: chartHeight, width: '100%' }}
        theme="dark"
        notMerge={true}
      />
    </div>
  )
})
