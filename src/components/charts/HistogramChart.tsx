import { memo, useMemo } from 'react'
import { useAtomValue } from 'jotai'
import { dataMapAtom } from '../../atom/dataAtom'
import { CHART_PALETTE } from '../../config/chartPalette'
import { DARK_TOOLTIP_STYLE } from '../../config/echarts'
import { parseFiniteNumber } from '../../processors/stats'
import { escapeHtml } from '../../utils/escapeHtml'
import EChart from './EChart'

interface HistogramChartProps {
  name: string
  values: (number | string | null | undefined)[]
}

const CHART_STYLE = { height: 300, width: '100%' }

const echartsOptions = {
  color: CHART_PALETTE,
  backgroundColor: 'transparent',
  tooltip: {
    trigger: 'item' as const,
    confine: true,
    ...DARK_TOOLTIP_STYLE,
  },
  grid: {
    left: '10%',
    right: '10%',
    bottom: '18%',
    containLabel: true,
  },
  yAxis: {
    type: 'value' as const,
    name: 'Frequency',
    minInterval: 1,
  },
}

interface HistogramBin {
  x0: number
  x1: number
  count: number
  label: string
}

function getStepPrecision(step: number): number {
  if (!Number.isFinite(step) || step <= 0) return 2
  if (step >= 1) return Number.isInteger(step) ? 0 : 2
  return Math.min(6, Math.max(2, Math.ceil(-Math.log10(step)) + 1))
}

function formatEdge(
  value: number,
  decimals: number,
  useExponential: boolean,
  expDigits = 2,
): string {
  if (!Number.isFinite(value)) return 'N/A'
  if (useExponential && value !== 0) return value.toExponential(expDigits)
  return value.toFixed(decimals)
}

function computeHistogramBins(rawValues: number[]): {
  bins: HistogramBin[]
  decimals: number
  useExponential: boolean
  expDigits: number
} {
  let minVal = Infinity
  let maxVal = -Infinity
  for (let i = 0; i < rawValues.length; i++) {
    const v = rawValues[i]
    if (v < minVal) minVal = v
    if (v > maxVal) maxVal = v
  }

  if (minVal === maxVal) {
    const absMin = Math.abs(minVal)
    const useExponential = absMin > 0 && (absMin < 1e-4 || absMin >= 1e9)
    const decimals = absMin > 0 && absMin < 0.1 ? 4 : 2
    const valStr = formatEdge(minVal, decimals, useExponential)
    return {
      bins: [{ x0: minVal, x1: maxVal, count: rawValues.length, label: valStr }],
      decimals,
      useExponential,
      expDigits: 2,
    }
  }

  const targetBins = Math.max(2, Math.min(12, Math.ceil(Math.log2(rawValues.length) + 1)))
  const step = maxVal / targetBins - minVal / targetBins
  if (!(step > 0 && Number.isFinite(step))) {
    const absMin = Math.abs(minVal)
    const useExponential = absMin > 0 && (absMin < 1e-4 || absMin >= 1e9)
    const decimals = absMin > 0 && absMin < 0.1 ? 4 : 2
    const valStr = formatEdge(minVal, decimals, useExponential)
    return {
      bins: [{ x0: minVal, x1: maxVal, count: rawValues.length, label: valStr }],
      decimals,
      useExponential,
      expDigits: 2,
    }
  }
  const useExponential = step < 1e-4 || step >= 1e9
  const decimals = getStepPrecision(step)
  const maxAbsEdge = Math.max(Math.abs(minVal), Math.abs(maxVal))
  const expDigits =
    useExponential && maxAbsEdge > 0
      ? Math.min(8, Math.max(2, Math.ceil(Math.log10(maxAbsEdge / step)) + 1))
      : 2

  const bins: HistogramBin[] = Array.from({ length: targetBins }, (_, idx) => {
    const x0 = minVal + idx * step
    const x1 = idx === targetBins - 1 ? maxVal : minVal + (idx + 1) * step
    return {
      x0,
      x1,
      count: 0,
      label: `${formatEdge(x0, decimals, useExponential, expDigits)}-${formatEdge(x1, decimals, useExponential, expDigits)}`,
    }
  })

  for (let i = 0; i < rawValues.length; i++) {
    const v = rawValues[i]
    const ratio = v / step - minVal / step
    const rawIdx = Math.floor(ratio)
    const idx = Number.isFinite(rawIdx) ? Math.max(0, Math.min(targetBins - 1, rawIdx)) : 0
    bins[idx].count += 1
  }

  return { bins, decimals, useExponential, expDigits }
}

export default memo(({ name, values }: HistogramChartProps) => {
  const dataMap = useAtomValue(dataMapAtom)
  const unit = dataMap.get(name)?.[2] || ''

  const { numericValues, bins, decimals, useExponential, expDigits } = useMemo(() => {
    const valid: number[] = []
    for (let i = 0; i < values.length; i++) {
      const val = parseFiniteNumber(values[i])
      if (Number.isFinite(val)) {
        valid.push(val)
      }
    }
    if (valid.length === 0) {
      return {
        numericValues: valid,
        bins: [] as HistogramBin[],
        decimals: 2,
        useExponential: false,
        expDigits: 2,
      }
    }
    const result = computeHistogramBins(valid)
    return { numericValues: valid, ...result }
  }, [values])

  const options = useMemo(() => {
    if (numericValues.length === 0 || bins.length === 0) return null
    const escapedName = escapeHtml(name)
    const unitSuffix = unit ? ` ${escapeHtml(unit)}` : ''
    const isConstant = bins.length === 1

    return {
      ...echartsOptions,
      title: {
        text: `${name} Distribution`,
        left: 'center',
        textStyle: {
          color: '#ccc',
        },
      },
      xAxis: {
        type: 'category',
        name: unit ? `Value Range (${unit})` : 'Value Range',
        nameLocation: 'middle',
        nameGap: 36,
        data: bins.map((b) => b.label),
        axisLabel: {
          color: '#ccc',
          hideOverlap: true,
        },
      },
      series: [
        {
          name: 'Histogram',
          type: 'bar',
          barWidth: isConstant ? '30%' : '96%',
          data: bins.map((b) => ({
            value: b.count,
            x0: b.x0,
            x1: b.x1,
          })),
          label: {
            show: true,
            position: 'top',
          },
          itemStyle: {
            color: CHART_PALETTE[0] + '88',
            borderColor: CHART_PALETTE[0],
          },
          tooltip: {
            formatter: (params: { data?: { x0?: number; x1?: number; value?: number } }) => {
              const d = params?.data
              const x0 = formatEdge(Number(d?.x0), decimals, useExponential, expDigits)
              const x1 = formatEdge(Number(d?.x1), decimals, useExponential, expDigits)
              const count = typeof d?.value === 'number' && Number.isFinite(d.value) ? d.value : 0
              const rangeLabel = isConstant ? `${x0}${unitSuffix}` : `${x0} - ${x1}${unitSuffix}`
              return `<strong>${escapedName} Range</strong><br/>${rangeLabel}<br/>Frequency: ${count}`
            },
          },
        },
      ],
    }
  }, [numericValues.length, bins, decimals, useExponential, expDigits, name, unit])

  if (!options) {
    return (
      <div
        className="flex items-center justify-center h-[300px] text-sm text-gray-400 italic"
        role="status"
        aria-live="polite"
      >
        No numeric measurements available for histogram distribution.
      </div>
    )
  }

  return (
    <div role="img" aria-label={`${name} value distribution histogram`}>
      <EChart option={options} style={CHART_STYLE} notMerge={true} theme="dark" />
    </div>
  )
})
