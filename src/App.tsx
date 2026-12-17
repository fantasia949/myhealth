import React from 'react'
import { useAtomValue, useAtom } from 'jotai'
import './index.css'
import Nav from './layout/Nav'
import Table from './layout/Table'
import {
  getBioMarkersAtom,
  filterTextAtom,
  tagAtom,
  aiKeyAtom,
  aiModelAtom,
  gistTokenAtom,
} from './atom/dataAtom'
import { BioMarker } from './types/biomarker'
import { PasswordInput } from './components/ui/PasswordInput'
import { Spinner } from './components/ui/Spinner'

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
  const [selected, setSelect] = React.useState<string[]>([])
  const [filterText, setFilterText] = useAtom(filterTextAtom)
  const [searchText, setSearchText] = React.useState(filterText)
  const [filterTag, setFilterTag] = useAtom(tagAtom)
  const [aiKey, setAiKey] = useAtom(aiKeyAtom)
  const [aiModel, setAiModel] = useAtom(aiModelAtom)
  const [gistToken, setGistToken] = useAtom(gistTokenAtom)
  const [showOrigColumns, setShowOrigColumns] = React.useState<boolean>(false)
  const [showRecords, setShowRecords] = React.useState<number>(5)
  const [chartKeys, setChartKeys] = React.useState<string[] | null>(null)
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
    const handler = setTimeout(() => {
      React.startTransition(() => {
        setFilterText(searchText)
      })
    }, 300)

    return () => {
      clearTimeout(handler)
    }
  }, [searchText, setFilterText])

  const onTextChange = React.useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => setSearchText(e.target.value),
    [],
  )

  const onOriginValueToggle = React.useCallback(
    (checked: boolean) => setShowOrigColumns(checked),
    [],
  )

  const onShowRecordsChange = React.useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => setShowRecords(+e.target.value),
    [],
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
      React.startTransition(() => {
        setFilterTag(nextTag)
        setSearchText('')
        setFilterText('')
        setCorrelationKey(null)
        setCorrelationSupplement(null)
        setSelect([])
        setChartKeys(null)
        setSourceTarget(null)
        if (nextTag === null) {
          setActiveAnalysisView((prev) => (prev === 'matrix' ? 'none' : prev))
        }
      })
      setShowOrigColumns(false)
    },
    [setFilterTag, setFilterText, setCorrelationKey, setSelect, setSourceTarget],
  )

  // Optimization: use useRef to make onSelect stable across renders
  // This prevents the Table component from re-rendering just because onSelect was recreated
  // when `selected` changed.
  const selectedRef = React.useRef(selected)
  React.useEffect(() => {
    selectedRef.current = selected
  }, [selected])

  const onSelect = React.useCallback((name: string) => {
    const values = selectedRef.current
    const index = values.indexOf(name)
    let newValues
    if (index === -1) {
      newValues = [...values, name]
    } else {
      newValues = values.toSpliced(index, 1)
    }

    setSelect(newValues)

    setChartKeys((keys) => {
      if (newValues.length === 0) {
        return null
      }
      if (keys) {
        return newValues
      }
      return keys
    })
  }, [])

  const onSelectMany = React.useCallback((names: string[], checked: boolean) => {
    const prev = selectedRef.current
    let newValues: string[]
    if (checked) {
      const seen = new Set(prev)
      newValues = [...prev]
      for (let i = 0; i < names.length; i++) {
        if (!seen.has(names[i])) {
          seen.add(names[i])
          newValues.push(names[i])
        }
      }
    } else {
      const removeSet = new Set(names)
      newValues = prev.filter((name) => !removeSet.has(name))
    }

    setSelect(newValues)

    setChartKeys((keys) => {
      if (newValues.length === 0) {
        return null
      }
      if (keys) {
        return newValues
      }
      return keys
    })
  }, [])

  const onVisualize = React.useCallback(() => {
    setChartKeys((keys) => (!keys ? selected : null))
  }, [selected])

  const onPValue = React.useCallback(() => {
    // ⚡ Bolt Optimization: Replace heavy Set, Map, and intermediate array allocations (.filter, .map)
    // with a direct O(K*N) lookup loop. Since selected.length is strictly bounded (typically 2),
    // nested loops are significantly faster in V8 than object allocation and garbage collection overhead.
    let sourceTarget: (BioMarker | undefined)[] = []

    for (let i = 0; i < selected.length; i++) {
      const targetName = selected[i]
      let foundEntry: BioMarker | undefined = undefined
      for (let j = 0; j < data.length; j++) {
        if (data[j][0] === targetName) {
          foundEntry = data[j]
          break
        }
      }
      sourceTarget.push(foundEntry)
    }

    for (let i = 0; i < sourceTarget.length; i++) {
      if (!sourceTarget[i]) return
    }
    setHasPValueMounted(true)
    setSourceTarget((v) => {
      if (v && sourceTarget[0] === v[0] && sourceTarget[1] === v[1]) {
        return null
      }
      return sourceTarget as BioMarker[]
    })
  }, [selected, data])

  const onSupplementCorrelation = React.useCallback((name: string) => {
    setHasSupplementCorrelationMounted(true)
    setCorrelationSupplement((v) => {
      if (name === v) {
        return null
      }
      return name
    })
  }, [])

  const onSetCorrelationSupplement = React.useCallback((name: string | null) => {
    if (name) {
      setHasSupplementCorrelationMounted(true)
    }
    setCorrelationSupplement(name)
  }, [])

  const onCorrelation = React.useCallback((name: string) => {
    setHasCorrelationMounted(true)
    setCorrelationKey((v) => {
      if (name === v) {
        return null
      }
      return name
    })
  }, [])

  const onClearSelection = React.useCallback(() => {
    setSelect([])
    setChartKeys(null)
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
      onTextChange,
      onFilterByTag,
      onVisualize,
      onPValue,
      onSupplementCorrelation,
      onOpenClustering: () => {
        setHasClusteringMounted(true)
        setIsClusteringOpen(true)
      },
      isMatrixViewOpen,
      onToggleMatrixView: () =>
        setActiveAnalysisView((prev) => (prev === 'matrix' ? 'none' : 'matrix')),
      isNetworkViewOpen,
      onToggleNetworkView: () =>
        setActiveAnalysisView((prev) => (prev === 'network' ? 'none' : 'network')),
      isEvolutionViewOpen,
      onToggleEvolutionView: () =>
        setActiveAnalysisView((prev) => (prev === 'evolution' ? 'none' : 'evolution')),
    }),
    [
      selected,
      onSelect,
      onClearSelection,
      searchText,
      filterTag,
      showRecords,
      onShowRecordsChange,
      onTextChange,
      onFilterByTag,
      onVisualize,
      onPValue,
      onSupplementCorrelation,
      setIsClusteringOpen,
      isMatrixViewOpen,
      isNetworkViewOpen,
      isEvolutionViewOpen,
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

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-blue-600 focus:text-white focus:rounded focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-2 focus:ring-offset-dark-bg"
      >
        Skip to content
      </a>
      <React.Suspense fallback={null}>
        <div className="fixed inset-0 -z-10">
          <DarkVeil />
        </div>
      </React.Suspense>
      <Nav {...navProps} />
      <React.Suspense
        fallback={
          <div
            className="fixed bottom-4 right-4 z-50 flex items-center justify-center px-4 py-3 bg-gray-800 text-gray-300 rounded-md shadow-xl border border-gray-700 gap-3 animate-pulse"
            aria-busy="true"
            role="status"
            aria-live="polite"
          >
            <Spinner />
            <span className="text-sm font-medium">Loading module...</span>
          </div>
        }
      >
        {hasPValueMounted && (
          <PValue comparedSourceTarget={comparedSourceTarget} onClose={onPValueClose} />
        )}
        {hasCorrelationMounted && (
          <Correlation target={correlationKey} onClose={onCorrelationClose} />
        )}
        {hasSupplementCorrelationMounted && (
          <SupplementCorrelation
            supplementName={correlationSupplement}
            onClose={onSupplementCorrelationClose}
          />
        )}
        {hasClusteringMounted && (
          <SystemClustering isOpen={isClusteringOpen} onClose={() => setIsClusteringOpen(false)} />
        )}
      </React.Suspense>
      <main id="main-content" tabIndex={-1}>
        <React.Suspense
          fallback={
            <div
              className="flex flex-col items-center justify-center p-12 gap-3 text-gray-400"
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
        {!(isNetworkViewOpen || isMatrixViewOpen || isEvolutionViewOpen) && (
          <Table {...tableProps} />
        )}
        <div className="flex flex-wrap justify-center gap-4 mt-4 pb-8">
          <div className="flex flex-col gap-1">
            <label htmlFor="ai-model" className="text-xs text-gray-400 font-medium ml-1">
              AI Model
            </label>
            <select
              id="ai-model"
              className="px-3 py-2 bg-dark-bg text-dark-text border border-gray-600 rounded focus:outline-none focus:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
              value={aiModel}
              onChange={onAiModelChange}
            >
              <option value="gemini-4-hydrogen">Gemini 4 Hydrogen</option>
              <option value="gemini-3.1-pro-preview">Gemini 3.1 Pro</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="gemini-key" className="text-xs text-gray-400 font-medium ml-1">
              Gemini API Key
            </label>
            <PasswordInput
              name="key"
              value={aiKey || ''}
              onChange={onAiKeyChange}
              id="gemini-key"
              placeholder="Gemini key"
              autoComplete="gemini-key"
              show={showAiKey}
              setShow={setShowAiKey}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="gist-token" className="text-xs text-gray-400 font-medium ml-1">
              Gist Token
            </label>
            <PasswordInput
              name="gist_token"
              value={gistToken || ''}
              onChange={onGistTokenChange}
              id="gist-token"
              placeholder="Gist token"
              autoComplete="gist-token"
              show={showGistToken}
              setShow={setShowGistToken}
            />
          </div>
        </div>
      </main>
    </>
  )
}
