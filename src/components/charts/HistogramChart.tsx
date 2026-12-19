import { memo, useMemo } from 'react'
import ReactECharts from 'echarts-for-react'
import * as echarts from 'echarts'
import * as ecStat from 'echarts-stat'
import { CHART_PALETTE } from '../../config/chartPalette'
import { parseFiniteNumber } from '../../processors/stats'
import { escapeHtml } from '../../utils/escapeHtml'

echarts.registerTransform((ecStat as any).transform.histogram)

interface HistogramChartProps {
  name: string
  values: (number | string | null | undefined)[]
}

const echartsOptions = {
  style: { height: 300, width: '100%' },
  theme: 'dark',
  color: CHART_PALETTE,
  backgroundColor: 'transparent',
  tooltip: {
    trigger: 'item',
    backgroundColor: '#111111',
    borderColor: '#3a3a3a80',
    textStyle: {
      color: '#f0f0f0',
    },
  },
  grid: {
    left: '10%',
    right: '10%',
    bottom: '15%',
    containLabel: true,
  },
  xAxis: {
    type: 'value',
    name: 'Value',
    nameLocation: 'middle',
    nameGap: 30,
    scale: true,
  },
  yAxis: {
    type: 'value',
    name: 'Frequency',
    minInterval: 1,
  },
}

export default memo(({ name, values }: HistogramChartProps) => {
  const { data, isConstant, constantValue } = useMemo(() => {
    const validData: number[][] = []
    let minVal = Infinity
    let maxVal = -Infinity
    const len = values.length
    for (let i = 0; i < len; i++) {
      const val = parseFiniteNumber(values[i])
      if (!Number.isNaN(val)) {
        validData.push([val])
        if (val < minVal) minVal = val
        if (val > maxVal) maxVal = val
      }
    }
    return {
      data: validData,
      isConstant: validData.length > 0 && minVal === maxVal,
      constantValue: validData.length > 0 ? minVal : 0,
    }
  }, [values])

  if (data.length === 0) return null

  const escapedName = escapeHtml(name)
  const constantPadding = constantValue === 0 ? 0.5 : Math.abs(constantValue) * 0.1

  const options = isConstant
    ? {
        ...echartsOptions,
        xAxis: {
          ...echartsOptions.xAxis,
          min: constantValue - constantPadding,
          max: constantValue + constantPadding,
        },
        yAxis: {
          ...echartsOptions.yAxis,
          minInterval: 1,
        },
        title: {
          text: `${name} Distribution`,
          left: 'center',
          textStyle: {
            color: '#ccc',
          },
        },
        series: [
          {
            name: 'Histogram',
            type: 'bar',
            barWidth: '30%',
            data: [[constantValue, data.length, constantValue, constantValue]],
            label: {
              show: true,
              position: 'top',
            },
            itemStyle: {
              color: CHART_PALETTE[0] + '88',
              borderColor: CHART_PALETTE[0],
            },
            tooltip: {
              formatter: (params: any) => {
                const val = params.value
                return `<strong>${escapedName} Range</strong><br/>${Number(val[2]).toFixed(2)} - ${Number(val[3]).toFixed(2)}<br/>Frequency: ${val[1]}`
              },
            },
          },
        ],
      }
    : {
        ...echartsOptions,
        title: {
          text: `${name} Distribution`,
          left: 'center',
          textStyle: {
            color: '#ccc',
          },
        },
        dataset: [
          {
            source: data,
          },
          {
            transform: {
              type: 'ecStat:histogram',
            },
          },
        ],
        series: [
          {
            name: 'Histogram',
            type: 'bar',
            barWidth: '99.3%',
            label: {
              show: true,
              position: 'top',
            },
            datasetIndex: 1,
            itemStyle: {
              color: CHART_PALETTE[0] + '88',
              borderColor: CHART_PALETTE[0],
            },
            tooltip: {
              formatter: (params: any) => {
                const val = params.value
                // ecStat:histogram dataset format: [mean, count, min, max]
                const minStr = Number.isFinite(val[2]) ? val[2].toFixed(2) : 'N/A'
                const maxStr = Number.isFinite(val[3]) ? val[3].toFixed(2) : 'N/A'
                return `<strong>${escapedName} Range</strong><br/>${minStr} - ${maxStr}<br/>Frequency: ${val[1]}`
              },
            },
          },
        ],
      }

  return (
    <div role="img" aria-label={`${name} value distribution histogram`}>
      <ReactECharts
        option={options}
        style={echartsOptions.style}
        notMerge={true}
        theme="dark"
        opts={{ renderer: 'canvas' }}
      />
    </div>
  )
})
