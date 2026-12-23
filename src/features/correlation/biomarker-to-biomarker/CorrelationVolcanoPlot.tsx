import { memo, useMemo } from 'react'
import { CHART_PALETTE } from '../../../config/chartPalette'
import { DARK_TOOLTIP_STYLE } from '../../../config/echarts'
import type { EChartsOption } from 'echarts'
import { escapeHtml } from '../../../utils/escapeHtml'
import { formatCoeff, formatPValue } from '../../../utils/format'
import EChart from '../../../components/charts/EChart'

interface CorrelationVolcanoPlotProps {
  correlations: Array<[string, number, number, number]> // name, statistic, pValue, coeff
  alpha: number
  /** When true, the p-value slot holds FDR-adjusted q-values and is labelled accordingly. */
  adjusted?: boolean
}

const CHART_STYLE = { height: 400, width: '100%' }

export default memo(({ correlations, alpha, adjusted = false }: CorrelationVolcanoPlotProps) => {
  const safeAlpha = Number.isFinite(alpha) && alpha > 0 ? alpha : 0.05

  const options = useMemo<EChartsOption>(() => {
    let maxNonZeroLogP = 0
    for (let i = 0; i < correlations.length; i++) {
      const pValue = correlations[i][2]
      const coeff = correlations[i][3]
      if (!Number.isFinite(pValue) || !Number.isFinite(coeff)) continue
      if (pValue > 0) {
        const logP = -Math.log10(pValue)
        if (logP > maxNonZeroLogP) maxNonZeroLogP = logP
      }
    }
    const zeroLogPCap = Math.max(10, Math.ceil(maxNonZeroLogP) + 1)
    let maxPlotLogP = maxNonZeroLogP

    const data = []
    for (let i = 0; i < correlations.length; i++) {
      const c = correlations[i]
      const name = c[0]
      const pValue = c[2]
      const coeff = c[3]
      if (!Number.isFinite(pValue) || !Number.isFinite(coeff)) continue
      const logPValue = pValue <= 0 ? zeroLogPCap : -Math.log10(pValue)
      if (logPValue > maxPlotLogP) maxPlotLogP = logPValue

      let color = '#888888'
      if (pValue <= safeAlpha) {
        if (coeff > 0) {
          color = CHART_PALETTE[7]
        } else if (coeff < 0) {
          color = CHART_PALETTE[0]
        }
      }

      data.push({
        value: [coeff, logPValue, pValue, name],
        itemStyle: { color },
      })
    }

    const alphaThreshold = -Math.log10(safeAlpha)
    const yAxisMax = Number((Math.max(maxPlotLogP, alphaThreshold) * 1.1).toFixed(2))

    return {
      backgroundColor: 'transparent',
      grid: {
        left: '5%',
        right: '10%',
        bottom: '10%',
        top: '10%',
        containLabel: true,
      },
      tooltip: {
        trigger: 'item',
        confine: true,
        ...DARK_TOOLTIP_STYLE,
        formatter: (params: unknown) => {
          const p = (params as { data?: { value?: unknown } } | undefined)?.data?.value
          if (!Array.isArray(p) || p.length < 4) return ''
          const coeffNum = Number(p[0])
          const pNum = Number(p[2])
          const coeffText = formatCoeff(coeffNum, 4, { signed: true })
          const pText = Number.isFinite(pNum)
            ? pNum <= 0
              ? `${formatPValue(pNum, 4)} (capped)`
              : formatPValue(pNum, 4)
            : 'N/A'
          return `${escapeHtml(String(p[3] ?? ''))}<br/>Correlation: <strong>${coeffText}</strong><br/>${adjusted ? 'Q-Value (FDR)' : 'P-Value'}: <strong>${pText}</strong>`
        },
      },
      xAxis: {
        name: 'Correlation Coefficient (Effect Size)',
        nameLocation: 'middle',
        nameGap: 30,
        type: 'value',
        min: -1,
        max: 1,
        splitLine: {
          lineStyle: { color: '#333', type: 'dashed' },
        },
      },
      yAxis: {
        name: adjusted ? '-log10(q-value) (Significance)' : '-log10(p-value) (Significance)',
        nameLocation: 'middle',
        nameGap: 40,
        type: 'value',
        min: 0,
        max: yAxisMax,
        splitLine: {
          lineStyle: { color: '#333', type: 'dashed' },
        },
      },
      series: [
        {
          type: 'scatter',
          data,
          symbolSize: 8,
          markLine: {
            symbol: 'none',
            silent: true,
            lineStyle: { type: 'dashed', color: '#ccc' },
            data: [
              { xAxis: 0, label: { formatter: ' ' } },
              {
                yAxis: alphaThreshold,
                label: { position: 'insideEndTop', formatter: `alpha=${safeAlpha}` },
              },
            ],
          },
        },
      ],
    }
  }, [correlations, safeAlpha, adjusted])

  if (correlations.length === 0) return null

  return (
    <div role="region" aria-label={`Correlation volcano plot at alpha ${safeAlpha}`}>
      <EChart option={options} style={CHART_STYLE} theme="dark" notMerge={true} />
    </div>
  )
})
