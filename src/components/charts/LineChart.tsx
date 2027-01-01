import { memo, useMemo, useState } from 'react'
import type { MarkAreaComponentOption, MarkLineComponentOption } from 'echarts'
import { useAtomValue } from 'jotai'
import { dataMapAtom, suppChangeDatesAtom } from '../../atom/dataAtom'
import { labels, formattedLabels } from '../../data'
import {
  CBC_CHANGE_DATE,
  CBC_CHANGE_DISPLAY_DATE,
  CBC_CHANGE_LABEL,
  CBC_EPOCH_V1_ID,
  CBC_EPOCH_V2_ID,
  getAssayMeta,
  getEpochForDate,
  getReferenceRangeForDate,
  isCbcEpochBiomarker,
  isIncompatibleRawScale,
} from '../../config/assayEpochs'
import { CHART_PALETTE } from '../../config/chartPalette'
import {
  DARK_TOOLTIP_STYLE,
  SAVE_AS_IMAGE_TOOLBOX,
  buildSupplementChangeMap,
  buildSupplementMarkLine,
  formatSupplementChangesTooltip,
} from '../../config/echarts'
import { computePctRI } from '../../processors/normalization'
import { parseFiniteNumber } from '../../processors/stats'
import { escapeHtml } from '../../utils/escapeHtml'
import { parseRangeString } from '../../utils/format'
import EChart from './EChart'

interface LineChartProps {
  name: string
  values: (number | string | null | undefined)[]
  rangeStr?: string
}

