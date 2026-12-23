import React from 'react'
import { useAtomValue, useAtom } from 'jotai'
import './index.css'
import Nav from './layout/Nav'
import Table from './layout/Table'
import {
  getBioMarkersAtom,
  dataMapAtom,
  filterTextAtom,
  tagAtom,
  aiKeyAtom,
  aiModelAtom,
  gistTokenAtom,
  showRecordsAtom,
  showOrigColumnsAtom,
  abortAIHandlerAtom,
  askErrorActiveAtom,
} from './atom/dataAtom'
import { BioMarker } from './types/biomarker'
import { PasswordInput } from './components/ui/PasswordInput'
import { Spinner } from './components/ui/Spinner'
import { FloatingStatusToast } from './components/ui/FloatingStatusToast'
import { ErrorBoundary } from './components/ui/ErrorBoundary'

const DarkVeil = React.lazy(() => import('./components/ui/DarkVeil'))
const PValue = React.lazy(() => import('./features/analysis/PValue'))
const Correlation = React.lazy(
  () => import('./features/correlation/biomarker-to-biomarker/Correlation'),
)
const SupplementCorrelation = React.lazy(
  () => import('./features/correlation/supplement-biomarkers/SupplementCorrelation'),
)
const SystemClustering = React.lazy(() => import('./features/analysis/SystemClustering'))

const ScatterChart = React.lazy(() => import('./components/charts/ScatterChart'))
const CorrelationHeatmap = React.lazy(
  () => import('./features/correlation/views/CorrelationHeatmap'),
)
const RadarChart = React.lazy(() => import('./components/charts/RadarChart'))
const CorrelationChordDiagram = React.lazy(
  () => import('./features/correlation/views/CorrelationChordDiagram'),
)
const RankScatterMatrix = React.lazy(() => import('./components/charts/RankScatterMatrix'))
const LongitudinalRankParallel = React.lazy(
  () => import('./components/charts/LongitudinalRankParallel'),
)

