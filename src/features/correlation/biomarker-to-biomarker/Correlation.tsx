import React from 'react'
import { useAtomValue } from 'jotai'
import { dataMapAtom, nonInferredDataAtom } from '../../../atom/dataAtom'
import {
  correlationAdjustmentAtom,
  correlationAlphaAtom,
  correlationAlternativeAtom,
  correlationMethodAtom,
  effectiveCorrelationRangeAtom,
} from '../../../atom/correlationAtom'
import { adjustPValuesBH, calculatePearson, calculateSpearman } from '../../../processors/stats'
import {
  extractPairedFromParsed,
  filterCorrelationEligible,
  parseBiomarkerNumericSeries,
} from '../../../processors/correlationHelpers'
import { CorrelationProps } from '../types'
import { escapeTsvCell } from '../../../utils/escapeTsv'
import { formatCoeff, formatPValue } from '../../../utils/format'
import { useCopyToClipboard } from '../../../hooks/useCopyToClipboard'
import CopyButton from '../../../components/ui/CopyButton'
import Drawer from '../../../components/ui/Drawer'
import { ErrorBoundary } from '../../../components/ui/ErrorBoundary'
import { Spinner } from '../../../components/ui/Spinner'
import CorrelationSettings from '../CorrelationSettings'
import FocusedCorrelationChart from './FocusedCorrelationChart'

const CorrelationVolcanoPlot = React.lazy(() => import('./CorrelationVolcanoPlot'))
const KeystoneCentralityScatter = React.lazy(() => import('./KeystoneCentralityScatter'))
const DirectionalCorrelationScatter = React.lazy(() => import('./DirectionalCorrelationScatter'))
const CorrelationPolarScatter = React.lazy(() => import('./CorrelationPolarScatter'))
const LocalCorrelationBrushLine = React.lazy(() => import('./LocalCorrelationBrushLine'))

type CorrelationTab =
  | 'chart'
  | 'significance'
  | 'table'
  | 'prioritization'
  | 'time-window'
  | 'directional'
  | 'directional-polar'

const TAB_LABELS: Record<CorrelationTab, string> = {
  chart: 'Chart View',
  significance: 'Significance View',
  table: 'Table View',
  directional: 'Directional Profile',
  prioritization: 'Prioritization View',
  'time-window': 'Time-Window Analysis',
  'directional-polar': 'Directional Polar View',
}

