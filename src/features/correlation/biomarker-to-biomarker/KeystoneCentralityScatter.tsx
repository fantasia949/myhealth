import React, { useMemo, useState } from 'react'
import type { EChartsOption } from 'echarts'
import { useAtomValue } from 'jotai'
import { correlationMethodAtom, keystoneCentralityAtom } from '../../../atom/correlationAtom'
import { CHART_PALETTE } from '../../../config/chartPalette'
import { DARK_TOOLTIP_STYLE, SAVE_AS_IMAGE_TOOLBOX } from '../../../config/echarts'
import { escapeHtml } from '../../../utils/escapeHtml'
import EChart from '../../../components/charts/EChart'

interface KeystoneCentralityScatterProps {
  target: string
}

export default React.memo(function KeystoneCentralityScatter({
  target,
}: KeystoneCentralityScatterProps) {
  const [showOptimal, setShowOptimal] = useState(false)
  const baseData = useAtomValue(keystoneCentralityAtom)
  const method = useAtomValue(correlationMethodAtom)

  const chartData = useMemo(() => {
    const filtered: {
      name: string
      centrality: number
      oorFrequency: number
      isTarget: boolean
    }[] = []
    for (let i = 0; i < baseData.length; i++) {
      const item = baseData[i]
      if (!showOptimal && item.oorFrequency === 0) continue
      filtered.push({
        name: item.name,
        centrality: item.centrality,
        oorFrequency: item.oorFrequency,
        isTarget: item.name === target,
      })
    }
    return filtered
  }, [baseData, target, showOptimal])

  const option = useMemo<EChartsOption>(() => {
    if (chartData.length === 0) return {}
    const metricSymbol = method === 'pearson' ? 'r' : 'ρ'

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'item',
        confine: true,
        ...DARK_TOOLTIP_STYLE,
        formatter: (params: unknown) => {
          const item = (params as { data?: { name?: string; value?: unknown[] } })?.data
          if (!item || !Array.isArray(item.value) || item.value.length < 2) return ''
          const centrality = Number(item.value[0])
          const oor = Number(item.value[1])
          return `
            <div style="font-weight:bold;margin-bottom:4px;">${escapeHtml(String(item.name ?? ''))}</div>
            Centrality: ${Number.isFinite(centrality) ? centrality.toFixed(3) : 'N/A'}<br/>
            Out-of-Range: ${Number.isFinite(oor) ? oor.toFixed(1) : 'N/A'}%
          `
        },
      },
      toolbox: SAVE_AS_IMAGE_TOOLBOX,
      grid: {
        top: 32,
        right: 40,
        bottom: 40,
        left: 50,
        containLabel: true,
      },
      xAxis: {
        type: 'value',
        min: 0,
        name: `Centrality (Avg |${metricSymbol}|)`,
        nameLocation: 'middle',
        nameGap: 30,
        splitLine: {
          lineStyle: { color: '#333', type: 'dashed' },
        },
        axisLabel: { color: '#9ca3af' },
        nameTextStyle: { color: '#9ca3af' },
      },
      yAxis: {
        type: 'value',
        min: 0,
        max: 100,
        name: 'Out-of-Range Freq (%)',
        nameLocation: 'middle',
        nameGap: 35,
        splitLine: {
          lineStyle: { color: '#333', type: 'dashed' },
        },
        axisLabel: { color: '#9ca3af' },
        nameTextStyle: { color: '#9ca3af' },
      },
      series: [
        {
          type: 'scatter',
          data: (() => {
            // ⚡ Bolt Optimization: Replace chained .map() with classic for-loop
            // to avoid closure allocation per render and speed up ECharts data mapping.
            const dataLen = chartData.length
            const mappedData = []
            for (let i = 0; i < dataLen; i++) {
              const item = chartData[i]
              mappedData.push({
                name: item.name,
                value: [item.centrality, item.oorFrequency],
                itemStyle: {
                  color: item.isTarget ? '#3b82f6' : CHART_PALETTE[1],
                  opacity: item.isTarget ? 1 : 0.6,
                  borderColor: item.isTarget ? '#60a5fa' : 'transparent',
                  borderWidth: item.isTarget ? 2 : 0,
                },
                symbolSize: item.isTarget ? 14 : 10,
              })
            }
            return mappedData
          })(),
        },
      ],
    }
  }, [chartData, method])

  if (baseData.length === 0) {
    return (
      <div
        className="flex items-center justify-center h-[400px] text-gray-400 text-sm"
        role="status"
        aria-live="polite"
      >
        Not enough data to compute centrality.
      </div>
    )
  }

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap justify-between items-center gap-2 px-2 pb-1">
        <div className="text-xs text-gray-400">
          {!showOptimal &&
          baseData.some((item) => item.name === target && item.oorFrequency === 0) ? (
            <span>{target} is 100% optimal and currently hidden.</span>
          ) : null}
        </div>
        <label
          htmlFor="showOptimal"
          className="min-h-[24px] inline-flex items-center gap-2 text-xs text-gray-300 cursor-pointer select-none"
        >
          <input
            type="checkbox"
            id="showOptimal"
            checked={showOptimal}
            onChange={(e) => setShowOptimal(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-gray-600 bg-dark-bg text-blue-500 focus:ring-blue-500 focus:ring-offset-gray-900 cursor-pointer"
          />
          Show 100% Optimal Biomarkers
        </label>
      </div>
      {chartData.length === 0 ? (
        <div
          className="flex items-center justify-center h-[360px] text-gray-400 text-sm"
          role="status"
          aria-live="polite"
        >
          All ranged biomarkers are 100% optimal. Enable &ldquo;Show 100% Optimal Biomarkers&rdquo;
          to view them.
        </div>
      ) : (
        <div role="region" aria-label={`Keystone centrality scatter plot for ${target}`}>
          <EChart
            option={option}
            style={{ height: '400px', width: '100%' }}
            theme="dark"
            notMerge={true}
            lazyUpdate={true}
          />
        </div>
      )}
    </div>
  )
})
