import { Fragment, memo, useMemo, useState, type CSSProperties } from 'react'
import { Dialog, Transition } from '@headlessui/react'
import { XMarkIcon } from '@heroicons/react/24/outline'
import type { EChartsOption } from 'echarts'
import { useAtomValue } from 'jotai'
import { notesAtom, nonInferredDataAtom } from '../../atom/dataAtom'
import { CHART_PALETTE } from '../../config/chartPalette'
import { DARK_TOOLTIP_STYLE, SAVE_AS_IMAGE_TOOLBOX } from '../../config/echarts'
import { formattedLabels, labels } from '../../data'
import { parseFiniteNumber } from '../../processors/stats'
import type { NoteRecord } from '../../types/notes'
import { escapeHtml } from '../../utils/escapeHtml'
import { stripTagPrefix } from '../../utils/format'
import EChart from '../../components/charts/EChart'
import { deterministicKMeans } from './kMeans'

interface SystemClusteringProps {
  isOpen: boolean
  onClose: () => void
}

const MAX_TOOLTIP_SUPPS = 12

const echartsOptions: EChartsOption & { style: CSSProperties } = {
  style: { height: '100%', width: '100%' },
  backgroundColor: 'transparent',
  color: CHART_PALETTE,
  toolbox: SAVE_AS_IMAGE_TOOLBOX,
  tooltip: {
    position: 'top',
    confine: true,
    extraCssText: 'white-space: normal; max-width: 320px; word-break: break-word;',
    ...DARK_TOOLTIP_STYLE,
    formatter: (params: unknown) => {
      const p = params as { seriesType?: string; value?: unknown; name?: string }
      if (p?.seriesType === 'scatter') {
        if (!Array.isArray(p.value)) return ''
        const [xVal, yVal, suppsVal, dateVal] = p.value

        const val1 = typeof xVal === 'number' && Number.isFinite(xVal) ? `${xVal.toFixed(0)}%` : '-'
        const val2 = typeof yVal === 'number' && Number.isFinite(yVal) ? `${yVal.toFixed(0)}%` : '-'

        const supps = escapeHtml(suppsVal || 'None')
        const date = escapeHtml(dateVal || '')

        return `<strong>${date}</strong><br/>Supplements: <strong>${supps}</strong><br/>X Optimality: ${val1}<br/>Y Optimality: ${val2}`
      }
      return escapeHtml(p?.name || '')
    },
  },
  grid: {
    top: 32,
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
    nameLocation: 'middle',
    nameRotate: 90,
    nameGap: 45,
    scale: true,
    splitLine: { lineStyle: { color: '#333' } },
  },
  dataset: [],
  series: [],
}