type ValueScaleMode = 'raw' | 'pctRI'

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
  const [scaleMode, setScaleMode] = useState<ValueScaleMode>('raw')
  const unit = dataMap.get(name)?.[2] || ''

  const assayMeta = useMemo(() => getAssayMeta(name), [name])
  const isCbcMarker = isCbcEpochBiomarker(name)
  const hasVerifiedRanges = Boolean(assayMeta?.referenceRangeVerified)
  const incompatibleScale = isIncompatibleRawScale(name)
  const activeScaleMode: ValueScaleMode = hasVerifiedRanges ? scaleMode : 'raw'

  const {
    rawPoints,
    pctRIPoints,
    rawV1Points,
    rawV2Points,
    dataMin,
    dataMax,
    validCount,
    metaByDate,
  } = useMemo(() => {
    const numLabels = labels.length
    const raw: [string, number | string][] = []
    const pct: [string, number | string][] = []
    const v1: [string, number | string][] = []
    const v2: [string, number | string][] = []
    const meta = new Map<
      string,
      { raw: number; epochId?: string; refMin?: number; refMax?: number; pctRI?: number }
    >()
    let minVal = Infinity
    let maxVal = -Infinity
    let count = 0

    for (let i = 0; i < numLabels; i++) {
      const dateStr = formattedLabels[i]
      const num = parseFiniteNumber(values[i])
      const epochId = isCbcMarker ? getEpochForDate(name, dateStr) : undefined
      const ref = hasVerifiedRanges ? getReferenceRangeForDate(name, dateStr) : undefined

      if (!Number.isNaN(num)) {
        const pctVal = ref ? computePctRI(num, ref.min, ref.max) : NaN
        const plotVal = activeScaleMode === 'pctRI' ? pctVal : num
        if (Number.isFinite(plotVal)) {
          if (plotVal < minVal) minVal = plotVal
          if (plotVal > maxVal) maxVal = plotVal
        }
        count++
        raw.push([dateStr, num])
        pct.push([dateStr, Number.isFinite(pctVal) ? Number(pctVal.toFixed(1)) : '-'])
        meta.set(dateStr, {
          raw: num,
          epochId,
          refMin: ref?.min,
          refMax: ref?.max,
          pctRI: Number.isFinite(pctVal) ? pctVal : undefined,
        })

        if (epochId === CBC_EPOCH_V1_ID) {
          v1.push([dateStr, num])
          v2.push([dateStr, '-'])
        } else if (epochId === CBC_EPOCH_V2_ID) {
          v1.push([dateStr, '-'])
          v2.push([dateStr, num])
        } else {
          v1.push([dateStr, num])
          v2.push([dateStr, '-'])
        }
      } else {
        raw.push([dateStr, '-'])
        pct.push([dateStr, '-'])
        v1.push([dateStr, '-'])
        v2.push([dateStr, '-'])
      }
    }

    return {
      rawPoints: raw,
      pctRIPoints: pct,
      rawV1Points: v1,
      rawV2Points: v2,
      dataMin: minVal === Infinity ? undefined : minVal,
      dataMax: maxVal === -Infinity ? undefined : maxVal,
      validCount: count,
      metaByDate: meta,
    }
  }, [values, name, isCbcMarker, hasVerifiedRanges, activeScaleMode])

  const suppChangeDates = useMemo(
    () => (showSuppMarkers ? allSuppChangeDates : []),
    [allSuppChangeDates, showSuppMarkers],
  )
  const suppChangeMap = useMemo(() => buildSupplementChangeMap(suppChangeDates), [suppChangeDates])

  const options = useMemo(() => {
    let markArea: MarkAreaComponentOption | undefined = undefined
    const firstDate = formattedLabels[0]
    const lastDate = formattedLabels[formattedLabels.length - 1]

    if (activeScaleMode === 'pctRI') {
      markArea = {
        itemStyle: { color: 'rgba(84, 112, 198, 0.14)' },
        tooltip: { show: false },
        data: [[{ yAxis: 0 }, { yAxis: 100 }]],
      }
    } else if (
      hasVerifiedRanges &&
      assayMeta &&
      assayMeta.epochs.length === 2 &&
      firstDate &&
      lastDate
    ) {
      const [ep1, ep2] = assayMeta.epochs
      markArea = {
        tooltip: { show: false },
        data: [
          [
            {
              xAxis: firstDate,
              yAxis: ep1.min,
              itemStyle: { color: 'rgba(84, 112, 198, 0.12)' },
            },
            { xAxis: CBC_CHANGE_DISPLAY_DATE, yAxis: ep1.max },
          ],
          [
            {
              xAxis: CBC_CHANGE_DISPLAY_DATE,
              yAxis: ep2.min,
              itemStyle: { color: 'rgba(16, 185, 129, 0.12)' },
            },
            { xAxis: lastDate, yAxis: ep2.max },
          ],
        ],
      }
    } else if (rangeStr) {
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

    const baseMarkLine = buildSupplementMarkLine(suppChangeDates)
    const markLineData: NonNullable<MarkLineComponentOption['data']> = [...baseMarkLine.data]
    if (isCbcMarker) {
      markLineData.push({
        xAxis: CBC_CHANGE_DISPLAY_DATE,
        name: CBC_CHANGE_LABEL,
        lineStyle: { color: '#f59e0b', type: 'dashed', width: 1.5, opacity: 0.9 },
        label: {
          show: true,
          position: 'insideEndTop',
          formatter: CBC_CHANGE_LABEL,
          color: '#fbbf24',
          fontSize: 10,
          backgroundColor: 'rgba(17, 17, 17, 0.85)',
          padding: [2, 4],
          borderRadius: 2,
        },
      })
    }

    const markLine: MarkLineComponentOption = {
      ...baseMarkLine,
      tooltip: {
        formatter: (param: unknown) => {
          const item = param as { name?: string }
          if (item?.name === CBC_CHANGE_LABEL) {
            return `<strong>${escapeHtml(CBC_CHANGE_DISPLAY_DATE)}</strong><br/>${escapeHtml(CBC_CHANGE_LABEL)}`
          }
          return `<strong>Supplement change</strong><br/>${escapeHtml(item?.name ?? '')}`
        },
      },
      data: markLineData,
    }

    const splitIncompatibleRawSeries = incompatibleScale && activeScaleMode === 'raw'
    const series = splitIncompatibleRawSeries
      ? [
          {
            name: `${name} (${CBC_EPOCH_V1_ID})`,
            type: 'line' as const,
            data: rawV1Points,
            connectNulls: false,
            smooth: true,
            symbol: 'circle',
            symbolSize: 6,
            lineStyle: { color: CHART_PALETTE[0] },
            itemStyle: { color: CHART_PALETTE[0] },
            markArea,
            markLine,
          },
          {
            name: `${name} (${CBC_EPOCH_V2_ID})`,
            type: 'line' as const,
            data: rawV2Points,
            connectNulls: false,
            smooth: true,
            symbol: 'circle',
            symbolSize: 6,
            lineStyle: { color: CHART_PALETTE[2] },
            itemStyle: { color: CHART_PALETTE[2] },
          },
        ]
      : [
          {
            name: activeScaleMode === 'pctRI' ? `${name} (%RI)` : name,
            type: 'line' as const,
            data: activeScaleMode === 'pctRI' ? pctRIPoints : rawPoints,
            connectNulls: false,
            smooth: true,
            symbol: 'circle',
            symbolSize: 6,
            markArea,
            markLine,
          },
        ]

    return {
      ...echartsOptions,
      yAxis: {
        ...echartsOptions.yAxis,
        axisLabel:
          activeScaleMode === 'pctRI' ? { formatter: (val: number) => `${val}%` } : undefined,
      },
      tooltip: {
        ...echartsOptions.tooltip,
        formatter: (params: unknown) => {
          const items = Array.isArray(params) ? params : [params]
          const p = items.find((item) => {
            const val = (item as { value?: [string, number | string] } | undefined)?.value?.[1]
            return (
              val !== '-' && val !== '' && val !== null && val !== undefined && !Number.isNaN(val)
            )
          }) as
            | { value?: [string, number | string]; marker?: string; seriesName?: string }
            | undefined
          const fallback = items[0] as
            | { value?: [string, number | string]; marker?: string; seriesName?: string }
            | undefined
          const active = p ?? fallback
          if (!active || !active.value) {
            return ''
          }
          const rawDate = String(active.value[0])
          const dateLabel = escapeHtml(rawDate)
          const seriesName = escapeHtml(active.seriesName)
          const rawVal = active.value[1]
          const suppHtml = formatSupplementChangesTooltip(rawDate, suppChangeMap)
          if (
            rawVal === '-' ||
            rawVal === '' ||
            rawVal === 'NaN' ||
            rawVal === null ||
            rawVal === undefined ||
            Number.isNaN(rawVal)
          ) {
            return `<strong>${dateLabel}</strong><br/>${active.marker ?? ''} ${seriesName}: <strong>No Data</strong>${suppHtml}`
          }
          const info = metaByDate.get(rawDate)
          const unitStr = unit ? ` ${escapeHtml(unit)}` : ''
          if (activeScaleMode === 'pctRI' && info?.pctRI !== undefined) {
            const refLine =
              info.refMin !== undefined && info.refMax !== undefined
                ? `<br/><span style="color:#9ca3af">Raw: ${escapeHtml(info.raw)}${unitStr} • Ref: ${info.refMin}–${info.refMax}${info.epochId ? ` [${escapeHtml(info.epochId)}]` : ''}</span>`
                : ''
            return `<strong>${dateLabel}</strong><br/>${active.marker ?? ''} ${seriesName}: <strong>${info.pctRI.toFixed(1)}% RI</strong>${refLine}${suppHtml}`
          }
          const refNote =
            info?.refMin !== undefined && info?.refMax !== undefined
              ? `<br/><span style="color:#9ca3af">Ref: ${info.refMin}–${info.refMax}${info.epochId ? ` [${escapeHtml(info.epochId)}]` : ''}</span>`
              : ''
          return `<strong>${dateLabel}</strong><br/>${active.marker ?? ''} ${seriesName}: <strong>${escapeHtml(rawVal)}${unitStr}</strong>${refNote}${suppHtml}`
        },
      },
      title: {
        text: activeScaleMode === 'pctRI' ? `${name} (%RI Normalized)` : name,
        left: 'center',
        textStyle: {
          color: '#ccc',
        },
      },
      series,
    }
  }, [
    rangeStr,
    name,
    rawPoints,
    pctRIPoints,
    rawV1Points,
    rawV2Points,
    dataMin,
    dataMax,
    unit,
    suppChangeDates,
    suppChangeMap,
    activeScaleMode,
    hasVerifiedRanges,
    assayMeta,
    isCbcMarker,
    incompatibleScale,
    metaByDate,
  ])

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
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 mb-1">
        <div className="flex flex-wrap items-center gap-2">
          {hasVerifiedRanges && (
            <div
              role="group"
              aria-label={`Value scale for ${name}`}
              className="inline-flex rounded border border-gray-700 bg-gray-800/70 p-0.5 text-xs"
            >
              <button
                type="button"
                aria-pressed={activeScaleMode === 'raw'}
                onClick={() => setScaleMode('raw')}
                className={`px-2 py-0.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors ${
                  activeScaleMode === 'raw'
                    ? 'bg-blue-600 text-white font-medium'
                    : 'text-gray-300 hover:text-white hover:bg-gray-700/60'
                }`}
              >
                Raw Value
              </button>
              <button
                type="button"
                aria-pressed={activeScaleMode === 'pctRI'}
                onClick={() => setScaleMode('pctRI')}
                className={`px-2 py-0.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors ${
                  activeScaleMode === 'pctRI'
                    ? 'bg-blue-600 text-white font-medium'
                    : 'text-gray-300 hover:text-white hover:bg-gray-700/60'
                }`}
              >
                %RI (Normalized)
              </button>
            </div>
          )}
          {isCbcMarker && (
            <span
              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                incompatibleScale
                  ? 'border-amber-600/60 bg-amber-900/30 text-amber-300'
                  : 'border-sky-700/60 bg-sky-900/30 text-sky-200'
              }`}
            >
              {incompatibleScale
                ? `2 assay eras · đổi thang đo từ ${CBC_CHANGE_DATE}`
                : '2 assay eras'}
            </span>
          )}
        </div>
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
      {incompatibleScale && activeScaleMode === 'raw' && (
        <p className="px-1 text-[11px] text-amber-300 mb-1">
          Raw scale changed at {CBC_CHANGE_DISPLAY_DATE} — line segmented to prevent misleading
          slope across eras.
        </p>
      )}
      <div role="region" aria-label={`${name} longitudinal trend chart`}>
        <EChart option={options} style={CHART_STYLE} notMerge={true} theme="dark" />
      </div>
    </div>
  )
})
