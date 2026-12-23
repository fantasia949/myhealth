import { memo, useMemo, useState } from 'react'
import type { MarkAreaComponentOption } from 'echarts'
import { useAtomValue } from 'jotai'
import { dataMapAtom, suppChangeDatesAtom } from '../../atom/dataAtom'
import { labels, formattedLabels } from '../../data'
import { CHART_PALETTE } from '../../config/chartPalette'
import {
  DARK_TOOLTIP_STYLE,
  SAVE_AS_IMAGE_TOOLBOX,
  buildSupplementMarkLine,
} from '../../config/echarts'
import { parseFiniteNumber } from '../../processors/stats'
import { escapeHtml } from '../../utils/escapeHtml'
import { parseRangeString } from '../../utils/format'
import EChart from './EChart'

interface LineChartProps {
  name: string
  values: (number | string | null | undefined)[]
  rangeStr?: string
}

const CHART_STYLE = { height: 300, width: '100%' }

const echartsOptions = {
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
  const allSuppChangeDates = useAtomValue(suppChangeDatesAtom)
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

  const suppChangeDates = useMemo(
    () => (showSuppMarkers ? allSuppChangeDates : []),
    [allSuppChangeDates, showSuppMarkers],
  )

  const options = useMemo(() => {
    let markArea: MarkAreaComponentOption | undefined = undefined

    if (rangeStr) {
      const { min, max } = parseRangeString(rangeStr)
      if (min !== undefined && max !== undefined) {
        markArea = {
          itemStyle: { color: 'rgba(84, 112, 198, 0.1)' },
          tooltip: { show: false },
          data: [[{ yAxis: min }, { yAxis: max }]],
        }
      } else if (min !== undefined && (dataMax === undefined || dataMax >= min)) {
        markArea = {
          itemStyle: { color: 'rgba(84, 112, 198, 0.1)' },
          tooltip: { show: false },
          data: [[{ yAxis: min }, { yAxis: 'max' }]],
        }
      } else if (max !== undefined && (dataMin === undefined || dataMin <= max)) {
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
          markLine: buildSupplementMarkLine(suppChangeDates),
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
        <label className="min-h-[24px] inline-flex items-center gap-1.5 text-xs text-gray-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showSuppMarkers}
            onChange={(e) => setShowSuppMarkers(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-gray-600 bg-dark-bg text-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          />
          Supplement changes
        </label>
      </div>
      <div role="region" aria-label={`${name} longitudinal trend chart`}>
        <EChart option={options} style={CHART_STYLE} notMerge={true} theme="dark" />
      </div>
    </div>
  )
})
