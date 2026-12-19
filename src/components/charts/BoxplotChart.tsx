import { memo, useMemo } from 'react'
import ReactECharts from 'echarts-for-react'
import { labels } from '../../data'
import { CHART_PALETTE } from '../../config/chartPalette'
import { parseFiniteNumber } from '../../processors/stats'
import { escapeHtml } from '../../utils/escapeHtml'

interface BoxplotChartProps {
  name: string
  values: (number | string | null | undefined)[]
}

const echartsOptions = {
  style: { height: 300, width: '100%' },
  theme: 'dark',
  backgroundColor: 'transparent',
  tooltip: {
    trigger: 'item',
    axisPointer: {
      type: 'shadow',
    },
    backgroundColor: '#111111',
    borderColor: '#3a3a3a80',
    textStyle: {
      color: '#f0f0f0',
    },
  },
  grid: {
    left: '4%',
    right: '4%',
    bottom: '10%',
    containLabel: true,
  },
  xAxis: {
    type: 'category',
    boundaryGap: true,
    nameGap: 30,
    splitArea: {
      show: false,
    },
    splitLine: {
      show: false,
    },
  },
  yAxis: {
    type: 'value',
    name: 'Value',
    scale: true,
    splitArea: {
      show: true,
    },
  },
}

// Custom implementation of prepareBoxplotData to avoid ecStat version issues
function prepareBoxplotData(data: number[][]) {
  const boxData = []
  const outliers = []

  for (let i = 0; i < data.length; i++) {
    const rawSeries = data[i]
    if (rawSeries.length === 0) continue

    // ⚡ Bolt Optimization: Replace arr.slice().sort(...) with a dense array copy
    // and standard sort to avoid V8 sparse array allocation and chained closure creation.
    const series = new Float64Array(rawSeries.length)
    for (let k = 0; k < rawSeries.length; k++) {
      series[k] = rawSeries[k]
    }
    series.sort()

    const min = series[0]
    const max = series[series.length - 1]

    // Simple percentile calculator
    const getPercentile = (p: number) => {
      const index = (series.length - 1) * p
      const lower = Math.floor(index)
      const upper = Math.ceil(index)
      const weight = index - lower
      if (upper >= series.length) return series[lower]
      return series[lower] * (1 - weight) + series[upper] * weight
    }

    const q1 = getPercentile(0.25)
    const median = getPercentile(0.5)
    const q3 = getPercentile(0.75)
    const iqr = q3 - q1

    const lowerInnerFence = q1 - 1.5 * iqr
    const upperInnerFence = q3 + 1.5 * iqr

    const seriesOutliers = []
    let actualMin = Number.MAX_VALUE
    let actualMax = -Number.MAX_VALUE

    for (let j = 0; j < series.length; j++) {
      const val = series[j]
      if (val < lowerInnerFence || val > upperInnerFence) {
        seriesOutliers.push([i, val])
      } else {
        if (val < actualMin) actualMin = val
        if (val > actualMax) actualMax = val
      }
    }

    // In boxplot: [min, Q1, median, Q3, max]
    // using actual min/max inside fences to draw whiskers
    boxData.push([
      actualMin === Number.MAX_VALUE ? min : actualMin,
      q1,
      median,
      q3,
      actualMax === -Number.MAX_VALUE ? max : actualMax,
    ])

    for (const out of seriesOutliers) {
      outliers.push(out)
    }
  }

  return { boxData, outliers }
}

export default memo(({ name, values }: BoxplotChartProps) => {
  const { periods, data } = useMemo(() => {
    // Group values by 6-month period (H1/H2)
    const groupedData: Record<string, number[]> = {}

    const len = values.length
    for (let index = 0; index < len; index++) {
      const item = parseFiniteNumber(values[index])
      if (Number.isNaN(item)) continue

      const label = labels[index]
      if (!label || label.length < 6) continue

      // Label is YYMMDD
      const yy = label.slice(0, 2)
      const mm = parseInt(label.slice(2, 4), 10)

      const year = `20${yy}`
      const half = mm <= 6 ? 'H1' : 'H2'
      const period = `${half} ${year}`

      if (!groupedData[period]) {
        groupedData[period] = []
      }
      groupedData[period].push(item)
    }

    // Ensure chronological ordering by sorting keys
    const periods = Object.keys(groupedData).sort((a, b) => {
      // a and b are like 'H1 2023', 'H2 2023'
      const [halfA, yearA] = a.split(' ')
      const [halfB, yearB] = b.split(' ')
      if (yearA !== yearB) return yearA.localeCompare(yearB)
      return halfA.localeCompare(halfB)
    })

    // Optimization: Replace Object.keys().map() chaining with a single classic loop
    const datasetsLen = periods.length
    const datasets: number[][] = []
    for (let i = 0; i < datasetsLen; i++) {
      datasets.push(groupedData[periods[i]])
    }

    if (datasets.length === 0) return { periods: [], data: null }

    // prepareBoxplotData expects an array of datasets
    return { periods, data: prepareBoxplotData(datasets) }
  }, [values])

  if (!data || periods.length === 0) return null

  const options = {
    ...echartsOptions,
    xAxis: {
      ...echartsOptions.xAxis,
      data: periods,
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
        name: 'boxplot',
        type: 'boxplot',
        data: data.boxData,
        itemStyle: {
          color: CHART_PALETTE[7] + '88',
          borderColor: CHART_PALETTE[7],
        },
        tooltip: {
          formatter: function (param: any) {
            return [
              '<strong>' + escapeHtml(name) + ' Distribution</strong>',
              'Max: ' + param.data[5].toFixed(2),
              'Q3: ' + param.data[4].toFixed(2),
              'Median: ' + param.data[3].toFixed(2),
              'Q1: ' + param.data[2].toFixed(2),
              'Min: ' + param.data[1].toFixed(2),
            ].join('<br/>')
          },
        },
      },
      {
        name: 'outlier',
        type: 'scatter',
        data: data.outliers,
        itemStyle: {
          color: CHART_PALETTE[6],
        },
        tooltip: {
          formatter: function (param: any) {
            return `<strong>Outlier</strong><br/>Value: ${escapeHtml(param.data[1])}`
          },
        },
      },
    ],
  }

  return (
    <div role="img" aria-label={`${name} boxplot distribution chart`}>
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
