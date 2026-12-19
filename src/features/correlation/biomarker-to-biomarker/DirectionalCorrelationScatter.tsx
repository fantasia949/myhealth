import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { InformationCircleIcon } from '@heroicons/react/24/outline'
import { useAtomValue } from 'jotai'
import ReactECharts from 'echarts-for-react'
import { dataMapAtom } from '../../../atom/dataAtom'
import { CHART_PALETTE } from '../../../config/chartPalette'
import { parseFiniteNumber } from '../../../processors/stats'
import { escapeHtml } from '../../../utils/escapeHtml'

interface DirectionalCorrelationScatterProps {
  target: string
  correlations: [string, number, number][] // [biomarker, pValue, coeff]
  alternative: 'less' | 'greater' | 'two-sided'
}

export default React.memo(
  ({ target, correlations, alternative }: DirectionalCorrelationScatterProps) => {
    const dataMap = useAtomValue(dataMapAtom)
    const [showInfo, setShowInfo] = useState(false)
    const tooltipId = useId()
    const tooltipContainerRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
      if (!showInfo) return
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          setShowInfo(false)
        }
      }
      const handlePointerDown = (e: PointerEvent) => {
        if (
          tooltipContainerRef.current &&
          !tooltipContainerRef.current.contains(e.target as Node)
        ) {
          setShowInfo(false)
        }
      }
      document.addEventListener('keydown', handleKeyDown, true)
      document.addEventListener('pointerdown', handlePointerDown)
      return () => {
        document.removeEventListener('keydown', handleKeyDown, true)
        document.removeEventListener('pointerdown', handlePointerDown)
      }
    }, [showInfo])

    // Sort correlations by absolute coefficient to find the strongest ones
    const sortedCorrelations = useMemo(() => {
      return [...correlations].sort((a, b) => Math.abs(b[2]) - Math.abs(a[2]))
    }, [correlations])

    // Select the top correlated biomarker by default
    const [selectedBiomarker, setSelectedBiomarker] = useState<string | null>(
      sortedCorrelations.length > 0 ? sortedCorrelations[0][0] : null,
    )

    // Make sure selectedBiomarker is valid
    const actualSelectedBiomarker = React.useMemo(() => {
      if (sortedCorrelations.length === 0) return null
      // ⚡ Bolt Optimization: Replaced O(N) .some() with O(N) for loop but avoided closure allocation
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
            {name} (Coeff: {coeff.toFixed(2)})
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

      const targetValues = targetData[1]
      const selectedValues = selectedData[1]

      // Determine valid data points
      const scatterData: [number, number][] = []
      const len = Math.min(targetValues.length, selectedValues.length)
      for (let i = 0; i < len; i++) {
        const x = parseFiniteNumber(targetValues[i])
        const y = parseFiniteNumber(selectedValues[i])
        if (!Number.isNaN(x) && !Number.isNaN(y)) {
          scatterData.push([x, y])
        }
      }

      // ⚡ Bolt Optimization: Replace O(N) Array.find() with O(N) classic for-loop to avoid closure allocation
      let currentCorrelation
      for (let i = 0; i < sortedCorrelations.length; i++) {
        if (sortedCorrelations[i][0] === actualSelectedBiomarker) {
          currentCorrelation = sortedCorrelations[i]
          break
        }
      }
      const coeff = currentCorrelation ? currentCorrelation[2] : 0

      const isPositive = coeff > 0
      const color = isPositive ? CHART_PALETTE[7] : CHART_PALETTE[0]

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
          trigger: 'item',
          backgroundColor: 'rgba(17, 17, 17, 0.9)',
          borderColor: '#333',
          textStyle: { color: '#f0f0f0' },
          formatter: (params: any) => {
            const data = params.data as [number, number]
            return `
              <div style="font-weight:bold;margin-bottom:4px;">Observation</div>
              ${escapeHtml(target)}: ${data[0].toFixed(2)}<br/>
              ${escapeHtml(actualSelectedBiomarker)}: ${data[1].toFixed(2)}
            `
          },
        },
        xAxis: {
          type: 'value',
          name: target,
          nameLocation: 'middle',
          nameGap: 30,
          scale: true,
          splitLine: {
            lineStyle: { color: '#333', type: 'dashed' },
          },
          axisLabel: { color: '#999' },
          nameTextStyle: { color: '#ccc', fontWeight: 'bold' },
        },
        yAxis: {
          type: 'value',
          name: actualSelectedBiomarker,
          nameLocation: 'middle',
          nameGap: 40,
          scale: true,
          splitLine: {
            lineStyle: { color: '#333', type: 'dashed' },
          },
          axisLabel: { color: '#999' },
          nameTextStyle: { color: '#ccc', fontWeight: 'bold' },
        },
        series: [
          {
            type: 'scatter',
            data: scatterData,
            itemStyle: {
              color: color,
              opacity: 0.7,
            },
            symbolSize: 8,
            markLine: {
              silent: true,
              lineStyle: {
                type: 'solid',
                color: '#555',
              },
              data: [
                { type: 'average', valueIndex: 0, name: 'Target Avg' },
                { type: 'average', valueIndex: 1, name: 'Selected Avg' },
              ],
              label: {
                formatter: '{b}',
              },
            },
          },
        ],
      }
    }, [actualSelectedBiomarker, target, dataMap, sortedCorrelations])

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
          <div ref={tooltipContainerRef} className="flex items-center space-x-2 relative">
            <h3 className="text-sm font-medium text-gray-200">
              Directional Profile:{' '}
              <span className="text-gray-400 font-normal">
                Analyzing boundaries for {alternative} hypothesis
              </span>
            </h3>
            <button
              type="button"
              aria-label="About directional profile scatter plot"
              aria-expanded={showInfo}
              aria-describedby={showInfo ? tooltipId : undefined}
              onClick={() => setShowInfo((prev) => !prev)}
              className="text-gray-400 hover:text-gray-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-full transition-colors cursor-pointer"
            >
              <InformationCircleIcon className="h-4 w-4" aria-hidden="true" />
            </button>
            {showInfo && (
              <div
                id={tooltipId}
                role="tooltip"
                className="absolute right-0 sm:right-auto sm:left-0 top-6 z-20 w-72 max-w-[calc(100vw-3rem)] rounded-md bg-gray-800 p-3 text-xs text-gray-200 shadow-xl border border-gray-700"
              >
                This chart visualizes asymmetric and boundary-conditional relationships. The X-axis
                represents the Target Biomarker and the Y-axis is the Selected Correlated Biomarker.
                <br />
                <br />
                Average reference lines divide the data into quadrants, helping identify if a
                biomarker only affects another when crossing a specific threshold (e.g. only when
                above average).
              </div>
            )}
          </div>
          <div className="flex items-center space-x-2">
            <label htmlFor="biomarker-select" className="text-xs text-gray-400">
              Correlated Biomarker:
            </label>
            <select
              id="biomarker-select"
              value={actualSelectedBiomarker || ''}
              onChange={(e) => setSelectedBiomarker(e.target.value)}
              className="rounded border border-gray-600 bg-dark-bg px-2 py-1 text-xs text-white focus:border-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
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
            <ReactECharts
              option={chartOption}
              style={{ height: '100%', width: '100%' }}
              notMerge={true}
              theme="dark"
              opts={{ renderer: 'svg' }}
            />
          )}
        </div>
      </div>
    )
  },
)
