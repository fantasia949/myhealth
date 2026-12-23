import React, { useMemo, useState } from 'react'
import { useAtomValue } from 'jotai'
import { dataMapAtom } from '../../../atom/dataAtom'
import { effectiveCorrelationRangeAtom } from '../../../atom/correlationAtom'
import { CHART_PALETTE } from '../../../config/chartPalette'
import { DARK_TOOLTIP_STYLE } from '../../../config/echarts'
import { extractPairedValues } from '../../../processors/correlationHelpers'
import { escapeHtml } from '../../../utils/escapeHtml'
import EChart from '../../../components/charts/EChart'
import InfoTooltip from '../../../components/ui/InfoTooltip'

interface DirectionalCorrelationScatterProps {
  target: string
  correlations: [string, number, number][] // [biomarker, pValue, coeff]
  alternative: 'less' | 'greater' | 'two-sided'
}

export default React.memo(
  ({ target, correlations, alternative }: DirectionalCorrelationScatterProps) => {
    const dataMap = useAtomValue(dataMapAtom)
    const { startIndex, endIndex } = useAtomValue(effectiveCorrelationRangeAtom)

    const sortedCorrelations = useMemo(
      () =>
        [...correlations].sort(
          (a, b) => Math.abs(b[2]) - Math.abs(a[2]) || a[1] - b[1] || a[0].localeCompare(b[0]),
        ),
      [correlations],
    )

    const [selectionByTarget, setSelectionByTarget] = useState<{
      target: string
      biomarker: string
    } | null>(null)
    const selectedBiomarker =
      selectionByTarget?.target === target ? selectionByTarget.biomarker : null
    const setSelectedBiomarker = (biomarker: string) => setSelectionByTarget({ target, biomarker })

    const actualSelectedBiomarker = useMemo(() => {
      if (sortedCorrelations.length === 0) return null
      if (selectedBiomarker) {
        for (let i = 0; i < sortedCorrelations.length; i++) {
          if (sortedCorrelations[i][0] === selectedBiomarker) {
            return selectedBiomarker
          }
        }
      }
      return sortedCorrelations[0][0]
    }, [sortedCorrelations, selectedBiomarker])

    const optionElements = useMemo(() => {
      const options = []
      for (let i = 0; i < sortedCorrelations.length; i++) {
        const [name, _p, coeff] = sortedCorrelations[i]
        options.push(
          <option key={name} value={name}>
            {name} (Coeff: {Number.isFinite(coeff) ? coeff.toFixed(2) : 'N/A'})
          </option>,
        )
      }
      return options
    }, [sortedCorrelations])

    const chartOption = useMemo(() => {
      if (!actualSelectedBiomarker || !target) return {}

      const targetData = dataMap.get(target)
      const selectedData = dataMap.get(actualSelectedBiomarker)
      if (!targetData || !selectedData) return {}

      const maxLen = Math.min(targetData[1].length, selectedData[1].length)
      const xBuf = new Float64Array(maxLen)
      const yBuf = new Float64Array(maxLen)
      const count = extractPairedValues(targetData, selectedData, xBuf, yBuf, startIndex, endIndex)
      if (count === 0) return {}
      const scatterData: [number, number][] = []
      for (let i = 0; i < count; i++) {
        scatterData.push([xBuf[i], yBuf[i]])
      }

      let currentCorrelation
      for (let i = 0; i < sortedCorrelations.length; i++) {
        if (sortedCorrelations[i][0] === actualSelectedBiomarker) {
          currentCorrelation = sortedCorrelations[i]
          break
        }
      }
      const coeff = currentCorrelation ? currentCorrelation[2] : 0
      const color = coeff >= 0 ? CHART_PALETTE[7] : CHART_PALETTE[0]
      const fmtVal = (n: number) => {
        if (!Number.isFinite(n)) return 'N/A'
        const abs = Math.abs(n)
        return abs > 0 && abs < 0.1 ? String(Number(n.toPrecision(3))) : n.toFixed(2)
      }

      return {
        backgroundColor: 'transparent',
        textStyle: {
          fontFamily: 'Inter, sans-serif',
        },
        grid: {
          top: 40,
          right: 30,
          bottom: 40,
          left: 50,
          containLabel: true,
        },
        tooltip: {
          trigger: 'item' as const,
          confine: true,
          ...DARK_TOOLTIP_STYLE,
          formatter: (params: unknown) => {
            const data = (params as { data?: unknown } | undefined)?.data
            if (!Array.isArray(data) || data.length < 2) return ''
            const xVal = Number(data[0])
            const yVal = Number(data[1])
            return `
              <div style="font-weight:bold;margin-bottom:4px;">Observation</div>
              ${escapeHtml(target)}: ${fmtVal(xVal)}<br/>
              ${escapeHtml(actualSelectedBiomarker)}: ${fmtVal(yVal)}
            `
          },
        },
        xAxis: {
          type: 'value' as const,
          name: target,
          nameLocation: 'middle' as const,
          nameGap: 30,
          scale: true,
          splitLine: { lineStyle: { color: '#333', type: 'dashed' as const } },
          axisLabel: { color: '#999' },
          nameTextStyle: {
            color: '#ccc',
            fontWeight: 'bold' as const,
            width: 220,
            overflow: 'truncate' as const,
          },
        },
        yAxis: {
          type: 'value' as const,
          name: actualSelectedBiomarker,
          nameLocation: 'middle' as const,
          nameGap: 40,
          scale: true,
          splitLine: { lineStyle: { color: '#333', type: 'dashed' as const } },
          axisLabel: { color: '#999' },
          nameTextStyle: {
            color: '#ccc',
            fontWeight: 'bold' as const,
            width: 220,
            overflow: 'truncate' as const,
          },
        },
        series: [
          {
            type: 'scatter',
            data: scatterData,
            itemStyle: { color, opacity: 0.7 },
            symbolSize: 8,
            markLine: {
              symbol: 'none',
              silent: true,
              lineStyle: { type: 'solid' as const, color: '#555' },
              data: [
                { type: 'average', valueIndex: 0, name: 'Target Avg' },
                { type: 'average', valueIndex: 1, name: 'Selected Avg' },
              ],
              label: { position: 'insideEndTop' as const, formatter: '{b}' },
            },
          },
        ],
      }
    }, [actualSelectedBiomarker, target, dataMap, sortedCorrelations, startIndex, endIndex])

    if (!correlations || correlations.length === 0) {
      return (
        <div
          className="flex h-64 items-center justify-center rounded-lg border border-gray-700 bg-dark-bg p-4 text-gray-400"
          role="status"
          aria-live="polite"
        >
          No significant directional correlations found for the selected criteria.
        </div>
      )
    }

    return (
      <div className="flex flex-col space-y-4 rounded-xl border border-gray-700 bg-gray-900/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2 relative">
            <h3 className="text-sm font-medium text-gray-200">
              Directional Profile:{' '}
              <span className="text-gray-400 font-normal">
                Analyzing boundaries for {alternative} hypothesis
              </span>
            </h3>
            <InfoTooltip
              label="About directional profile scatter plot"
              panelClassName="left-0 top-6 w-72 max-w-[calc(100vw-4rem)]"
            >
              This chart visualizes asymmetric and boundary-conditional relationships. The X-axis
              represents the Target Biomarker and the Y-axis is the Selected Correlated Biomarker.
              <br />
              <br />
              Average reference lines divide the data into quadrants, helping identify if a
              biomarker only affects another when crossing a specific threshold.
            </InfoTooltip>
          </div>
          <div className="flex items-center space-x-2">
            <label htmlFor="biomarker-select" className="text-xs text-gray-400">
              Correlated Biomarker:
            </label>
            <select
              id="biomarker-select"
              value={actualSelectedBiomarker || ''}
              onChange={(e) => setSelectedBiomarker(e.target.value)}
              className="min-h-[24px] rounded border border-gray-600 bg-dark-bg px-2 py-1 text-xs text-white focus:border-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              {optionElements}
            </select>
          </div>
        </div>

        <div
          className="h-80 w-full"
          role="img"
          aria-label={`Directional scatter plot of ${target} versus ${actualSelectedBiomarker ?? 'selected biomarker'}`}
        >
          {actualSelectedBiomarker && (
            <EChart
              option={chartOption}
              style={{ height: '100%', width: '100%' }}
              notMerge={true}
              theme="dark"
            />
          )}
        </div>
      </div>
    )
  },
)
