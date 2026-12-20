import { memo, useMemo, useState } from 'react'
import type { MarkAreaComponentOption } from 'echarts'
import { useAtomValue } from 'jotai'
import { dataMapAtom, noteValuesAtom } from '../../atom/dataAtom'
import { labels, formattedLabels } from '../../data'
import { CHART_PALETTE } from '../../config/chartPalette'
import { DARK_TOOLTIP_STYLE, SAVE_AS_IMAGE_TOOLBOX } from '../../config/echarts'
import { parseFiniteNumber } from '../../processors/stats'
import { escapeHtml } from '../../utils/escapeHtml'
import EChart from './EChart'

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
    trigger: 'axis' as const,
    confine: true,
    ...DARK_TOOLTIP_STYLE,
  },
  toolbox: SAVE_AS_IMAGE_TOOLBOX,
  grid: {
    left: '3%',
    right: '4%',
    bottom: '3%',
    containLabel: true,
  },
  xAxis: {
    type: 'time' as const,
    boundaryGap: false,
    axisLine: { show: false },
    axisTick: { show: false },
    splitLine: { show: false },
  },
  yAxis: {
    type: 'value' as const,
    scale: true,
    splitLine: { lineStyle: { color: '#3a3a3a80', type: 'dashed' as const, width: 1 } },
  },
}

export default memo(({ name, values, rangeStr }: LineChartProps) => {
  const dataMap = useAtomValue(dataMapAtom)
  const noteValues = useAtomValue(noteValuesAtom)
  const [showSuppMarkers, setShowSuppMarkers] = useState(false)
  const unit = dataMap.get(name)?.[2] || ''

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
        formatter: (params: unknown) => {
          const p = (Array.isArray(params) ? params[0] : params) as
            | { value?: [string, number | string]; marker?: string; seriesName?: string }
            | undefined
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
            return `<strong>${dateLabel}</strong><br/>${p.marker ?? ''} ${seriesName}: <strong>No Data</strong>`
          }
          const unitStr = unit ? ` ${escapeHtml(unit)}` : ''
          return `<strong>${dateLabel}</strong><br/>${p.marker ?? ''} ${seriesName}: <strong>${escapeHtml(p.value[1])}${unitStr}</strong>`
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
          smooth: true,
          symbol: 'circle',
          symbolSize: 6,
          markArea,
          markLine:
            suppChangeDates.length > 0
              ? {
                  symbol: 'none',
                  silent: false,
                  lineStyle: { color: '#6b7280', type: 'dashed', width: 1, opacity: 0.6 },
                  label: { show: false },
                  tooltip: {
                    formatter: (param: { name?: string }) =>
                      `<strong>Supplement change</strong><br/>${escapeHtml(param?.name ?? '')}`,
                  },
                  data: suppChangeDates,
                }
              : undefined,
        },
      ],
    }
  }, [rangeStr, name, data, dataMin, dataMax, unit, suppChangeDates])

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
    <div className="flex flex-col">
      <div className="flex justify-end px-1">
        <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-400 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showSuppMarkers}
            onChange={(e) => setShowSuppMarkers(e.target.checked)}
            className="h-3 w-3 rounded border-gray-600 bg-dark-bg text-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          />
          Supplement changes
        </label>
      </div>
      <div role="img" aria-label={`${name} longitudinal trend chart`}>
        <EChart option={options} style={echartsOptions.style} notMerge={true} theme="dark" />
      </div>
    </div>
  )
})
