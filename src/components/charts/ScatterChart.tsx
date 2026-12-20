import { memo, useMemo, useState } from 'react'
import { useAtomValue } from 'jotai'
import { dataMapAtom, noteValuesAtom } from '../../atom/dataAtom'
import type { YAXisComponentOption, ScatterSeriesOption } from 'echarts'
import { labels, formattedLabels } from '../../data'
import { CHART_PALETTE } from '../../config/chartPalette'
import { DARK_TOOLTIP_STYLE, SAVE_AS_IMAGE_TOOLBOX } from '../../config/echarts'
import { parseFiniteNumber } from '../../processors/stats'
import { escapeHtml } from '../../utils/escapeHtml'
import EChart from './EChart'

interface ScatterChartProps {
  keys: string[]
}

const echartsOptions = {
  backgroundColor: 'transparent',
  color: CHART_PALETTE,
  xAxis: {
    type: 'time' as const,
  },
  yAxis: [] as YAXisComponentOption[],
  series: [] as ScatterSeriesOption[],
  toolbox: SAVE_AS_IMAGE_TOOLBOX,
  tooltip: {
    trigger: 'axis' as const,
    confine: true,
    axisPointer: {
      type: 'cross' as const,
    },
    ...DARK_TOOLTIP_STYLE,
    formatter: (params: unknown) => {
      const pArray = (Array.isArray(params) ? params : [params]) as Array<{
        value?: [string, number | string, string]
        marker?: string
        seriesName?: string
      }>
      if (pArray.length === 0) return ''

      let title = ''
      for (let i = 0; i < pArray.length; i++) {
        const val = pArray[i]?.value
        if (val && val[0]) {
          title = val[0]
          break
        }
      }

      if (!title) return ''

      let tooltipStr = `<strong>${escapeHtml(title)}</strong>`
      let hasValidValues = false

      for (let i = 0; i < pArray.length; i++) {
        const p = pArray[i]
        if (!p?.value) continue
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
          tooltipStr += `<br/>${p.marker ?? ''} ${escapeHtml(p.seriesName)}: <strong>${escapeHtml(val)}${unitStr}</strong>`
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
}

export default memo(({ keys }: ScatterChartProps) => {
  const dataMap = useAtomValue(dataMapAtom)
  const noteValues = useAtomValue(noteValuesAtom)
  const [showSuppMarkers, setShowSuppMarkers] = useState(false)

  const leftAxesCount = Math.ceil(keys.length / 2)
  const rightAxesCount = Math.floor(keys.length / 2)
  const axisStep = keys.length > 4 ? 68 : 80
  const gridLeft = Math.max(60, Math.max(0, leftAxesCount - 1) * axisStep + 65)
  const gridRight = Math.max(60, Math.max(0, rightAxesCount - 1) * axisStep + 65)
  const minChartWidth = gridLeft + gridRight + 280

  const suppChangeDates = useMemo(() => {
    if (!showSuppMarkers) return []
    const dates: { xAxis: string; name: string }[] = []
    for (let i = 0; i < noteValues.length && i < formattedLabels.length; i++) {
      const items = noteValues[i]?.items
      if (items && items.length > 0) {
        dates.push({ xAxis: formattedLabels[i], name: items.join(', ') })
      }
    }
    return dates
  }, [noteValues, showSuppMarkers])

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
        ...(k === 0 && suppChangeDates.length > 0
          ? {
              markLine: {
                symbol: 'none',
                silent: false,
                lineStyle: { color: '#6b7280', type: 'dashed' as const, width: 1, opacity: 0.6 },
                label: { show: false },
                tooltip: {
                  formatter: (param: unknown) =>
                    `<strong>Supplement change</strong><br/>${escapeHtml((param as { name?: string })?.name ?? '')}`,
                },
                data: suppChangeDates,
              },
            }
          : {}),
      })
    }
    return result
  }, [dataMap, keys, suppChangeDates])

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
        left: gridLeft,
        right: gridRight,
        containLabel: true,
      },
    }),
    [yAxes, chartData, keys, gridLeft, gridRight],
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
    <div className="w-full">
      <div className="flex justify-end px-4 pt-2">
        <label className="inline-flex items-center gap-1.5 text-xs text-gray-400 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showSuppMarkers}
            onChange={(e) => setShowSuppMarkers(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-gray-600 bg-dark-bg text-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          />
          Show supplement changes
        </label>
      </div>
      <div
        className="w-full overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
        tabIndex={0}
        role="region"
        aria-label={`Scrollable biomarker comparison scatter plot for ${keys.join(', ')}`}
      >
        <div
          style={{ minWidth: minChartWidth, width: '100%' }}
          role="img"
          aria-label={`Biomarker comparison scatter plot for ${keys.join(', ')}`}
        >
          <EChart option={options} style={{ height: 400 }} notMerge={true} theme="dark" />
        </div>
      </div>
    </div>
  )
})