const SystemClustering = memo(({ isOpen, onClose }: SystemClusteringProps) => {
  const data = useAtomValue(nonInferredDataAtom)
  const notes = useAtomValue(notesAtom)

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
    if (xAxisTag !== null && availableTags.includes(xAxisTag)) return xAxisTag
    if (availableTags.length === 0) return ''
    for (let i = 0; i < availableTags.length; i++) {
      if (availableTags[i].includes('2-Metabolic')) return availableTags[i]
    }
    return availableTags[0] || ''
  }, [xAxisTag, availableTags])
  const effectiveYAxisTag = useMemo(() => {
    if (yAxisTag !== null && availableTags.includes(yAxisTag)) return yAxisTag
    if (availableTags.length === 0) return ''
    for (let i = 0; i < availableTags.length; i++) {
      if (availableTags[i].includes('3-Liver') || availableTags[i].includes('4-Lipid'))
        return availableTags[i]
    }
    return availableTags[1] || availableTags[0] || ''
  }, [yAxisTag, availableTags])

  const options = useMemo(() => {
    if (!data || data.length === 0 || !notes) return null

    const numMarkers = data.length
    const numTimepoints = Math.min(data[0][1].length, labels.length)

    const timepoints: [number, number, string, string][] = []
    const coords: [number, number][] = []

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

    const useTags =
      effectiveXAxisTag !== '' &&
      effectiveYAxisTag !== '' &&
      m1Indices.length > 0 &&
      m2Indices.length > 0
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
        if (data[m][3]?.inferredIndices?.[t]) continue
        const num = parseFiniteNumber(data[m][1][t])
        if (Number.isNaN(num)) continue

        m1Valid++
        if (data[m][3]?.optimality?.[t] !== true) {
          m1Optimal++
        }
      }

      for (const m of g2) {
        if (data[m][3]?.inferredIndices?.[t]) continue
        const num = parseFiniteNumber(data[m][1][t])
        if (Number.isNaN(num)) continue

        m2Valid++
        if (data[m][3]?.optimality?.[t] !== true) {
          m2Optimal++
        }
      }

      if (m1Valid > 0 && m2Valid > 0) {
        const m1Score = (m1Optimal / m1Valid) * 100
        const m2Score = (m2Optimal / m2Valid) * 100

        const rawNote: NoteRecord | undefined = notes[labels[t]]
        let supps = 'None'
        if (rawNote?.supps?.length) {
          supps =
            rawNote.supps.length > MAX_TOOLTIP_SUPPS
              ? `${rawNote.supps.slice(0, MAX_TOOLTIP_SUPPS).join(', ')} +${rawNote.supps.length - MAX_TOOLTIP_SUPPS} more`
              : rawNote.supps.join(', ')
        }

        const date = formattedLabels[t] || rawNote?.date || labels[t] || ''
        timepoints.push([m1Score, m2Score, supps, date])
        coords.push([m1Score, m2Score])
      }
    }

    if (timepoints.length < 3) return null

    const uniqueCoords = new Set<string>()
    for (let i = 0; i < timepoints.length; i++) {
      uniqueCoords.add(`${timepoints[i][0]}:${timepoints[i][1]}`)
    }
    if (uniqueCoords.size < 2) return null

    const targetClusters =
      uniqueCoords.size === 2 ? 2 : Math.min(3, timepoints.length - 1, uniqueCoords.size - 1)
    const assignments = deterministicKMeans(coords, targetClusters)
    const assignedSet = new Set(assignments)
    const clusteredRows = timepoints.map((row, idx) => [...row, assignments[idx]])

    const pieces = [...assignedSet]
      .sort((a, b) => a - b)
      .map((clusterId) => ({
        value: clusterId,
        label: `Phase ${clusterId + 1}`,
        color: CHART_PALETTE[clusterId % CHART_PALETTE.length],
      }))

    const xSystemLabel = useTags ? stripTagPrefix(effectiveXAxisTag) : 'Group 1'
    const ySystemLabel = useTags ? stripTagPrefix(effectiveYAxisTag) : 'Group 2'
    const xTooltipLabel = escapeHtml(xSystemLabel)
    const yTooltipLabel = escapeHtml(ySystemLabel)

    return {
      ...echartsOptions,
      tooltip: {
        ...echartsOptions.tooltip,
        formatter: (params: any) => {
          if (params?.seriesType === 'scatter') {
            if (!Array.isArray(params.value)) return ''
            const [xVal, yVal, suppsVal, dateVal, clusterId] = params.value
            const val1 =
              typeof xVal === 'number' && Number.isFinite(xVal) ? `${xVal.toFixed(0)}%` : '-'
            const val2 =
              typeof yVal === 'number' && Number.isFinite(yVal) ? `${yVal.toFixed(0)}%` : '-'
            const supps = escapeHtml(suppsVal || 'None')
            const date = escapeHtml(dateVal || '')
            const phaseLabel =
              typeof clusterId === 'number' && Number.isFinite(clusterId)
                ? ` (Phase ${clusterId + 1})`
                : ''
            return `<strong>${date}</strong>${phaseLabel}<br/>Supplements: <strong>${supps}</strong><br/>${xTooltipLabel} Optimality: ${val1}<br/>${yTooltipLabel} Optimality: ${val2}`
          }
          return escapeHtml(params?.name || '')
        },
      },
      dataset: [{ source: clusteredRows }],
      visualMap: {
        type: 'piecewise',
        dimension: 4,
        pieces,
        orient: 'horizontal',
        bottom: 10,
        left: 'center',
        textStyle: { color: '#fff' },
      },
      xAxis: {
        ...echartsOptions.xAxis,
        scale: true,
        name: `${xSystemLabel} Optimality (%)`,
      },
      yAxis: {
        ...echartsOptions.yAxis,
        scale: true,
        name: `${ySystemLabel} Optimality (%)`,
      },
      series: [
        {
          type: 'scatter',
          datasetIndex: 0,
          symbolSize: 12,
          emphasis: {
            focus: 'series',
          },
          itemStyle: {
            borderColor: '#ffffff',
            borderWidth: 1,
          },
        },
      ],
    }
  }, [data, notes, effectiveXAxisTag, effectiveYAxisTag])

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
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" />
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
              <Dialog.Panel className="pointer-events-auto w-full max-w-4xl transform overflow-hidden rounded-2xl bg-[#111111] border border-[#3a3a3a] p-6 text-left align-middle shadow-xl transition-all">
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
                  for two biological systems against each other. The deterministic clustering
                  algorithm groups distinct historical phases based on these system balances.
                </div>

                {availableTags.length > 0 && (
                  <div className="flex flex-col sm:flex-row gap-4 mb-6 bg-[#1a1a1a] p-3 rounded-lg border border-[#3a3a3a]">
                    <div className="flex flex-col gap-1 w-full sm:w-1/2">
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
                    <div className="flex flex-col gap-1 w-full sm:w-1/2">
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
                      className="h-[360px] sm:h-[420px] flex items-center justify-center text-gray-400 italic"
                      role="status"
                      aria-live="polite"
                    >
                      Insufficient data to perform clustering.
                    </div>
                  ) : (
                    <div
                      className="h-[360px] sm:h-[520px] w-full"
                      role="img"
                      aria-label="Biological system optimality phase clustering scatter plot"
                    >
                      <EChart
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
