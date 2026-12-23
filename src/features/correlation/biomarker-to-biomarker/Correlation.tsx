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
import { formattedLabels } from '../../../data'
import {
  computeEraAwarePairCorrelation,
  type EraAwarePairResult,
} from '../../../processors/eraCorrelation'
import { adjustPValuesBH } from '../../../processors/stats'
import { filterCorrelationEligible } from '../../../processors/correlationHelpers'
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

  const detailedEntries = React.useMemo(() => {
    if (!Array.isArray(data) || !activeTarget) {
      return
    }

    const sourceEntry = dataMap.get(activeTarget)
    if (!sourceEntry) return

    // alpha only filters significantEntries; pass fixed 0.05 here so changing alpha does not recompute correlations.
    const results: EraAwarePairResult[] = []
    const eligible = filterCorrelationEligible(data)

    for (let i = 0; i < eligible.length; i++) {
      const item = eligible[i]
      if (item[0] === activeTarget) continue
      const pairRes = computeEraAwarePairCorrelation(
        activeTarget,
        sourceEntry[1],
        item[0],
        item[1],
        formattedLabels,
        {
          method,
          alternative,
          alpha: 0.05,
          minSamples: 6,
          startIndex,
          endIndex,
          inferredIndicesA: sourceEntry[3]?.inferredIndices,
          inferredIndicesB: item[3]?.inferredIndices,
        },
      )
      if (pairRes) {
        results.push(pairRes)
      }
    }

    if (results.length > 0) {
      const rawP = new Float64Array(results.length)
      for (let i = 0; i < results.length; i++) rawP[i] = results[i].adjusted.pValue
      const qValues = adjustPValuesBH(rawP)
      for (let i = 0; i < results.length; i++) {
        results[i].qValue = qValues[i]
      }
    }

    results.sort(
      (a, b) =>
        (isFdr ? a.qValue - b.qValue : a.adjusted.pValue - b.adjusted.pValue) ||
        a.adjusted.pValue - b.adjusted.pValue ||
        Math.abs(b.adjusted.r) - Math.abs(a.adjusted.r) ||
        a.b.localeCompare(b.b),
    )
    return results
  }, [data, dataMap, activeTarget, alternative, method, startIndex, endIndex, isFdr])

  const significantDetailed = React.useMemo(() => {
    if (!detailedEntries) return []
    return detailedEntries.filter(
      (entry) => (isFdr ? entry.qValue : entry.adjusted.pValue) <= alpha,
    )
  }, [detailedEntries, alpha, isFdr])

  // Tuple projection consumed by existing chart tabs: [name, statistic, pOrQ, coeff]
  const adjustedEntries = React.useMemo(
    () =>
      detailedEntries?.map((entry): [string, number, number, number] => [
        entry.b,
        entry.adjusted.statistic,
        isFdr ? entry.qValue : entry.adjusted.pValue,
        entry.adjusted.r,
      ]),
    [detailedEntries, isFdr],
  )

  const significantEntries = React.useMemo(
    () =>
      significantDetailed.map((entry): [string, number, number, number] => [
        entry.b,
        entry.adjusted.statistic,
        isFdr ? entry.qValue : entry.adjusted.pValue,
        entry.adjusted.r,
      ]),
    [significantDetailed, isFdr],
  )

  const directionalCorrelations = React.useMemo(
    () => significantEntries.map((e): [string, number, number] => [e[0], e[2], e[3]]),
    [significantEntries],
  )

  const topCorrelate = detailedEntries?.[0]?.b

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
                const header = `Biomarker\tMethod\tn\tr\tp-value\tq (FDR)\tFlags\n`
                const rows = significantDetailed
                  .map((entry) => {
                    const flags: string[] = []
                    if (entry.rawScaleBlocked) flags.push('Scale blocked')
                    if (entry.confoundedByEraShift) flags.push('Era shift')
                    if (entry.timeTrendConfounded) flags.push('Time trend')
                    else if (entry.pooledTimeTrendConfounded) flags.push('Time trend (pooled)')
                    return [
                      escapeTsvCell(entry.b),
                      escapeTsvCell(entry.eraSummary),
                      String(entry.adjusted.n),
                      formatCoeff(entry.adjusted.r, 4, { signed: true }),
                      formatPValue(entry.adjusted.pValue, 6),
                      formatPValue(entry.qValue, 6),
                      escapeTsvCell(flags.join(', ') || '-'),
                    ].join('\t')
                  })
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
                    aria-label={`${method === 'pearson' ? 'Pearson' : 'Spearman'} era-aware correlations for ${activeTarget ?? 'selected biomarker'}`}
                  >
                    <caption className="sr-only">
                      Era-aware {method === 'pearson' ? 'Pearson' : 'Spearman'} correlations for{' '}
                      {activeTarget ?? 'selected biomarker'} (within-era standardized residuals for
                      multi-era pairs, BH-FDR adjusted)
                    </caption>
                    <thead>
                      <tr className="border-b border-gray-800">
                        <th
                          scope="col"
                          className="text-left text-xs text-gray-300 uppercase tracking-wider font-semibold py-2 px-2"
                        >
                          Biomarker
                        </th>
                        <th
                          scope="col"
                          className="text-left text-xs text-gray-300 uppercase tracking-wider font-semibold py-2 px-2 whitespace-nowrap"
                        >
                          Method
                        </th>
                        <th
                          scope="col"
                          className="text-right text-xs text-gray-300 uppercase tracking-wider font-semibold py-2 px-2 w-12"
                        >
                          n
                        </th>
                        <th
                          scope="col"
                          className="text-right text-xs text-gray-300 uppercase tracking-wider font-semibold py-2 px-2 w-20"
                        >
                          r
                        </th>
                        <th
                          scope="col"
                          className="text-right text-xs text-gray-300 uppercase tracking-wider font-semibold py-2 px-2 w-24"
                        >
                          p
                        </th>
                        <th
                          scope="col"
                          className="text-right text-xs text-gray-300 uppercase tracking-wider font-semibold py-2 px-2 w-24"
                        >
                          q (FDR)
                        </th>
                        <th
                          scope="col"
                          className="text-left text-xs text-gray-300 uppercase tracking-wider font-semibold py-2 px-2"
                        >
                          Flags
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-800">
                      {significantDetailed.length > 0 ? (
                        significantDetailed.map((entry) => {
                          const rawHint =
                            entry.rawPooled !== null
                              ? `Raw pooled r=${formatCoeff(entry.rawPooled.r, 3, { signed: true })} (n=${entry.rawPooled.n})`
                              : 'Raw pooled blocked (incompatible scale across eras)'
                          const strataHint =
                            entry.strata.length > 0
                              ? entry.strata
                                  .map(
                                    (s) =>
                                      `${s.epochId}: r=${formatCoeff(s.r, 3, { signed: true })} (n=${s.n})`,
                                  )
                                  .join(' • ')
                              : ''
                          const tooltipText = [rawHint, strataHint].filter(Boolean).join(' | ')
                          return (
                            <tr key={entry.b} className="hover:bg-white/5 transition-colors">
                              <td
                                className="py-2 px-2 text-sm text-gray-200 truncate max-w-[160px]"
                                title={entry.b}
                              >
                                {entry.b}
                              </td>
                              <td
                                className="py-2 px-2 text-xs text-gray-300 whitespace-nowrap"
                                title={tooltipText}
                              >
                                {entry.isMultiEra ? 'Era-adj' : entry.eraSummary}
                              </td>
                              <td className="py-2 px-2 text-right font-mono text-xs text-gray-300 whitespace-nowrap">
                                {entry.adjusted.n}
                              </td>
                              <td
                                className={`py-2 px-2 text-right font-mono text-xs whitespace-nowrap ${Math.abs(entry.adjusted.r) > 0.7 ? 'text-blue-400 font-bold' : 'text-gray-300'}`}
                              >
                                {formatCoeff(entry.adjusted.r, 4, { signed: true })}
                              </td>
                              <td
                                className={`py-2 px-2 text-right font-mono text-xs whitespace-nowrap ${entry.adjusted.pValue < 0.001 ? 'text-green-400' : 'text-gray-300'}`}
                              >
                                {formatPValue(entry.adjusted.pValue, 6)}
                              </td>
                              <td
                                className={`py-2 px-2 text-right font-mono text-xs whitespace-nowrap ${entry.qValue < 0.001 ? 'text-green-400' : 'text-gray-300'}`}
                              >
                                {formatPValue(entry.qValue, 6)}
                              </td>
                              <td className="py-2 px-2 text-xs">
                                <div className="flex flex-wrap gap-1">
                                  {entry.rawScaleBlocked && (
                                    <span
                                      className="inline-flex items-center rounded bg-red-900/60 border border-red-600/70 px-1.5 py-0.5 text-[11px] text-red-200 whitespace-nowrap"
                                      title="Incompatible raw scale across CBC analyzer eras; raw pooled correlation is blocked."
                                    >
                                      Scale blocked
                                    </span>
                                  )}
                                  {entry.confoundedByEraShift && (
                                    <span
                                      className="inline-flex items-center rounded bg-amber-900/60 border border-amber-500/70 px-1.5 py-0.5 text-[11px] text-amber-200 whitespace-nowrap"
                                      title={tooltipText}
                                    >
                                      Era shift
                                    </span>
                                  )}
                                  {entry.timeTrendConfounded && (
                                    <span
                                      className="inline-flex items-center rounded bg-sky-900/60 border border-sky-500/70 px-1.5 py-0.5 text-[11px] text-sky-200 whitespace-nowrap"
                                      title={`Both biomarkers correlate strongly with time within era (r_t=${formatCoeff(entry.rTimeX, 2, { signed: true })}, ${formatCoeff(entry.rTimeY, 2, { signed: true })}).`}
                                    >
                                      Time trend
                                    </span>
                                  )}
                                  {!entry.timeTrendConfounded &&
                                    entry.pooledTimeTrendConfounded && (
                                      <span
                                        className="inline-flex items-center rounded bg-sky-900/50 border border-sky-600/70 px-1.5 py-0.5 text-[11px] text-sky-200 whitespace-nowrap"
                                        title={`Both biomarkers correlate strongly with time across the full pooled timeline (r_t=${formatCoeff(entry.rTimeRawX, 2, { signed: true })}, ${formatCoeff(entry.rTimeRawY, 2, { signed: true })}).`}
                                      >
                                        Time trend (pooled)
                                      </span>
                                    )}
                                  {!entry.rawScaleBlocked &&
                                    !entry.confoundedByEraShift &&
                                    !entry.timeTrendConfounded &&
                                    !entry.pooledTimeTrendConfounded && (
                                      <span className="text-gray-500">—</span>
                                    )}
                                </div>
                              </td>
                            </tr>
                          )
                        })
                      ) : (
                        <tr>
                          <td
                            colSpan={7}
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
