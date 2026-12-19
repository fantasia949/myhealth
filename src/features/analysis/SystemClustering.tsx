import { Fragment, memo, useMemo, useState } from 'react'
import { Dialog, Transition } from '@headlessui/react'
import { XMarkIcon } from '@heroicons/react/24/outline'
import ReactECharts from 'echarts-for-react'
import * as echarts from 'echarts'
import type { EChartsOption } from 'echarts'
import type { EChartsReactProps } from 'echarts-for-react'
import * as ecStat from 'echarts-stat'
import { useAtomValue } from 'jotai'
import { noteValuesAtom, nonInferredDataAtom } from '../../atom/dataAtom'
import { CHART_PALETTE } from '../../config/chartPalette'
import { parseFiniteNumber } from '../../processors/stats'
import type { NoteRecord } from '../../types/notes'
import { escapeHtml } from '../../utils/escapeHtml'

interface SystemClusteringProps {
  isOpen: boolean
  onClose: () => void
}

echarts.registerTransform(
  (ecStat as any).transform?.clustering ||
    (ecStat as any).default?.transform?.clustering ||
    (ecStat as any).clustering,
)

const echartsOptions: EChartsOption & Pick<EChartsReactProps, 'style'> = {
  style: { height: 600, width: '100%' },
  backgroundColor: 'transparent',
  color: CHART_PALETTE,
  tooltip: {
    position: 'top',
    confine: true,
    backgroundColor: '#111111',
    borderColor: '#3a3a3a80',
    textStyle: { color: '#f0f0f0' },
    formatter: (params: any) => {
      if (params.seriesType === 'scatter') {
        const [xVal, yVal, suppsVal, dateVal] = params.value

        const val1 = typeof xVal === 'number' && Number.isFinite(xVal) ? `${xVal.toFixed(0)}%` : '-'
        const val2 = typeof yVal === 'number' && Number.isFinite(yVal) ? `${yVal.toFixed(0)}%` : '-'

        const supps = escapeHtml(suppsVal || 'None')
        const date = escapeHtml(dateVal || '')

        return `<strong>${date}</strong><br/>Supplements: <strong>${supps}</strong><br/>X Optimality: ${val1}<br/>Y Optimality: ${val2}`
      }
      return escapeHtml(params.name || '')
    },
  },
  grid: {
    top: 30,
    left: 60,
    right: 30,
    bottom: 90,
    containLabel: true,
  },
  xAxis: {
    type: 'value',
    name: 'Component 1',
    nameLocation: 'middle',
    nameGap: 30,
    scale: true,
    splitLine: { lineStyle: { color: '#333' } },
  },
  yAxis: {
    type: 'value',
    name: 'Component 2',
    scale: true,
    splitLine: { lineStyle: { color: '#333' } },
  },
  dataset: [],
  series: [],
}