export default function App() {
  const [isClusteringOpen, setIsClusteringOpen] = React.useState(false)
  const [hasClusteringMounted, setHasClusteringMounted] = React.useState(false)
  const [hasPValueMounted, setHasPValueMounted] = React.useState(false)
  const [hasCorrelationMounted, setHasCorrelationMounted] = React.useState(false)
  const [hasSupplementCorrelationMounted, setHasSupplementCorrelationMounted] =
    React.useState(false)
  const data = useAtomValue(getBioMarkersAtom)
  const dataMap = useAtomValue(dataMapAtom)
  const abortAIHandler = useAtomValue(abortAIHandlerAtom)
  const askErrorActive = useAtomValue(askErrorActiveAtom)
  const [{ selected, isChartOpen }, setSelectionState] = React.useState<{
    selected: string[]
    isChartOpen: boolean
  }>({ selected: [], isChartOpen: false })
  const [filterText, setFilterText] = useAtom(filterTextAtom)
  const [searchText, setSearchText] = React.useState(filterText)
  const [filterTag, setFilterTag] = useAtom(tagAtom)
  const [aiKey, setAiKey] = useAtom(aiKeyAtom)
  const [aiModel, setAiModel] = useAtom(aiModelAtom)
  const [gistToken, setGistToken] = useAtom(gistTokenAtom)
  const [showOrigColumns, setShowOrigColumns] = useAtom(showOrigColumnsAtom)
  const [showRecords, setShowRecords] = useAtom(showRecordsAtom)
  const chartKeys = React.useMemo(
    () => (isChartOpen && selected.length > 0 ? selected : null),
    [isChartOpen, selected],
  )
  const [comparedSourceTarget, setSourceTarget] = React.useState<BioMarker[] | null>(null)
  const [correlationKey, setCorrelationKey] = React.useState<string | null>(null)
  const [correlationSupplement, setCorrelationSupplement] = React.useState<string | null>(null)
  const [showAiKey, setShowAiKey] = React.useState(false)
  const [showGistToken, setShowGistToken] = React.useState(false)
  const [activeAnalysisView, setActiveAnalysisView] = React.useState<
    'none' | 'matrix' | 'network' | 'evolution'
  >('none')
  const isMatrixViewOpen = activeAnalysisView === 'matrix'
  const isNetworkViewOpen = activeAnalysisView === 'network'
  const isEvolutionViewOpen = activeAnalysisView === 'evolution'

  React.useEffect(() => {
    if (searchText === filterText) return
    const handler = setTimeout(() => {
      React.startTransition(() => {
        setFilterText(searchText)
      })
    }, 300)

    return () => {
      clearTimeout(handler)
    }
  }, [searchText, filterText, setFilterText])

  const onTextChange = React.useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => setSearchText(e.target.value),
    [],
  )

  const onOriginValueToggle = React.useCallback(
    (checked: boolean) => setShowOrigColumns(checked),
    [setShowOrigColumns],
  )

  const onShowRecordsChange = React.useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => setShowRecords(+e.target.value),
    [setShowRecords],
  )

  const onAiKeyChange = React.useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => setAiKey(e.target.value),
    [setAiKey],
  )

  const onAiModelChange = React.useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => setAiModel(e.target.value),
    [setAiModel],
  )

  const onGistTokenChange = React.useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => setGistToken(e.target.value),
    [setGistToken],
  )

  const onFilterByTag = React.useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      const nextTag = e.currentTarget.dataset.tag || null
      setFilterTag(nextTag)
      setSearchText('')
      setCorrelationKey(null)
      setCorrelationSupplement(null)
      setSelectionState({ selected: [], isChartOpen: false })
      setSourceTarget(null)
      setActiveAnalysisView((prev) =>
        nextTag === null || prev === 'network' || prev === 'evolution' ? 'none' : prev,
      )
      React.startTransition(() => {
        setFilterText('')
      })
    },
    [setFilterTag, setFilterText],
  )

  const onSelect = React.useCallback((name: string) => {
    setSelectionState((prev) => {
      const index = prev.selected.indexOf(name)
      const nextSelected =
        index === -1 ? [...prev.selected, name] : prev.selected.toSpliced(index, 1)
      return {
        selected: nextSelected,
        isChartOpen: nextSelected.length === 0 ? false : prev.isChartOpen,
      }
    })
  }, [])

  const onSelectMany = React.useCallback((names: string[], checked: boolean) => {
    setSelectionState((prev) => {
      let nextSelected: string[]
      if (checked) {
        const seen = new Set(prev.selected)
        nextSelected = [...prev.selected]
        for (let i = 0; i < names.length; i++) {
          if (!seen.has(names[i])) {
            seen.add(names[i])
            nextSelected.push(names[i])
          }
        }
      } else {
        const removeSet = new Set(names)
        nextSelected = prev.selected.filter((name) => !removeSet.has(name))
      }
      return {
        selected: nextSelected,
        isChartOpen: nextSelected.length === 0 ? false : prev.isChartOpen,
      }
    })
  }, [])

  const onVisualize = React.useCallback(() => {
    if (selected.length === 0) return
    setSelectionState((prev) => ({
      selected: prev.selected,
      isChartOpen: activeAnalysisView !== 'none' ? true : !prev.isChartOpen,
    }))
    setActiveAnalysisView('none')
  }, [selected.length, activeAnalysisView])

  const onPValue = React.useCallback(() => {
    if (selected.length !== 2) return
    const first = dataMap.get(selected[0])
    const second = dataMap.get(selected[1])
    if (!first || !second) return
    abortAIHandler.fn?.()
    setHasPValueMounted(true)
    setSourceTarget((v) => {
      if (v && first === v[0] && second === v[1]) {
        return null
      }
      return [first, second]
    })
  }, [selected, dataMap, abortAIHandler])

  const onSupplementCorrelation = React.useCallback(
    (name: string) => {
      abortAIHandler.fn?.()
      setHasSupplementCorrelationMounted(true)
      setCorrelationSupplement((v) => {
        if (name === v) {
          return null
        }
        return name
      })
    },
    [abortAIHandler],
  )

  const onSetCorrelationSupplement = React.useCallback(
    (name: string | null) => {
      if (name) {
        abortAIHandler.fn?.()
        setHasSupplementCorrelationMounted(true)
      }
      setCorrelationSupplement(name)
    },
    [abortAIHandler],
  )

  const onCorrelation = React.useCallback(
    (name: string) => {
      abortAIHandler.fn?.()
      setHasCorrelationMounted(true)
      setCorrelationKey((v) => {
        if (name === v) {
          return null
        }
        return name
      })
    },
    [abortAIHandler],
  )

  const onClearSelection = React.useCallback(() => {
    setSelectionState({ selected: [], isChartOpen: false })
    setSourceTarget(null)
    setCorrelationKey(null)
    setCorrelationSupplement(null)
  }, [])

  const onClearFilters = React.useCallback(() => {
    setSearchText('')
    React.startTransition(() => {
      setFilterTag(null)
      setFilterText('')
      setActiveAnalysisView((prev) => (prev === 'matrix' ? 'none' : prev))
    })
  }, [setFilterTag, setFilterText])

  const onClearSearch = React.useCallback(() => {
    setSearchText('')
    React.startTransition(() => {
      setFilterText('')
    })
  }, [setFilterText])

  const onOpenClustering = React.useCallback(() => {
    abortAIHandler.fn?.()
    setHasClusteringMounted(true)
    setIsClusteringOpen(true)
  }, [abortAIHandler])
  const onToggleMatrixView = React.useCallback(
    () => setActiveAnalysisView((prev) => (prev === 'matrix' ? 'none' : 'matrix')),
    [],
  )
  const onToggleNetworkView = React.useCallback(
    () => setActiveAnalysisView((prev) => (prev === 'network' ? 'none' : 'network')),
    [],
  )
  const onToggleEvolutionView = React.useCallback(
    () => setActiveAnalysisView((prev) => (prev === 'evolution' ? 'none' : 'evolution')),
    [],
  )

  // Optimization: Memoize props passed to components to prevent unnecessary re-renders.
  // navProps changes on every keystroke (due to searchText), so Nav will re-render, which is correct.
  const navProps = React.useMemo(
    () => ({
      selected,
      onSelect,
      onClearSelection,
      filterText: searchText,
      filterTag,
      showRecords,
      onShowRecordsChange,
      showOrigColumns,
      onOriginValueToggle,
      onTextChange,
      onClearSearch,
      onFilterByTag,
      onVisualize,
      onPValue,
      onSupplementCorrelation,
      onOpenClustering,
      isMatrixViewOpen,
      onToggleMatrixView,
      isNetworkViewOpen,
      onToggleNetworkView,
      isEvolutionViewOpen,
      onToggleEvolutionView,
    }),
    [
      selected,
      onSelect,
      onClearSelection,
      searchText,
      filterTag,
      showRecords,
      onShowRecordsChange,
      showOrigColumns,
      onOriginValueToggle,
      onTextChange,
      onClearSearch,
      onFilterByTag,
      onVisualize,
      onPValue,
      onSupplementCorrelation,
      onOpenClustering,
      isMatrixViewOpen,
      onToggleMatrixView,
      isNetworkViewOpen,
      onToggleNetworkView,
      isEvolutionViewOpen,
      onToggleEvolutionView,
    ],
  )

  // Optimization: Pre-filter radar chart data in a memoized hook with a single-pass loop.
  // Previously, inline `data.filter()` created a new array reference on every keystroke
  // when `searchText` changed, invalidating the memoized RadarChart and causing severe
  // lag during typing.
  const radarChartData = React.useMemo(() => {
    if (!filterTag || !data) return []
    const result: typeof data = []
    for (let i = 0; i < data.length; i++) {
      const entry = data[i]
      if (entry[3]?.tag?.includes(filterTag)) {
        result.push(entry)
      }
    }
    return result
  }, [data, filterTag])

  // Optimization: tableProps does NOT include searchText. It only includes state relevant to the table.
  // This prevents the heavy Table component from re-rendering on every keystroke in the search input,
  // since Table relies on the debounced filterTextAtom, not the immediate searchText.
  const tableProps = React.useMemo(
    () => ({
      showOrigColumns,
      selected,
      onSelect,
      onSelectMany,
      showRecords,
      onClearFilters,
      onCorrelation,
      setCorrelationSupplement: onSetCorrelationSupplement,
      onOriginValueToggle,
    }),
    [
      showOrigColumns,
      selected,
      onSelect,
      onSelectMany,
      showRecords,
      onClearFilters,
      onCorrelation,
      onSetCorrelationSupplement,
      onOriginValueToggle,
    ],
  )

  // Optimization: Memoize onClose handlers to ensure referential stability for React.memo components
  const onPValueClose = React.useCallback(() => setSourceTarget(null), [])
  const onCorrelationClose = React.useCallback(() => setCorrelationKey(null), [])
  const onSupplementCorrelationClose = React.useCallback(() => setCorrelationSupplement(null), [])
  const onClusteringClose = React.useCallback(() => setIsClusteringOpen(false), [])

  const renderContent = () => {
    if (isMatrixViewOpen) {
      return (
        <div className="mb-8 px-4">
          <CorrelationHeatmap />
        </div>
      )
    } else if (isNetworkViewOpen) {
      return (
        <div className="mb-8 px-4">
          <CorrelationChordDiagram />
        </div>
      )
    } else if (isEvolutionViewOpen) {
      return (
        <div className="mb-8 px-4">
          <LongitudinalRankParallel />
        </div>
      )
    } else {
      return (
        <>
          {filterTag && (!chartKeys || chartKeys.length === 0) && (
            <RadarChart data={radarChartData} tag={filterTag} />
          )}
          {chartKeys && chartKeys.length > 0 && <ScatterChart keys={chartKeys} />}
          {chartKeys && chartKeys.length >= 2 && chartKeys.length <= 5 && (
            <RankScatterMatrix keys={chartKeys} />
          )}
        </>
      )
    }
  }

  const [mountVeil, setMountVeil] = React.useState(false)
  React.useEffect(() => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(() => setMountVeil(true), { timeout: 1500 })
      return () => win.cancelIdleCallback?.(id)
    }
    const timer = window.setTimeout(() => setMountVeil(true), 200)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-blue-600 focus:text-white focus:rounded focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-2 focus:ring-offset-dark-bg"
      >
        Skip to content
      </a>
      {mountVeil && (
        <ErrorBoundary fallback={null}>
          <React.Suspense fallback={null}>
            <div className="fixed inset-0 -z-10">
              <DarkVeil resolutionScale={0.5} />
            </div>
          </React.Suspense>
        </ErrorBoundary>
      )}
      <Nav {...navProps} />
      {hasPValueMounted && (
        <ErrorBoundary variant="inline" onReset={onPValueClose} resetLabel="Dismiss">
          <React.Suspense
            fallback={
              <FloatingStatusToast
                label="Loading module..."
                className={askErrorActive ? 'bottom-20' : 'bottom-4'}
              />
            }
          >
            <PValue comparedSourceTarget={comparedSourceTarget} onClose={onPValueClose} />
          </React.Suspense>
        </ErrorBoundary>
      )}
      {hasCorrelationMounted && (
        <ErrorBoundary variant="inline" onReset={onCorrelationClose} resetLabel="Dismiss">
          <React.Suspense
            fallback={
              <FloatingStatusToast
                label="Loading module..."
                className={askErrorActive ? 'bottom-20' : 'bottom-4'}
              />
            }
          >
            <Correlation target={correlationKey} onClose={onCorrelationClose} />
          </React.Suspense>
        </ErrorBoundary>
      )}
      {hasSupplementCorrelationMounted && (
        <ErrorBoundary variant="inline" onReset={onSupplementCorrelationClose} resetLabel="Dismiss">
          <React.Suspense
            fallback={
              <FloatingStatusToast
                label="Loading module..."
                className={askErrorActive ? 'bottom-20' : 'bottom-4'}
              />
            }
          >
            <SupplementCorrelation
              supplementName={correlationSupplement}
              onClose={onSupplementCorrelationClose}
            />
          </React.Suspense>
        </ErrorBoundary>
      )}
      {hasClusteringMounted && (
        <ErrorBoundary variant="inline" onReset={onClusteringClose} resetLabel="Dismiss">
          <React.Suspense
            fallback={
              <FloatingStatusToast
                label="Loading module..."
                className={askErrorActive ? 'bottom-20' : 'bottom-4'}
              />
            }
          >
            <SystemClustering isOpen={isClusteringOpen} onClose={onClusteringClose} />
          </React.Suspense>
        </ErrorBoundary>
      )}
      <main id="main-content" tabIndex={-1} className="scroll-mt-24">
        <h1 className="sr-only">MyHealth Biomarker Dashboard</h1>
        <ErrorBoundary
          variant="inline"
          onReset={() => {
            setActiveAnalysisView('none')
            setSelectionState((prev) => ({ ...prev, isChartOpen: false }))
          }}
          resetLabel="Close view"
        >
          <React.Suspense
            fallback={
              <div
                className="flex flex-col items-center justify-center p-12 gap-3 text-gray-200 bg-dark-bg/80 backdrop-blur-sm rounded-lg"
                aria-busy="true"
                role="status"
                aria-live="polite"
              >
                <Spinner />
                <span>Loading chart...</span>
              </div>
            }
          >
            {renderContent()}
          </React.Suspense>
        </ErrorBoundary>
        {!(isNetworkViewOpen || isMatrixViewOpen || isEvolutionViewOpen) && (
          <Table {...tableProps} />
        )}
        <section
          aria-labelledby="credentials-heading"
          className="flex flex-wrap justify-center gap-4 mt-4 mb-6 mx-auto w-fit max-w-[calc(100%-2rem)] px-5 py-4 rounded-xl bg-dark-bg/80 backdrop-blur-md border border-gray-800/80"
        >
          <h2 id="credentials-heading" className="sr-only">
            AI and Gist Settings
          </h2>
          <div className="flex flex-col gap-1">
            <label htmlFor="ai-model" className="text-xs text-gray-300 font-medium ml-1">
              AI Model
            </label>
            <select
              id="ai-model"
              className="min-h-[24px] px-3 py-2 bg-dark-bg text-dark-text border border-gray-500 rounded focus:outline-none focus:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
              value={aiModel}
              onChange={onAiModelChange}
            >
              <option value="gemini-4-hydrogen">Gemini 4 Hydrogen</option>
              <option value="gemini-3.1-pro-preview">Gemini 3.1 Pro</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="gemini-key" className="text-xs text-gray-300 font-medium ml-1">
              Gemini API Key
            </label>
            <PasswordInput
              name="key"
              value={aiKey || ''}
              onChange={onAiKeyChange}
              id="gemini-key"
              placeholder="Gemini key"
              autoComplete="new-password"
              show={showAiKey}
              setShow={setShowAiKey}
              toggleLabel="Gemini API key"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="gist-token" className="text-xs text-gray-300 font-medium ml-1">
              Gist Token
            </label>
            <PasswordInput
              name="gist_token"
              value={gistToken || ''}
              onChange={onGistTokenChange}
              id="gist-token"
              placeholder="Gist token"
              autoComplete="new-password"
              show={showGistToken}
              setShow={setShowGistToken}
              toggleLabel="Gist token"
            />
          </div>
        </section>
      </main>
    </>
  )
}
