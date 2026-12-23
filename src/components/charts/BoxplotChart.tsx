import { memo, useMemo } from 'react'
import { useAtomValue } from 'jotai'
import { dataMapAtom } from '../../atom/dataAtom'
import { labels } from '../../data'
import { CHART_PALETTE } from '../../config/chartPalette'
import { DARK_TOOLTIP_STYLE } from '../../config/echarts'
import { parseFiniteNumber } from '../../processors/stats'
import { escapeHtml } from '../../utils/escapeHtml'
import EChart from './EChart'

interface BoxplotChartProps {
  name: string
  values: (number | string | null | undefined)[]
}

const CHART_STYLE = { height: 300, width: '100%' }
const CHART_OPTS = { renderer: 'canvas' as const }

const echartsOptions = {
  backgroundColor: 'transparent',
  tooltip: {
    trigger: 'item' as const,
    confine: true,
    axisPointer: {
      type: 'shadow' as const,
    },
    ...DARK_TOOLTIP_STYLE,
  },
  grid: {
    left: '4%',
    right: '4%',
    bottom: '10%',
    containLabel: true,
  },
  xAxis: {
    type: 'category' as const,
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
    type: 'value' as const,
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

    const series = new Float64Array(rawSeries.length)
    for (let k = 0; k < rawSeries.length; k++) {
      series[k] = rawSeries[k]
    }
    series.sort()

    const min = series[0]
    const max = series[series.length - 1]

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

    const boxIndex = boxData.length
    for (let j = 0; j < series.length; j++) {
      const val = series[j]
      if (val < lowerInnerFence || val > upperInnerFence) {
        seriesOutliers.push([boxIndex, val])
      } else {
        if (val < actualMin) actualMin = val
        if (val > actualMax) actualMax = val
      }
    }

    // Clamp whiskers to box edges so linearly interpolated quartiles never invert past whiskers
    const whiskerMin = actualMin === Number.MAX_VALUE ? min : Math.min(actualMin, q1)
    const whiskerMax = actualMax === -Number.MAX_VALUE ? max : Math.max(actualMax, q3)
    boxData.push([whiskerMin, q1, median, q3, whiskerMax])

    for (const out of seriesOutliers) {
      outliers.push(out)
    }
  }

  return { boxData, outliers }
}

export default memo(({ name, values }: BoxplotChartProps) => {
  const dataMap = useAtomValue(dataMapAtom)
  const unit = dataMap.get(name)?.[2] || ''

  const { periods, data } = useMemo(() => {
    const groupedData: Record<string, number[]> = {}

    const len = Math.min(values.length, labels.length)
    for (let index = 0; index < len; index++) {
      const item = parseFiniteNumber(values[index])
      if (Number.isNaN(item)) continue

      const label = labels[index]
      if (!label || label.length < 6) continue

      const yy = label.slice(0, 2)
      const mm = parseInt(label.slice(2, 4), 10)
      if (Number.isNaN(mm) || mm < 1 || mm > 12) continue
      const year = `20${yy}`
      const half = mm <= 6 ? 'H1' : 'H2'
      const period = `${half} ${year}`

      if (!groupedData[period]) {
        groupedData[period] = []
      }
      groupedData[period].push(item)
    }

    const periods = Object.keys(groupedData).sort((a, b) => {
      const [halfA, yearA] = a.split(' ')
      const [halfB, yearB] = b.split(' ')
      if (yearA !== yearB) return yearA.localeCompare(yearB)
      return halfA.localeCompare(halfB)
    })

    const datasets: number[][] = []
    for (let i = 0; i < periods.length; i++) {
      datasets.push(groupedData[periods[i]])
    }

    if (datasets.length === 0) return { periods: [], data: null }
    return { periods, data: prepareBoxplotData(datasets) }
  }, [values])

  const options = useMemo(() => {
    if (!data || periods.length === 0) return null
    const unitSuffix = unit ? ` ${escapeHtml(unit)}` : ''
    const fmtNum = (raw: unknown) => {
      const n = Number(raw)
      if (!Number.isFinite(n)) return escapeHtml(raw)
      const abs = Math.abs(n)
      return abs > 0 && abs < 0.1 ? String(Number(n.toPrecision(3))) : n.toFixed(2)
    }
    return {
      ...echartsOptions,
      xAxis: {
        ...echartsOptions.xAxis,
        data: periods,
        axisLabel: {
          ...(echartsOptions.xAxis && typeof echartsOptions.xAxis === 'object'
            ? (echartsOptions.xAxis as { axisLabel?: Record<string, unknown> }).axisLabel
            : undefined),
          hideOverlap: true,
        },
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
            formatter: (param: { data?: unknown }) => {
              if (!Array.isArray(param?.data) || param.data.length < 6) return ''
              const periodLabel = periods[Number(param.data[0])] || ''
              return [
                `<strong>${escapeHtml(name)}${periodLabel ? ` (${escapeHtml(periodLabel)})` : ''}</strong>`,
                `Max: ${fmtNum(param.data[5])}${unitSuffix}`,
                `Q3: ${fmtNum(param.data[4])}${unitSuffix}`,
                `Median: ${fmtNum(param.data[3])}${unitSuffix}`,
                `Q1: ${fmtNum(param.data[2])}${unitSuffix}`,
                `Min: ${fmtNum(param.data[1])}${unitSuffix}`,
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
            formatter: (param: { data?: unknown }) => {
              if (!Array.isArray(param?.data) || param.data.length < 2) return ''
              const periodLabel = periods[Number(param.data[0])] || ''
              const formatted = fmtNum(param.data[1])
              return `<strong>${escapeHtml(name)} Outlier</strong>${periodLabel ? ` (${escapeHtml(periodLabel)})` : ''}<br/>Value: ${formatted}${unitSuffix}`
            },
          },
        },
      ],
    }
  }, [data, periods, name, unit])

  if (!options) {
    return (
      <div
        className="flex items-center justify-center h-[300px] text-sm text-gray-400 italic"
        role="status"
        aria-live="polite"
      >
        No numeric measurements available for boxplot distribution.
      </div>
    )
  }

  return (
    <div role="img" aria-label={`${name} boxplot distribution chart`}>
      <EChart option={options} style={CHART_STYLE} notMerge={true} theme="dark" opts={CHART_OPTS} />
    </div>
  )
})
