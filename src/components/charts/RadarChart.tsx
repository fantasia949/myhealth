import { memo, useMemo } from 'react'
import type { EChartsOption } from 'echarts'
import { BioMarker } from '../../types/biomarker'
import { CHART_PALETTE } from '../../config/chartPalette'
import { DARK_TOOLTIP_STYLE } from '../../config/echarts'
import { parseFiniteNumber } from '../../processors/stats'
import { escapeHtml } from '../../utils/escapeHtml'
import { stripTagPrefix } from '../../utils/format'
import EChart from './EChart'

interface RadarChartProps {
  data: BioMarker[]
  tag: string
}

export default memo(({ data, tag }: RadarChartProps) => {
  const displayTag = stripTagPrefix(tag)

  const options = useMemo<{ insufficientCount: number; chartOption?: EChartsOption }>(() => {
    const indicators: {
      name: string
      max: number
      min: number
      _actualValue: number
      _unit: string
      _range: string
      _isNotOptimal: boolean
    }[] = []
    const values: number[] = []

    for (let k = 0; k < data.length; k++) {
      const entry = data[k]
      const name = entry[0]
      const biomarkerValues = entry[1]
      const unit = entry[2]
      const extra = entry[3]

      let latestValue: number | null = null
      let latestIndex = -1
      for (let i = biomarkerValues.length - 1; i >= 0; i--) {
        const num = parseFiniteNumber(biomarkerValues[i])
        if (!Number.isNaN(num)) {
          latestValue = num
          latestIndex = i
          break
        }
      }

      if (latestValue !== null && extra && typeof extra.range === 'string') {
        const rangeStr = extra.range
        let min = 0
        let max = latestValue * 2

        if (rangeStr.includes(' - ')) {
          const parts = rangeStr.split(' - ')
          min = parseFloat(parts[0])
          max = parseFloat(parts[1])
        } else if (rangeStr.startsWith('>=')) {
          min = parseFloat(rangeStr.slice(2))
          max = Math.max(min * 2, latestValue * 1.5, min + 1)
        } else if (rangeStr.startsWith('>')) {
          min = parseFloat(rangeStr.slice(1))
          max = Math.max(min * 2, latestValue * 1.5, min + 1)
        } else if (rangeStr.startsWith('<=')) {
          max = parseFloat(rangeStr.slice(2))
        } else if (rangeStr.startsWith('<')) {
          max = parseFloat(rangeStr.slice(1))
        }

        if (Number.isNaN(min) || Number.isNaN(max)) continue

        const rawSpan = Math.abs(max - min)
        const span = rawSpan > 0 ? rawSpan : Math.max(Math.abs(max), 1)
        let paddedMax = Math.max(max + span * 0.2, latestValue)
        const paddedMin = Math.min(Math.max(0, min - span * 0.2), latestValue)
        if (paddedMax <= paddedMin) {
          paddedMax = paddedMin + (span > 0 ? span * 0.2 : 1)
        }

        indicators.push({
          name,
          max: paddedMax,
          min: paddedMin,
          _actualValue: latestValue,
          _unit: unit,
          _range: rangeStr,
          _isNotOptimal:
            extra.optimality && extra.optimality.length > latestIndex
              ? extra.optimality[latestIndex]
              : false,
        })
        values.push(latestValue)
      }
    }

    if (indicators.length < 3) {
      return { insufficientCount: indicators.length }
    }

    return {
      insufficientCount: 0,
      chartOption: {
        backgroundColor: 'transparent',
        tooltip: {
          confine: true,
          ...DARK_TOOLTIP_STYLE,
          formatter: (params: unknown) => {
            const p = params as { value?: unknown } | undefined
            const paramValues = Array.isArray(p?.value) ? p.value : null
            if (!paramValues) return ''
            let html = `<strong>${escapeHtml(displayTag)} Analysis</strong><br/>`
            for (let idx = 0; idx < indicators.length; idx++) {
              const indicator = indicators[idx]
              const val = escapeHtml(paramValues[idx] ?? indicator._actualValue)
              const color = indicator._isNotOptimal ? '#f87171' : CHART_PALETTE[2]
              html += `<span style="color:${color}">${escapeHtml(indicator.name)}</span>: ${val} ${escapeHtml(indicator._unit)} <span style="color:#888;font-size:12px;">(Range: ${escapeHtml(indicator._range)})</span><br/>`
            }
            return html
          },
        },
        radar: {
          radius: '48%',
          axisName: {
            width: 64,
            overflow: 'truncate',
          },
          indicator: indicators,
          splitArea: {
            areaStyle: {
              color: ['rgba(250,250,250,0.05)', 'rgba(200,200,200,0.02)'],
            },
          },
          axisLine: {
            lineStyle: {
              color: 'rgba(255, 255, 255, 0.2)',
            },
          },
          splitLine: {
            lineStyle: {
              color: 'rgba(255, 255, 255, 0.2)',
            },
          },
        },
        series: [
          {
            name: `${displayTag} Latest Values`,
            type: 'radar',
            data: [
              {
                value: values,
                name: 'Latest Test',
                areaStyle: {
                  color: CHART_PALETTE[7] + '66',
                },
                lineStyle: {
                  color: CHART_PALETTE[7],
                  width: 2,
                },
                itemStyle: {
                  color: CHART_PALETTE[7],
                },
              },
            ],
          },
        ],
      },
    }
  }, [data, displayTag])

  if (!options.chartOption) {
    if (options.insufficientCount > 0) {
      return (
        <div
          className="w-full my-4 py-8 px-4 text-center text-sm text-gray-400 italic border border-dashed border-[#3a3a3a80] rounded-lg"
          role="status"
          aria-live="polite"
        >
          At least 3 ranged biomarkers with latest values are required to render the radar profile.
        </div>
      )
    }
    return null
  }

  return (
    <div
      className="w-full flex justify-center my-4"
      role="img"
      aria-label={`${displayTag} biomarker radar profile`}
    >
      <EChart
        option={options.chartOption}
        style={{ height: 400, width: '100%', maxWidth: 600, margin: '0 auto' }}
        notMerge={true}
        theme="dark"
      />
    </div>
  )
})
