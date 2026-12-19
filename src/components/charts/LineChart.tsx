import { memo, useMemo } from 'react'
import ReactECharts from 'echarts-for-react'
import type { MarkAreaComponentOption } from 'echarts'
import { useAtomValue } from 'jotai'
import { dataMapAtom } from '../../atom/dataAtom'
import { labels, formattedLabels } from '../../data'
import { CHART_PALETTE } from '../../config/chartPalette'
import { parseFiniteNumber } from '../../processors/stats'
import { escapeHtml } from '../../utils/escapeHtml'

interface LineChartProps {
  name: string
  values: (number | string | null | undefined)[]
  rangeStr?: string
}

const echartsOptions = {
  style: { height: 300, width: '100%' },
  theme: 'dark',
  backgroundColor: 'transparent',
  color: CHART_PALETTE,
  animation: false,
  tooltip: {
    trigger: 'axis',
    backgroundColor: '#111111',
    borderColor: '#3a3a3a80',
    textStyle: {
      color: '#f0f0f0',
    },
  },
  grid: {
    left: '3%',
    right: '4%',
    bottom: '3%',
    containLabel: true,
  },
  xAxis: {
    type: 'time',
    boundaryGap: false,
    axisLine: { show: false },
    axisTick: { show: false },
    splitLine: { show: false },
  },
  yAxis: {
    type: 'value',
    scale: true, // This makes the axis adjust to the data range
    splitLine: { lineStyle: { color: '#3a3a3a80', type: 'dashed', width: 1 } },
  },
}

export default memo(({ name, values, rangeStr }: LineChartProps) => {
  const dataMap = useAtomValue(dataMapAtom)
  const unit = dataMap.get(name)?.[2] || ''

  // Map null/undefined/non-numeric values to '-' and pair them with labels
  // Preserving missing points prevents misrepresenting data gaps (connectNulls: false by default)
  const { data, dataMin, dataMax, validCount } = useMemo(() => {
    const numLabels = labels.length
    const result: [string, number | string][] = []
    let minVal = Infinity
    let maxVal = -Infinity
    let count = 0
    for (let i = 0; i < numLabels; i++) {
      const num = parseFiniteNumber(values[i])
      if (!Number.isNaN(num)) {
        if (num < minVal) minVal = num
        if (num > maxVal) maxVal = num
        count++
        result.push([formattedLabels[i], num])
      } else {
        result.push([formattedLabels[i], '-'])
      }
    }
    return {
      data: result,
      dataMin: minVal === Infinity ? undefined : minVal,
      dataMax: maxVal === -Infinity ? undefined : maxVal,
      validCount: count,
    }
  }, [values])

  const options = useMemo(() => {
    let markArea: MarkAreaComponentOption | undefined = undefined

    if (rangeStr) {
      let min: number | undefined
      let max: number | undefined

      if (rangeStr.includes(' - ')) {
        const parts = rangeStr.split(' - ')
        min = parseFloat(parts[0])
        max = parseFloat(parts[1])
      } else if (rangeStr.startsWith('>=')) {
        min = parseFloat(rangeStr.slice(2))
      } else if (rangeStr.startsWith('<=')) {
        max = parseFloat(rangeStr.slice(2))
      } else if (rangeStr.startsWith('>')) {
        min = parseFloat(rangeStr.slice(1))
      } else if (rangeStr.startsWith('<')) {
        max = parseFloat(rangeStr.slice(1))
      }

      const validMin = min !== undefined && !Number.isNaN(min)
      const validMax = max !== undefined && !Number.isNaN(max)

      if (validMin && validMax) {
        markArea = {
          itemStyle: { color: 'rgba(84, 112, 198, 0.1)' },
          tooltip: { show: false },
          data: [[{ yAxis: min }, { yAxis: max }]],
        }
      } else if (validMin && min !== undefined && (dataMax === undefined || dataMax >= min)) {
        markArea = {
          itemStyle: { color: 'rgba(84, 112, 198, 0.1)' },
          tooltip: { show: false },
          data: [[{ yAxis: min }, { yAxis: 'max' }]],
        }
      } else if (validMax && max !== undefined && (dataMin === undefined || dataMin <= max)) {
        markArea = {
          itemStyle: { color: 'rgba(84, 112, 198, 0.1)' },
          tooltip: { show: false },
          data: [[{ yAxis: 'min' }, { yAxis: max }]],
        }
      }
    }

    return {
      ...echartsOptions,
      tooltip: {
        ...echartsOptions.tooltip,
        formatter: (params: any) => {
          // ECharts axis trigger passes an array of series data for that axis index
          const p = Array.isArray(params) ? params[0] : params
          if (!p || !p.value) {
            return ''
          }
          const dateLabel = escapeHtml(p.value[0])
          const seriesName = escapeHtml(p.seriesName)
          if (
            p.value[1] === '-' ||
            p.value[1] === '' ||
            p.value[1] === 'NaN' ||
            p.value[1] === null ||
            p.value[1] === undefined ||
            Number.isNaN(p.value[1])
          ) {
            return `<strong>${dateLabel}</strong><br/>${p.marker} ${seriesName}: <strong>No Data</strong>`
          }
          const unitStr = unit ? ` ${escapeHtml(unit)}` : ''
          return `<strong>${dateLabel}</strong><br/>${p.marker} ${seriesName}: <strong>${escapeHtml(p.value[1])}${unitStr}</strong>`
        },
      },
      title: {
        text: name,
        left: 'center',
        textStyle: {
          color: '#ccc',
        },
      },
      series: [
        {
          name: name,
          type: 'line',
          data: data,
          smooth: true, // Make the line smooth
          symbol: 'circle',
          symbolSize: 6,
          markArea: markArea,
        },
      ],
    }
  }, [rangeStr, name, data, dataMin, dataMax, unit])

  if (validCount === 0) {
    return (
      <div
        className="flex items-center justify-center h-[280px] text-sm text-gray-400 italic"
        role="status"
        aria-live="polite"
      >
        No numeric measurements recorded for {name}.
      </div>
    )
  }

  return (
    <div role="img" aria-label={`${name} longitudinal trend chart`}>
      <ReactECharts option={options} style={echartsOptions.style} notMerge={true} theme="dark" />
    </div>
  )
})
