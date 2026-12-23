import React, { useMemo } from 'react'
import type { EChartsOption } from 'echarts'
import type { CallbackDataParams } from 'echarts/types/dist/shared'
import { CHART_PALETTE } from '../../../config/chartPalette'
import { DARK_TOOLTIP_STYLE } from '../../../config/echarts'
import { escapeHtml } from '../../../utils/escapeHtml'
import { formatCoeff, formatPValue } from '../../../utils/format'
import EChart from '../../../components/charts/EChart'
import InfoTooltip from '../../../components/ui/InfoTooltip'

interface CorrelationPolarScatterProps {
  target: string
  correlations: [string, number, number][] // [name, pValue, coeff]
  alpha: number
  /** When true, the p-value slot holds FDR-adjusted q-values and is labelled accordingly. */
  adjusted?: boolean
}

export default React.memo((props: CorrelationPolarScatterProps) => {
  const { target, correlations, alpha, adjusted = false } = props
  const chartOption = useMemo<EChartsOption>(() => {
    if (!correlations || correlations.length === 0) return {}
    const safeAlpha = Number.isFinite(alpha) && alpha > 0 ? alpha : 0.05

    const polarData: {
      name: string
      value: [number, number, number, number]
      pValue: number
      coeff: number
    }[] = []

    for (let i = 0; i < correlations.length; i++) {
      const [name, pValue, coeff] = correlations[i]
      if (!Number.isFinite(pValue) || !Number.isFinite(coeff)) continue
      const radius = Math.abs(coeff)
      const sigRatio = Math.max(0, Math.min(pValue / safeAlpha, 1))
      const angle = coeff >= 0 ? sigRatio * 90 : 180 + sigRatio * 90

      polarData.push({
        name,
        value: [radius, angle, coeff, pValue],
        pValue,
        coeff,
      })
    }

    return {
      backgroundColor: 'transparent',
      textStyle: {
        fontFamily: 'Inter, sans-serif',
      },
      tooltip: {
        trigger: 'item',
        confine: true,
        ...DARK_TOOLTIP_STYLE,
        formatter: (p: unknown) => {
          const params = (Array.isArray(p) ? p[0] : p) as CallbackDataParams | undefined
          const data = params?.data as
            | { name?: string; value?: [number, number, number, number] }
            | undefined
          if (!data || !Array.isArray(data.value) || data.value.length < 4) return ''

          const name = escapeHtml(String(data.name ?? ''))
          const coeff = Number(data.value[2])
          const pVal = Number(data.value[3])
          const radius = Number(data.value[0])
          const angle = Number(data.value[1])
          if (!Number.isFinite(coeff) || !Number.isFinite(pVal)) return ''

          return `
            <div style="font-weight:bold;margin-bottom:4px;">${name} (Target: ${escapeHtml(target)})</div>
            <div>Coefficient: <span style="color:${coeff >= 0 ? '#60a5fa' : '#f87171'}">${formatCoeff(coeff, 4, { signed: true })}</span></div>
            <div>${adjusted ? 'Q-Value (FDR)' : 'P-Value'}: ${formatPValue(pVal, 4)}</div>
            <div style="margin-top:4px;font-size:11px;color:#999;">
              Radius: ${Number.isFinite(radius) ? radius.toFixed(2) : 'N/A'} | Angle: ${Number.isFinite(angle) ? angle.toFixed(1) : 'N/A'}°
            </div>
          `
        },
      },
      polar: {
        center: ['50%', '50%'],
        radius: '52%',
      },
      angleAxis: {
        type: 'value',
        min: 0,
        max: 360,
        interval: 90,
        startAngle: 90,
        splitLine: {
          lineStyle: { color: '#333', type: 'dashed' },
        },
        axisLabel: {
          color: '#999',
          formatter: (value: number) => {
            if (value === 0) return '+Strong'
            if (value === 90) return '+Weak'
            if (value === 180) return '-Strong'
            if (value === 270) return '-Weak'
            if (value === 360) return ''
            return `${value}°`
          },
        },
      },
      radiusAxis: {
        type: 'value',
        min: 0,
        max: 1,
        splitLine: {
          lineStyle: { color: '#333', type: 'dashed' },
        },
        axisLabel: { color: '#999' },
      },
      series: [
        {
          type: 'scatter',
          coordinateSystem: 'polar',
          data: polarData,
          symbolSize: (val: number[]) =>
            8 + (Array.isArray(val) && Number.isFinite(val[0]) ? val[0] : 0) * 10,
          itemStyle: {
            color: (params: unknown) => {
              const data = (
                params as { data?: { value?: [number, number, number, number] } } | undefined
              )?.data
              const coeff = Array.isArray(data?.value) ? Number(data.value[2]) : 0
              return coeff >= 0 ? CHART_PALETTE[7] : CHART_PALETTE[0]
            },
            opacity: 0.8,
          },
        },
      ],
    }
  }, [target, correlations, alpha, adjusted])

  if (!correlations || correlations.length === 0) {
    return (
      <div
        className="flex h-64 items-center justify-center rounded-lg border border-gray-700 bg-dark-bg p-4 text-gray-400"
        role="status"
        aria-live="polite"
      >
        No significant correlations found to plot.
      </div>
    )
  }

  return (
    <div className="flex flex-col space-y-4 rounded-xl border border-gray-700 bg-gray-900/50 p-4">
      <div className="flex flex-wrap items-center gap-2 relative">
        <h3 className="text-sm font-medium text-gray-200">
          Correlation Directionality: <span className="text-gray-400 font-normal">Polar View</span>
        </h3>
        <InfoTooltip
          label="About correlation directionality polar plot"
          panelClassName="left-0 top-6 w-72 max-w-[calc(100vw-4rem)]"
        >
          This polar scatter plot groups correlated biomarkers by their directionality and
          significance.
          <br />
          <br />
          <strong>Radius:</strong> Distance from center indicates correlation magnitude.
          <br />
          <br />
          <strong>Angle:</strong> 0°–90° for Positive, 180°–270° for Negative (closer to 0°/180°
          means lower p-value / higher significance).
        </InfoTooltip>
      </div>

      <div
        className="h-96 w-full"
        role="img"
        aria-label={`Polar correlation directionality plot for ${target}`}
      >
        <EChart
          option={chartOption}
          style={{ height: '100%', width: '100%' }}
          notMerge={true}
          theme="dark"
        />
      </div>
    </div>
  )
})