export default React.memo(({ target, onClose }: CorrelationProps) => {
  const [renderedTarget, setRenderedTarget] = React.useState<string | null>(target)
  if (target && target !== renderedTarget) {
    setRenderedTarget(target)
  }
  const activeTarget = target ?? renderedTarget

  const data = useAtomValue(nonInferredDataAtom)
  const dataMap = useAtomValue(dataMapAtom)
  const alpha = useAtomValue(correlationAlphaAtom)
  const alternative = useAtomValue(correlationAlternativeAtom)
  const method = useAtomValue(correlationMethodAtom)
  const adjustment = useAtomValue(correlationAdjustmentAtom)
  const { startIndex, endIndex } = useAtomValue(effectiveCorrelationRangeAtom)
  const isFdr = adjustment === 'fdr'
  const pLabel = isFdr ? 'Q-Value (FDR)' : 'P-Value'

  const copyKey = activeTarget
    ? `${activeTarget}\0${method}\0${alpha}\0${alternative}\0${adjustment}\0${startIndex}\0${endIndex}`
    : ''
  const {
    isCopied,
    copyError,
    copy,
    reset: resetCopy,
  } = useCopyToClipboard({
    key: copyKey,
    failureMessage: 'Failed to copy correlation table to clipboard.',
  })

  const [tabState, setTabState] = React.useState<{
    target: string | null
    tab: CorrelationTab
  }>({
    target: null,
    tab: 'chart',
  })
  const rawActiveTab: CorrelationTab = tabState.target === activeTarget ? tabState.tab : 'chart'
  const activeTab: CorrelationTab =
    alternative === 'two-sided' &&
    (rawActiveTab === 'directional' || rawActiveTab === 'directional-polar')
      ? 'chart'
      : rawActiveTab
  const setActiveTab = React.useCallback(
    (tab: CorrelationTab) => setTabState({ target: activeTarget ?? null, tab }),
    [activeTarget],
  )
  const tabRefs = React.useRef<Record<string, HTMLButtonElement | null>>({})
  const visibleTabs = React.useMemo<CorrelationTab[]>(
    () =>
      alternative !== 'two-sided'
        ? [
            'chart',
            'significance',
            'table',
            'directional',
            'prioritization',
            'time-window',
            'directional-polar',
          ]
        : ['chart', 'significance', 'table', 'prioritization', 'time-window'],
    [alternative],
  )

  const handleTabKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, currentTab: CorrelationTab) => {
      const idx = visibleTabs.indexOf(currentTab)
      if (idx === -1) return
      let nextIdx = -1
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % visibleTabs.length
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + visibleTabs.length) % visibleTabs.length
      else if (e.key === 'Home') nextIdx = 0
      else if (e.key === 'End') nextIdx = visibleTabs.length - 1
      if (nextIdx !== -1) {
        e.preventDefault()
        const nextTab = visibleTabs[nextIdx]
        setActiveTab(nextTab)
        tabRefs.current[nextTab]?.focus()
      }
    },
    [visibleTabs, setActiveTab],
  )

  const entries = React.useMemo(() => {
    if (!Array.isArray(data) || !activeTarget) {
      return
    }

    const sourceEntry = dataMap.get(activeTarget)
    if (!sourceEntry) return

    const parsedSource = parseBiomarkerNumericSeries(sourceEntry)
    const sourceRangeEnd = Math.min(parsedSource.validMask.length - 1, endIndex)
    let sourceValidCount = 0
    for (let i = startIndex; i <= sourceRangeEnd; i++) {
      sourceValidCount += parsedSource.validMask[i]
    }
    if (sourceValidCount < 4) return []

    // alpha only filters significantEntries; pass fixed 0.05 here so changing alpha does not recompute correlations.
    const options = { alpha: 0.05, alternative }
    const maxLen = parsedSource.values.length
    const x = new Float64Array(maxLen)
    const y = new Float64Array(maxLen)
    const results: [string, number, number, number][] = []

    const eligible = filterCorrelationEligible(data)
    for (let i = 0; i < eligible.length; i++) {
      const item = eligible[i]
      if (item[0] === activeTarget) continue
      const parsedTarget = parseBiomarkerNumericSeries(item)
      const count = extractPairedFromParsed(parsedSource, parsedTarget, x, y, startIndex, endIndex)
      if (count < 4) continue

      let xMin = Infinity
      let xMax = -Infinity
      let yMin = Infinity
      let yMax = -Infinity
      for (let k = 0; k < count; k++) {
        const vx = x[k]
        const vy = y[k]
        if (vx < xMin) xMin = vx
        if (vx > xMax) xMax = vx
        if (vy < yMin) yMin = vy
        if (vy > yMax) yMax = vy
      }
      if (!(xMax > xMin && yMax > yMin)) continue

      const xSlice = x.subarray(0, count)
      const ySlice = y.subarray(0, count)
      const result =
        method === 'pearson'
          ? calculatePearson(xSlice, ySlice, options)
          : calculateSpearman(xSlice, ySlice, options)
      results.push([item[0], result.statistic, result.pValue, result.pcorr])
    }

    results.sort(
      (a, b) => a[2] - b[2] || Math.abs(b[3]) - Math.abs(a[3]) || a[0].localeCompare(b[0]),
    )
    return results
  }, [data, dataMap, activeTarget, alternative, method, startIndex, endIndex])

  // With FDR on, the p-value slot of each entry is replaced by its Benjamini-Hochberg q-value
  // (family = every biomarker tested against the target), so all downstream charts, the table
  // and the alpha filter work on adjusted values without further changes.
  const adjustedEntries = React.useMemo(() => {
    if (!entries || !isFdr) return entries
    const rawP = new Float64Array(entries.length)
    for (let i = 0; i < entries.length; i++) rawP[i] = entries[i][2]
    const qValues = adjustPValuesBH(rawP)
    return entries.map((entry, i): [string, number, number, number] => [
      entry[0],
      entry[1],
      qValues[i],
      entry[3],
    ])
  }, [entries, isFdr])

  const significantEntries = React.useMemo(() => {
    if (!adjustedEntries) return []
    const result: [string, number, number, number][] = []
    for (let i = 0; i < adjustedEntries.length; i++) {
      if (adjustedEntries[i][2] <= alpha) {
        result.push(adjustedEntries[i])
      }
    }
    return result
  }, [adjustedEntries, alpha])

  const directionalCorrelations = React.useMemo(() => {
    const mapped: [string, number, number][] = []
    for (let i = 0; i < significantEntries.length; i++) {
      const e = significantEntries[i]
      mapped.push([e[0], e[2], e[3]])
    }
    return mapped
  }, [significantEntries])

  const topCorrelate = entries?.[0]?.[0]

  const tabFallback = (
    <div
      className="flex h-64 items-center justify-center gap-2 text-sm text-gray-400"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <Spinner />
      <span>Loading chart...</span>
    </div>
  )

  return (
    <Drawer
      open={!!target}
      onClose={onClose}
      title={
        <>
          Correlation Analysis: <span className="text-blue-400">{activeTarget}</span>
        </>
      }
      titleText={`Correlation Analysis: ${activeTarget ?? ''}`}
      panelClassName="w-screen max-w-3xl bg-[#222222] border-l border-gray-700 text-dark-text flex flex-col"
      headerClassName="px-4 py-6 sm:px-6 flex items-center justify-between gap-3 shrink-0"
      headerActions={
        significantEntries.length > 0 ? (
          <CopyButton
            isCopied={isCopied}
            liveMessage="Correlation table copied to clipboard"
            title="Copy analysis to clipboard"
            ariaLabel="Copy analysis to clipboard"
            onClick={() =>
              copy(() => {
                const header = `Biomarker\t${pLabel}\tCoeff\n`
                const rows = significantEntries
                  .map(
                    (entry) =>
                      `${escapeTsvCell(entry[0])}\t${formatPValue(entry[2], 6)}\t${formatCoeff(entry[3], 4, { signed: true })}`,
                  )
                  .join('\n')
                return header + rows
              })
            }
          />
        ) : undefined
      }
      afterLeave={() => {
        setRenderedTarget(null)
        resetCopy()
      }}
    >
      <div className="relative flex-1 overflow-y-auto px-4 sm:px-6 pb-6">
        {copyError && (
          <div
            className="mb-3 p-2 rounded border border-red-700 bg-red-900/30 text-xs text-red-300"
            role="alert"
          >
            {copyError}
          </div>
        )}

        <CorrelationSettings
          idPrefix="corr"
          onAlternativeChange={(nextAlt) => {
            if (
              nextAlt === 'two-sided' &&
              (activeTab === 'directional' || activeTab === 'directional-polar')
            ) {
              setActiveTab('chart')
            }
          }}
        />

        <div
          role="tablist"
          aria-label="Correlation analysis views"
          className="flex flex-wrap gap-1 rounded-xl bg-gray-800/50 p-1 mb-4"
        >
          {visibleTabs.map((tab) => (
            <button
              key={tab}
              ref={(el) => {
                tabRefs.current[tab] = el
              }}
              id={`corr-tab-${tab}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              aria-controls={`corr-tabpanel-${tab}`}
              tabIndex={activeTab === tab ? 0 : -1}
              onKeyDown={(e) => handleTabKeyDown(e, tab)}
              className={`flex-1 min-w-[110px] rounded-lg py-2 px-2 text-sm font-medium leading-5 border-b-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors ${
                activeTab === tab
                  ? 'bg-blue-600/80 border-blue-300 text-white shadow'
                  : 'border-transparent text-gray-300 hover:bg-white/10 hover:text-white'
              }`}
              onClick={() => setActiveTab(tab)}
            >
              {TAB_LABELS[tab]}
            </button>
          ))}
        </div>

        <div
          id={`corr-tabpanel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`corr-tab-${activeTab}`}
          tabIndex={0}
          className="focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
        >
          <ErrorBoundary variant="inline">
            <React.Suspense fallback={tabFallback}>
              {activeTab === 'directional' && alternative !== 'two-sided' && activeTarget && (
                <div className="mb-8">
                  <DirectionalCorrelationScatter
                    target={activeTarget}
                    correlations={directionalCorrelations}
                    alternative={alternative}
                  />
                </div>
              )}

              {activeTab === 'directional-polar' && alternative !== 'two-sided' && activeTarget && (
                <div className="mb-8">
                  <CorrelationPolarScatter
                    target={activeTarget}
                    correlations={directionalCorrelations}
                    alpha={alpha}
                    adjusted={isFdr}
                  />
                </div>
              )}

              {activeTab === 'chart' && (
                <div className="mb-8">
                  {significantEntries.length > 0 ? (
                    <FocusedCorrelationChart
                      correlations={significantEntries}
                      alpha={alpha}
                      adjusted={isFdr}
                    />
                  ) : (
                    <div
                      className="flex h-64 items-center justify-center rounded-lg border border-gray-700 bg-dark-bg p-4 text-gray-400"
                      role="status"
                      aria-live="polite"
                    >
                      No significant correlations found for the selected criteria.
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'significance' && (
                <div className="mb-8">
                  {adjustedEntries && adjustedEntries.length > 0 ? (
                    <CorrelationVolcanoPlot
                      correlations={adjustedEntries}
                      alpha={alpha}
                      adjusted={isFdr}
                    />
                  ) : (
                    <div
                      className="flex h-64 items-center justify-center rounded-lg border border-gray-700 bg-dark-bg p-4 text-gray-400"
                      role="status"
                      aria-live="polite"
                    >
                      Not enough overlapping data points to plot correlations.
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'prioritization' && activeTarget && (
                <div className="mb-8">
                  <KeystoneCentralityScatter target={activeTarget} />
                </div>
              )}

              {activeTab === 'time-window' && activeTarget && (
                <div className="mb-8">
                  <LocalCorrelationBrushLine
                    key={activeTarget}
                    target={activeTarget}
                    defaultSecondary={topCorrelate}
                  />
                </div>
              )}

              {activeTab === 'table' && (
                <div className="overflow-x-auto mb-8">
                  <table
                    className="min-w-full"
                    aria-label={`${method === 'pearson' ? 'Pearson' : 'Spearman'} correlations for ${activeTarget ?? 'selected biomarker'}`}
                  >
                    <thead>
                      <tr className="border-b border-gray-800">
                        <th
                          scope="col"
                          className="text-left text-xs text-gray-400 uppercase tracking-wider font-semibold py-2 px-2"
                        >
                          Biomarker
                        </th>
                        <th
                          scope="col"
                          className="text-right text-xs text-gray-400 uppercase tracking-wider font-semibold py-2 px-2 w-24"
                        >
                          {pLabel}
                        </th>
                        <th
                          scope="col"
                          className="text-right text-xs text-gray-400 uppercase tracking-wider font-semibold py-2 px-2 w-20"
                        >
                          Coeff
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-800">
                      {significantEntries.length > 0 ? (
                        significantEntries.map((entry) => (
                          <tr key={entry[0]} className="hover:bg-white/5 transition-colors">
                            <td
                              className="py-2 px-2 text-sm text-gray-200 truncate max-w-[200px]"
                              title={entry[0]}
                            >
                              {entry[0]}
                            </td>
                            <td
                              className={`py-2 px-2 text-right font-mono text-xs whitespace-nowrap ${entry[2] < 0.001 ? 'text-green-400' : 'text-gray-400'}`}
                            >
                              {formatPValue(entry[2], 6)}
                            </td>
                            <td
                              className={`py-2 px-2 text-right font-mono text-xs whitespace-nowrap ${Math.abs(entry[3]) > 0.7 ? 'text-blue-400 font-bold' : 'text-gray-400'}`}
                            >
                              {formatCoeff(entry[3], 4, { signed: true })}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td
                            colSpan={3}
                            className="py-12 text-center text-sm text-gray-400 border border-dashed border-gray-700 rounded bg-white/5"
                            role="status"
                            aria-live="polite"
                          >
                            No significant correlations found.
                            <br />
                            <span className="text-xs mt-2 block text-gray-400">
                              Try increasing the Alpha threshold or changing the hypothesis.
                            </span>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </React.Suspense>
          </ErrorBoundary>
        </div>
      </div>
    </Drawer>
  )
})