const SystemClustering = memo(({ isOpen, onClose }: SystemClusteringProps) => {
  const data = useAtomValue(nonInferredDataAtom)
  const noteValues = useAtomValue(noteValuesAtom)

  const availableTags = useMemo(() => {
    if (!data) return []
    const tags = new Set<string>()
    // ⚡ Bolt Optimization: Replace nested data.forEach and tag.forEach with standard for-loops.
    // This avoids creating closures on every render when data dependencies change.
    for (let i = 0; i < data.length; i++) {
      if (!data[i][3]?.range) continue
      const itemTags = data[i][3]?.tag
      if (itemTags) {
        for (let j = 0; j < itemTags.length; j++) {
          tags.add(itemTags[j])
        }
      }
    }
    // ⚡ Bolt Optimization: Replace Array.from(set).sort() with a pre-allocated dense array
    // and explicitly push elements to optimize memory layout for V8 before calling .sort().
    const arr = new Array(tags.size)
    let idx = 0
    for (const tag of tags) {
      arr[idx++] = tag
    }
    return arr.sort()
  }, [data])

  const [xAxisTag, setXAxisTag] = useState<string | null>(null)
  const [yAxisTag, setYAxisTag] = useState<string | null>(null)

  const effectiveXAxisTag = useMemo(() => {
    if (xAxisTag !== null) return xAxisTag
    if (availableTags.length === 0) return ''
    // ⚡ Bolt Optimization: Replace O(N) Array.find() with O(N) classic for-loop to avoid closure allocation
    for (let i = 0; i < availableTags.length; i++) {
      if (availableTags[i].includes('2-Metabolic')) return availableTags[i]
    }
    return availableTags[0] || ''
  }, [xAxisTag, availableTags])
  const effectiveYAxisTag = useMemo(() => {
    if (yAxisTag !== null) return yAxisTag
    if (availableTags.length === 0) return ''
    // ⚡ Bolt Optimization: Replace O(N) Array.find() with O(N) classic for-loop to avoid closure allocation
    for (let i = 0; i < availableTags.length; i++) {
      if (availableTags[i].includes('3-Liver') || availableTags[i].includes('4-Lipid'))
        return availableTags[i]
    }
    return availableTags[1] || availableTags[0] || ''
  }, [yAxisTag, availableTags])

  const options = useMemo(() => {
    if (!data || data.length === 0 || !noteValues || noteValues.length === 0) return null

    // 1. Prepare matrix: we need numeric arrays for each valid timepoint
    // We only use timepoints where we have measurements for most markers
    const numMarkers = data.length
    const numTimepoints = data[0][1].length

    const timepoints = []

    // Only process a subset of markers (Metabolic vs Liver/Lipid) to avoid mixing disparate units
    const m1Indices: number[] = []
    const m2Indices: number[] = []

    for (let m = 0; m < numMarkers; m++) {
      const tags = data[m][3]?.tag
      if (!tags || !data[m][3]?.range) continue

      let hasX = false
      let hasY = false
      const tagsLen = tags.length
      for (let i = 0; i < tagsLen; i++) {
        if (effectiveXAxisTag && tags[i] === effectiveXAxisTag) hasX = true
        if (effectiveYAxisTag && tags[i] === effectiveYAxisTag) hasY = true
      }

      if (hasX) m1Indices.push(m)
      if (hasY) m2Indices.push(m)
    }

    // Fallback: If we don't have enough markers in tags, just use the first half vs second half of ranged markers
    const useTags =
      effectiveXAxisTag !== '' &&
      effectiveYAxisTag !== '' &&
      m1Indices.length > 0 &&
      m2Indices.length > 0
    // Bolt Optimization: Hoist fallback array calculations outside the inner loop to
    // eliminate redundant object allocations and garbage collection per timepoint.
    let g1: number[]
    let g2: number[]
    if (useTags) {
      g1 = m1Indices
      g2 = m2Indices
    } else {
      const rangedIndices: number[] = []
      for (let i = 0; i < numMarkers; i++) {
        if (data[i][3]?.range) rangedIndices.push(i)
      }
      const half = Math.floor(rangedIndices.length / 2)
      g1 = rangedIndices.slice(0, half)
      g2 = rangedIndices.slice(half)
    }

    for (let t = 0; t < numTimepoints; t++) {
      let m1Valid = 0
      let m1Optimal = 0
      let m2Valid = 0
      let m2Optimal = 0

      for (const m of g1) {
        const num = parseFiniteNumber(data[m][1][t])
        if (Number.isNaN(num)) continue

        m1Valid++
        // optimality[t] stores isNotOptimal (true when out of range)
        if (data[m][3]?.optimality?.[t] !== true) {
          m1Optimal++
        }
      }

      for (const m of g2) {
        const num = parseFiniteNumber(data[m][1][t])
        if (Number.isNaN(num)) continue

        m2Valid++
        // optimality[t] stores isNotOptimal (true when out of range)
        if (data[m][3]?.optimality?.[t] !== true) {
          m2Optimal++
        }
      }

      // We need at least one valid reading in both groups to place a point on a 2D scatter
      if (m1Valid > 0 && m2Valid > 0) {
        const m1Score = (m1Optimal / m1Valid) * 100
        const m2Score = (m2Optimal / m2Valid) * 100

        // Ensure we properly map notes depending on the type
        const rawNote: NoteRecord | undefined = noteValues[t]

        let supps = 'None'
        if (rawNote?.supps?.length) {
          supps = rawNote.supps.join(', ')
        }

        const date = rawNote?.date || ''

        // Push [x, y, label, date]
        timepoints.push([m1Score, m2Score, supps, date])
      }
    }

    if (timepoints.length < 3) return null

    const uniqueCoords = new Set<string>()
    for (let i = 0; i < timepoints.length; i++) {
      uniqueCoords.add(`${timepoints[i][0]}:${timepoints[i][1]}`)
    }
    if (uniqueCoords.size < 2) return null

    // We cluster into 3 phases based on supplement regimes (simplification)
    const clusterCount =
      uniqueCoords.size === 2 ? 2 : Math.min(3, timepoints.length - 1, uniqueCoords.size - 1)

    const dataset = [
      {
        source: timepoints,
      },
      {
        transform: {
          type: 'ecStat:clustering',
          config: {
            clusterCount: clusterCount,
            outputType: 'single',
            outputClusterIndexDimension: 4,
            dimensions: [0, 1],
          },
        },
      },
    ]

    const pieces = []
    for (let i = 0; i < clusterCount; i++) {
      pieces.push({
        value: i,
        label: `Phase ${i + 1}`,
        color: CHART_PALETTE[i % CHART_PALETTE.length],
      })
    }

    const formatTag = (tag: string) => tag.replace(/^\w-/, '')

    return {
      ...echartsOptions,
      dataset,
      visualMap: {
        type: 'piecewise',
        dimension: 4,
        pieces: pieces,
        orient: 'horizontal',
        bottom: 10,
        left: 'center',
        textStyle: { color: '#fff' },
      },
      xAxis: {
        ...echartsOptions.xAxis,
        scale: true,
        name: useTags ? `${formatTag(effectiveXAxisTag)} Optimality (%)` : 'Group 1 Optimality (%)',
      },
      yAxis: {
        ...echartsOptions.yAxis,
        scale: true,
        name: useTags ? `${formatTag(effectiveYAxisTag)} Optimality (%)` : 'Group 2 Optimality (%)',
      },
      series: [
        {
          type: 'scatter',
          datasetIndex: 1,
          symbolSize: 12,
          encode: {
            x: 0,
            y: 1,
            tooltip: [0, 1, 2, 3],
          },
        },
      ],
    }
  }, [data, noteValues, effectiveXAxisTag, effectiveYAxisTag])

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-50" onClose={onClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm" />
        </Transition.Child>

        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4 text-center">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <Dialog.Panel className="w-full max-w-4xl transform overflow-hidden rounded-2xl bg-[#111111] border border-[#3a3a3a] p-6 text-left align-middle shadow-xl transition-all">
                <div className="mb-4 flex justify-between items-center gap-4">
                  <Dialog.Title as="h3" className="text-lg font-medium leading-6 text-white">
                    Biological System Clustering
                  </Dialog.Title>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center text-gray-400 hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                    aria-label="Close dialog"
                    title="Close dialog"
                  >
                    <XMarkIcon className="h-6 w-6" aria-hidden="true" />
                  </button>
                </div>

                <div className="mt-2 text-gray-400 mb-4 text-sm">
                  This chart plots the Optimality Index (percentage of markers in the optimal range)
                  for two biological systems against each other. The statistical clustering
                  algorithm groups distinct historical phases based on these system balances.
                </div>

                {availableTags.length > 0 && (
                  <div className="flex gap-4 mb-6 bg-[#1a1a1a] p-3 rounded-lg border border-[#3a3a3a]">
                    <div className="flex flex-col gap-1 w-1/2">
                      <label
                        htmlFor="x-axis-group"
                        className="text-xs font-semibold text-gray-400 uppercase tracking-wider"
                      >
                        X-Axis Group
                      </label>
                      <select
                        id="x-axis-group"
                        value={effectiveXAxisTag}
                        onChange={(e) => setXAxisTag(e.target.value)}
                        className="bg-[#111111] text-white border border-[#3a3a3a] rounded p-2 text-sm focus:outline-none focus:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
                      >
                        {availableTags.map((t) => (
                          <option key={t} value={t}>
                            {t.replace(/^\w-/, '')}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col gap-1 w-1/2">
                      <label
                        htmlFor="y-axis-group"
                        className="text-xs font-semibold text-gray-400 uppercase tracking-wider"
                      >
                        Y-Axis Group
                      </label>
                      <select
                        id="y-axis-group"
                        value={effectiveYAxisTag}
                        onChange={(e) => setYAxisTag(e.target.value)}
                        className="bg-[#111111] text-white border border-[#3a3a3a] rounded p-2 text-sm focus:outline-none focus:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
                      >
                        {availableTags.map((t) => (
                          <option key={t} value={t}>
                            {t.replace(/^\w-/, '')}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="w-full relative">
                  {!options ? (
                    <div
                      className="h-[400px] flex items-center justify-center text-gray-400 italic"
                      role="status"
                      aria-live="polite"
                    >
                      Insufficient data to perform clustering.
                    </div>
                  ) : (
                    <div
                      role="img"
                      aria-label="Biological system optimality phase clustering scatter plot"
                    >
                      <ReactECharts
                        option={options}
                        style={echartsOptions.style}
                        notMerge={true}
                        theme="dark"
                      />
                    </div>
                  )}
                </div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  )
})

export default SystemClustering
