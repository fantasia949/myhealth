import { memo, useMemo } from 'react'
import { useAtomValue } from 'jotai'
import { dataMapAtom } from '../../atom/dataAtom'
import ReactECharts from 'echarts-for-react'
import type { YAXisComponentOption, ScatterSeriesOption } from 'echarts'
import { labels, formattedLabels } from '../../data'
import { CHART_PALETTE } from '../../config/chartPalette'
import { parseFiniteNumber } from '../../processors/stats'
import { escapeHtml } from '../../utils/escapeHtml'

interface ScatterChartProps {
  keys: string[]
}

const echartsOptions = {
  backgroundColor: 'transparent',
  color: CHART_PALETTE,
  xAxis: {
    type: 'time',
  },
  yAxis: [] as YAXisComponentOption[],
  series: [] as ScatterSeriesOption[],
  tooltip: {
    trigger: 'axis',
    confine: true,
    axisPointer: {
      type: 'cross',
    },
    backgroundColor: '#111111',
    borderColor: '#3a3a3a80',
    textStyle: {
      color: '#f0f0f0',
    },
    formatter: (params: any) => {
      const pArray = Array.isArray(params) ? params : [params]
      if (pArray.length === 0) return ''

      let title = ''
      for (let i = 0; i < pArray.length; i++) {
        if (pArray[i].value && pArray[i].value[0]) {
          title = pArray[i].value[0]
          break
        }
      }

      if (!title) return ''

      let tooltipStr = `<strong>${escapeHtml(title)}</strong>`
      let hasValidValues = false

      for (let i = 0; i < pArray.length; i++) {
        const p = pArray[i]
        if (!p.value) continue
        const val = p.value[1]

        if (
          val !== null &&
          val !== undefined &&
          val !== '-' &&
          val !== '' &&
          val !== 'NaN' &&
          !Number.isNaN(val)
        ) {
          const unitStr = p.value[2] ? ` ${escapeHtml(p.value[2])}` : ''
          tooltipStr += `<br/>${p.marker} ${escapeHtml(p.seriesName)}: <strong>${escapeHtml(val)}${unitStr}</strong>`
          hasValidValues = true
        }
      }

      return hasValidValues ? tooltipStr : ''
    },
  },
  legend: {
    type: 'scroll' as const,
    data: [] as string[],
    textStyle: {
      color: '#ccc',
    },
  },
  grid: {
    top: 48,
    right: 60,
    left: 60,
  },
}

export default memo(({ keys }: ScatterChartProps) => {
  const dataMap = useAtomValue(dataMapAtom)

  const leftAxesCount = Math.ceil(keys.length / 2)
  const rightAxesCount = Math.floor(keys.length / 2)
  const axisStep = keys.length > 4 ? 56 : 80

  const yAxes: YAXisComponentOption[] = useMemo(() => {
    const numKeys = keys.length
    const result: YAXisComponentOption[] = []
    for (let index = 0; index < numKeys; index++) {
      const key = keys[index]
      const isEven = index % 2 === 0
      const sideOffset = Math.floor(index / 2) * axisStep

      result.push({
        type: 'value',
        name: key,
        position: isEven ? 'left' : 'right',
        offset: sideOffset,
        nameLocation: 'middle',
        nameRotate: isEven ? 90 : -90,
        nameGap: 45,
        axisLine: {
          show: true,
          lineStyle: {
            color: CHART_PALETTE[index % CHART_PALETTE.length],
          },
        },
        axisLabel: {
          formatter: '{value}',
        },
        scale: true,
        splitLine: {
          show: index === 0,
          lineStyle: { color: '#3a3a3a80', type: 'dashed', width: 1 },
        },
      })
    }
    return result
  }, [keys, axisStep])

  const chartData: ScatterSeriesOption[] = useMemo(() => {
    // Optimization: Replace chained Array.map() with a classic for-loop and dense array.
    // This eliminates the closure allocation and avoids garbage collection spikes in component render paths without causing V8 'holey' array issues.
    const numKeys = keys.length
    const result: ScatterSeriesOption[] = []
    for (let k = 0; k < numKeys; k++) {
      const key = keys[k]
      const bioMarker = dataMap.get(key)

      if (!bioMarker) {
        result.push({
          name: key,
          type: 'scatter',
          yAxisIndex: k,
          data: [],
        })
        continue
      }

      const values = bioMarker[1]
      const unit = bioMarker[2]
      const validData: [string, number, string][] = []

      const numLabels = labels.length
      // Assuming labels length matches values length
      for (let i = 0; i < numLabels; i++) {
        const val = parseFiniteNumber(values[i])
        if (!Number.isNaN(val)) {
          validData.push([formattedLabels[i], val, unit])
        }
      }

      result.push({
        name: key,
        type: 'scatter',
        yAxisIndex: k,
        data: validData,
        symbolSize: 10,
        itemStyle: {
          color: CHART_PALETTE[k % CHART_PALETTE.length],
        },
      })
    }
    return result
  }, [dataMap, keys])

  const hasAnyData = useMemo(
    () => chartData.some((s) => Array.isArray(s.data) && s.data.length > 0),
    [chartData],
  )

  const options = useMemo(
    () => ({
      ...echartsOptions,
      xAxis: {
        ...echartsOptions.xAxis,
      },
      yAxis: yAxes,
      series: chartData,
      legend: {
        ...echartsOptions.legend,
        data: keys,
      },
      grid: {
        top: 48,
        left: Math.max(60, (leftAxesCount - 1) * axisStep + 65),
        right: Math.max(60, (rightAxesCount - 1) * axisStep + 65),
        containLabel: true,
      },
    }),
    [yAxes, chartData, keys, leftAxesCount, rightAxesCount, axisStep],
  )

  if (keys.length === 0 || !hasAnyData) {
    return (
      <div
        className="flex items-center justify-center h-[400px] w-full text-gray-400 italic border border-dashed border-[#3a3a3a80] rounded-lg"
        role="status"
        aria-live="polite"
      >
        {keys.length === 0
          ? 'No biomarkers selected.'
          : 'No numeric data available for selected biomarkers.'}
      </div>
    )
  }

  return (
    <div role="img" aria-label={`Biomarker comparison scatter plot for ${keys.join(', ')}`}>
      <ReactECharts option={options} style={{ height: 400 }} notMerge={true} theme="dark" />
    </div>
  )
})
