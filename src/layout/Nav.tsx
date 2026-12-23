import React from 'react'
import cn from 'classnames'
import {
  Bars3Icon,
  XMarkIcon,
  MagnifyingGlassIcon,
  TrashIcon,
  CalendarIcon,
  ChartBarIcon,
  ClockIcon,
  BeakerIcon,
  SparklesIcon,
  DocumentTextIcon,
  ArrowDownTrayIcon,
  CheckIcon,
} from '@heroicons/react/24/outline'
import { tags } from '../processors'
import { getErrorMessage, isAbortError } from '../utils/error'
import { stripTagPrefix } from '../utils/format'
import { useAtom, useAtomValue, useSetAtom, useStore } from 'jotai'
import {
  dataAtom,
  aiKeyAtom,
  gistTokenAtom,
  aiModelAtom,
  nonInferredDataAtom,
  averageCountAtom,
  exportTsvHandlerAtom,
  abortAIHandlerAtom,
  askErrorActiveAtom,
} from '../atom/dataAtom'
import { Spinner } from '../components/ui/Spinner'
import { FloatingStatusToast } from '../components/ui/FloatingStatusToast'
import { ErrorBoundary } from '../components/ui/ErrorBoundary'
import AnalyzeMenu from './AnalyzeMenu'

const AskAIDrawer = React.lazy(() => import('../features/ai/AskAIDrawer'))
const MobileMenuDrawer = React.lazy(() => import('./MobileMenuDrawer'))

type NavProps = {
  selected: string[]
  onSelect: (name: string) => void
  onClearSelection: () => void
  filterText: string
  filterTag: string | null
  showRecords: number
  onShowRecordsChange: (e: React.ChangeEvent<HTMLSelectElement>) => void
  showOrigColumns?: boolean
  onOriginValueToggle?: (checked: boolean) => void
  onTextChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  onClearSearch?: () => void
  onFilterByTag: (e: React.MouseEvent<HTMLElement>) => void
  onVisualize: () => void
  onPValue: () => void
  onSupplementCorrelation: (name: string) => void
  onOpenClustering?: () => void
  isMatrixViewOpen: boolean
  onToggleMatrixView: () => void
  isNetworkViewOpen: boolean
  onToggleNetworkView: () => void
  isEvolutionViewOpen?: boolean
  onToggleEvolutionView?: () => void
}

// Optimization: Lazy load the GistViewer modal and NoteEditor to reduce initial JavaScript bundle size.
const GistViewer = React.lazy(() => import('../features/notes/GistViewer'))
const NoteEditor = React.lazy(() => import('../features/notes/NoteEditor'))

export default React.memo<NavProps>(
  ({
    selected,
    onSelect,
    onClearSelection,
    filterText,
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
  }) => {
    const store = useStore()
    const [averageCount, setAverageCount] = useAtom(averageCountAtom)
    const key = useAtomValue(aiKeyAtom)
    const model = useAtomValue(aiModelAtom)
    const gistToken = useAtomValue(gistTokenAtom)
    const exportTsvHandler = useAtomValue(exportTsvHandlerAtom)

    const [show, setShow] = React.useState(false)
    const [isAsking, setIsAsking] = React.useState(false)
    const [askError, setAskError] = React.useState<string | null>(null)
    const [isExported, setIsExported] = React.useState(false)
    const exportTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
    const [selectionAnnouncement, setSelectionAnnouncement] = React.useState('')
    const [isScrolled, setIsScrolled] = React.useState(
      () => typeof window !== 'undefined' && window.scrollY > 10,
    )
    const searchInputRef = React.useRef<HTMLInputElement>(null)
    const askRequestIdRef = React.useRef(0)
    const askAbortRef = React.useRef<AbortController | null>(null)

    const selectedKey = selected.join('\0')
    const setAbortAIHandler = useSetAtom(abortAIHandlerAtom)
    const setAskErrorActive = useSetAtom(askErrorActiveAtom)

    const focusFallback = React.useCallback(() => {
      if (searchInputRef.current && searchInputRef.current.offsetParent !== null) {
        searchInputRef.current.focus()
      } else {
        const targetEl =
          document.querySelector<HTMLElement>(
            '[role="region"][aria-label="Biomarker measurements table"]',
          ) ?? document.getElementById('main-content')
        targetEl?.focus()
      }
    }, [])

    const abortInFlightAI = React.useCallback(() => {
      askRequestIdRef.current++
      askAbortRef.current?.abort()
      askAbortRef.current = null
      setIsAsking(false)
      setAskError(null)
    }, [])

    React.useEffect(() => {
      setAbortAIHandler({ fn: abortInFlightAI })
      return () => setAbortAIHandler({ fn: null })
    }, [abortInFlightAI, setAbortAIHandler])

    React.useEffect(() => {
      setAskErrorActive(Boolean(askError))
      return () => setAskErrorActive(false)
    }, [askError, setAskErrorActive])

    if (!exportTsvHandler.fn && isExported) {
      setIsExported(false)
    }

    React.useEffect(() => {
      if (!exportTsvHandler.fn && exportTimerRef.current) {
        clearTimeout(exportTimerRef.current)
        exportTimerRef.current = null
      }
    }, [exportTsvHandler.fn])

    React.useEffect(() => {
      return () => {
        askAbortRef.current?.abort()
        askAbortRef.current = null
        if (exportTimerRef.current) clearTimeout(exportTimerRef.current)
      }
    }, [])

    const prevAbortDepsRef = React.useRef({ selectedKey, filterTag })
    React.useEffect(() => {
      const prev = prevAbortDepsRef.current
      if (prev.selectedKey !== selectedKey || prev.filterTag !== filterTag) {
        prevAbortDepsRef.current = { selectedKey, filterTag }
        abortInFlightAI()
      }
    }, [selectedKey, filterTag, abortInFlightAI])

    // Optimization: Memoize tag buttons to prevent re-rendering on every keystroke
    const tagElements = React.useMemo(() => {
      const elements: React.JSX.Element[] = []
      for (let i = 0; i < tags.length; i++) {
        const tag = tags[i]
        const isSelectedTag = filterTag === tag
        elements.push(
          <button
            key={tag}
            type="button"
            data-tag={tag}
            aria-pressed={isSelectedTag}
            onClick={onFilterByTag}
            className={cn(
              'min-h-[24px] inline-flex items-center px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400',
              isSelectedTag
                ? 'bg-accent text-white shadow-sm shadow-accent/20'
                : 'text-gray-300 hover:text-white hover:bg-gray-800/50',
            )}
          >
            {stripTagPrefix(tag)}
          </button>,
        )
      }
      return elements
    }, [filterTag, onFilterByTag])

    // Pre-calculate filterTag checks outside JSX
    const isFilterTagNull = filterTag === null
    const filterTagAllClasses = cn(
      'min-h-[24px] inline-flex items-center px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400',
      isFilterTagNull
        ? 'bg-accent text-white shadow-sm shadow-accent/20'
        : 'text-gray-300 hover:text-white hover:bg-gray-800/50',
    )

    React.useEffect(() => {
      const handleScroll = () => {
        setIsScrolled(window.scrollY > 10)
      }
      window.addEventListener('scroll', handleScroll, { passive: true })
      return () => window.removeEventListener('scroll', handleScroll)
    }, [])

    React.useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        const isCmdKShortcut =
          e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.isComposing
        const isSlashCandidate =
          e.key === '/' && !e.isComposing && !e.ctrlKey && !e.metaKey && !e.altKey

        // Short-circuit before DOM queries and layout reads on regular typing
        if (!isCmdKShortcut && !isSlashCandidate) return

        const activeEl = document.activeElement as HTMLElement | null
        const tagName = activeEl?.tagName
        const isEditable =
          tagName === 'INPUT' ||
          tagName === 'TEXTAREA' ||
          tagName === 'SELECT' ||
          !!activeEl?.isContentEditable
        if (isSlashCandidate && isEditable) return

        const hasOpenDialog = !!document.querySelector(
          '[role="dialog"], [role="alertdialog"], dialog[open]',
        )
        const inOpenPopover = !!activeEl?.closest('[data-headlessui-state~="open"], [data-open]')
        const searchEl = searchInputRef.current
        const isSearchVisible = !!searchEl && searchEl.offsetParent !== null

        if (!hasOpenDialog && !inOpenPopover && isSearchVisible) {
          e.preventDefault()
          searchEl.focus()
        }
      }
      window.addEventListener('keydown', handleKeyDown)
      return () => window.removeEventListener('keydown', handleKeyDown)
    }, [])

    const [canvasText, setCanvasText] = React.useState<string | null>(null)
    const [askedBiomarkers, setAskedBiomarkers] = React.useState<string[]>([])
    const [hasAIDrawerMounted, setHasAIDrawerMounted] = React.useState(false)
    const [hasMobileDrawerMounted, setHasMobileDrawerMounted] = React.useState(false)

    const onAskAI = React.useCallback(async () => {
      if (selected.length === 0) {
        return
      }
      const requestedBiomarkers = [...selected]
      askAbortRef.current?.abort()
      const controller = new AbortController()
      askAbortRef.current = controller
      const reqId = ++askRequestIdRef.current
      setIsAsking(true)
      setAskError(null)

      try {
        const { askBiomarkerAnalysis } = await import('../features/ai/askBiomarkerAnalysis')
        const fullData = store.get(dataAtom)
        const nonInferredData = store.get(nonInferredDataAtom)
        const text = await askBiomarkerAnalysis({
          selected: requestedBiomarkers,
          fullData,
          nonInferredData,
          apiKey: key,
          model,
          filterTag,
          signal: controller.signal,
        })
        if (controller.signal.aborted || reqId !== askRequestIdRef.current) return
        if (!text || !text.trim()) {
          setAskError('AI returned an empty analysis response.')
          return
        }
        setAskedBiomarkers(requestedBiomarkers)
        setHasAIDrawerMounted(true)
        setCanvasText(text)
      } catch (err: unknown) {
        if (controller.signal.aborted || isAbortError(err) || reqId !== askRequestIdRef.current) {
          return
        }
        console.error(err)
        setAskError(getErrorMessage(err, 'Failed to analyze biomarkers with AI.'))
      } finally {
        if (reqId === askRequestIdRef.current) {
          setIsAsking(false)
        }
      }
    }, [selected, filterTag, key, model, store])

    const [isGistViewerOpen, setIsGistViewerOpen] = React.useState(false)
    const [hasGistViewerMounted, setHasGistViewerMounted] = React.useState(false)

    const [isNoteEditorOpen, setIsNoteEditorOpen] = React.useState(false)
    const [hasNoteEditorMounted, setHasNoteEditorMounted] = React.useState(false)

    const handleCloseAIDrawer = React.useCallback(() => {
      setCanvasText(null)
      setAskedBiomarkers([])
    }, [])

    const handleCloseMobileDrawer = React.useCallback(() => {
      setShow(false)
    }, [])

    const handleOpenNoteEditor = React.useCallback(() => {
      abortInFlightAI()
      setIsNoteEditorOpen(true)
      setHasNoteEditorMounted(true)
    }, [abortInFlightAI])

    const handleOpenHistory = React.useCallback(() => {
      abortInFlightAI()
      setIsGistViewerOpen(true)
      setHasGistViewerMounted(true)
    }, [abortInFlightAI])

    const handleExportTsv = React.useCallback(() => {
      if (!exportTsvHandler.fn) return
      exportTsvHandler.fn()
      setIsExported(true)
      if (exportTimerRef.current) clearTimeout(exportTimerRef.current)
      exportTimerRef.current = setTimeout(() => {
        exportTimerRef.current = null
        setIsExported(false)
      }, 2000)
    }, [exportTsvHandler])

    const onAverageCount = React.useCallback(
      (e: React.ChangeEvent<HTMLSelectElement>) => setAverageCount(e.target.value),
      [setAverageCount],
    )

    return (
      <>
        <header
          className={cn(
            'sticky top-0 left-0 z-20 w-full transition-colors duration-300 ease-in-out border-b border-gray-800 shadow-lg',
            {
              'bg-dark-accent-solid/90 backdrop-blur-md': !isScrolled,
              'bg-dark-accent-solid': isScrolled,
            },
          )}
        >
          {/* Row 1: Identity + Global Controls */}
          <div className="flex items-center justify-between px-4 md:px-6 py-2 h-14 gap-4">
            <div className="flex items-center gap-8 flex-1 min-w-0">
              {/* Branding - Hidden below md breakpoint to save space */}
              <div className="hidden md:flex items-center gap-2 shrink-0">
                <BeakerIcon className="h-6 w-6 text-blue-400" aria-hidden="true" />
                <span className="text-lg font-bold tracking-tight text-white">MyHealth</span>
              </div>

              {/* Category Filters - Moved to Row 1 on mobile/tablet (< md) */}
              <div
                role="group"
                aria-label="Category filters"
                className="flex md:hidden items-center gap-1 overflow-x-auto no-scrollbar mask-fade-right flex-1 min-w-0"
              >
                <button
                  type="button"
                  data-tag=""
                  aria-pressed={isFilterTagNull}
                  onClick={onFilterByTag}
                  className={filterTagAllClasses}
                >
                  All
                </button>
                {tagElements}
                {filterTag !== null && (
                  <button
                    type="button"
                    data-tag=""
                    onClick={onFilterByTag}
                    className="min-h-[24px] inline-flex items-center px-3 py-1 text-xs font-medium text-gray-300 hover:text-white transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="max-w-md w-full hidden md:block">
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 group-focus-within:text-accent transition-colors">
                    <MagnifyingGlassIcon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <input
                    id="search-biomarkers"
                    aria-label="Search biomarkers"
                    aria-keyshortcuts="/ Control+K Meta+K"
                    ref={searchInputRef}
                    type="search"
                    value={filterText}
                    onChange={onTextChange}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && filterText && onClearSearch) {
                        e.preventDefault()
                        e.stopPropagation()
                        onClearSearch()
                      }
                    }}
                    placeholder="Search biomarkers..."
                    className="block w-full bg-gray-900/50 border border-gray-700 rounded-lg py-1.5 pl-9 pr-12 text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent transition-all"
                  />
                  <div className="absolute inset-y-0 right-0 pr-3 flex items-center">
                    {filterText && onClearSearch ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClearSearch()
                          searchInputRef.current?.focus()
                        }}
                        aria-label="Clear search"
                        title="Clear search"
                        className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
                      >
                        <XMarkIcon className="h-4 w-4" aria-hidden="true" />
                      </button>
                    ) : (
                      <kbd
                        aria-hidden="true"
                        className="hidden sm:inline-flex items-center px-1.5 font-sans text-[10px] font-medium text-gray-300 border border-gray-700 rounded bg-gray-800 pointer-events-none"
                      >
                        /
                      </kbd>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-6 shrink-0">
              {/* View Controls */}
              <div className="hidden lg:flex items-center gap-4">
                <div className="flex items-center gap-2 text-gray-300">
                  <CalendarIcon className="h-4 w-4" aria-hidden="true" />
                  <select
                    id="show-records"
                    aria-label="Record range"
                    className="min-h-[24px] bg-transparent text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded px-1 focus:text-white cursor-pointer hover:text-white transition-colors"
                    value={showRecords.toString()}
                    onChange={onShowRecordsChange}
                  >
                    <option value="0" className="bg-gray-900">
                      All records
                    </option>
                    <option value="3" className="bg-gray-900">
                      Last 3
                    </option>
                    <option value="5" className="bg-gray-900">
                      Last 5
                    </option>
                    <option value="10" className="bg-gray-900">
                      Last 10
                    </option>
                    <option value="15" className="bg-gray-900">
                      Last 15
                    </option>
                  </select>
                </div>

                <div className="flex items-center gap-2 text-gray-300 border-l border-gray-700 pl-4">
                  <ChartBarIcon className="h-4 w-4" aria-hidden="true" />
                  <select
                    id="average-count"
                    aria-label="Average mode"
                    className="min-h-[24px] bg-transparent text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded px-1 focus:text-white cursor-pointer hover:text-white transition-colors"
                    value={averageCount.toString()}
                    onChange={onAverageCount}
                  >
                    <option value="" className="bg-gray-900">
                      No average
                    </option>
                    <option value="3" className="bg-gray-900">
                      Avg of 3
                    </option>
                    <option value="5" className="bg-gray-900">
                      Avg of 5
                    </option>
                    <option value="10" className="bg-gray-900">
                      Avg of 10
                    </option>
                    <option value="15" className="bg-gray-900">
                      Avg of 15
                    </option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleOpenHistory}
                  className="min-h-[24px] flex items-center gap-2 text-gray-300 hover:text-white text-xs font-medium border-l border-gray-700 pl-4 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded"
                >
                  <ClockIcon className="h-4 w-4" aria-hidden="true" />
                  History
                </button>
              </div>

              <button
                type="button"
                className="lg:hidden p-2 text-gray-300 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg hover:bg-gray-800"
                onClick={() => {
                  setHasMobileDrawerMounted(true)
                  setShow(true)
                }}
                aria-expanded={show}
                aria-controls="mobile-menu-drawer"
                aria-label="Open menu"
                title="Open menu"
              >
                <Bars3Icon className="h-6 w-6" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Row 2: Context (Filters + Actions) */}
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between px-4 md:px-6 py-2 border-t border-gray-800 min-h-12 bg-black/20 gap-2 md:gap-4">
            {/* Category Filters - Displayed in Row 2 only on desktop (>= md) */}
            <div
              role="group"
              aria-label="Category filters"
              className="hidden md:flex items-center gap-1 overflow-x-auto no-scrollbar mask-fade-right"
            >
              <button
                type="button"
                data-tag=""
                aria-pressed={isFilterTagNull}
                onClick={onFilterByTag}
                className={filterTagAllClasses}
              >
                All
              </button>
              {tagElements}
              {filterTag !== null && (
                <button
                  type="button"
                  data-tag=""
                  onClick={onFilterByTag}
                  className="min-h-[24px] inline-flex items-center px-3 py-1 text-xs font-medium text-gray-300 hover:text-white transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded"
                >
                  Reset
                </button>
              )}
            </div>

            {/* Actions - Anchored to the right using ml-auto */}
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-end gap-2 sm:gap-3 ml-auto flex-1 md:flex-initial min-w-0">
              {selected.length > 0 && (
                <div className="flex items-center gap-2 pr-2 sm:pr-3 sm:border-r border-gray-800 mr-0.5 sm:mr-1 min-w-0 max-w-full">
                  <div
                    data-selected-chips
                    className={cn(
                      'flex gap-1.5 overflow-x-auto no-scrollbar min-w-0',
                      selected.length > 2 && 'mask-fade-right pr-2',
                    )}
                  >
                    {selected.slice(0, 3).map((item) => (
                      <div
                        key={item}
                        className="min-h-[24px] pl-2 pr-0.5 flex items-center bg-gray-800 border border-gray-700 rounded-md text-[10px] text-gray-200 animate-fade-in gap-0.5 shrink-0"
                        title={item}
                      >
                        {item.length > 8 ? item.slice(0, 8) + '...' : item}
                        <button
                          type="button"
                          onClick={(e) => {
                            const remaining = selected.length - 1
                            const chipWrapper = e.currentTarget.closest('[data-selected-chips]')
                            setSelectionAnnouncement(`Removed ${item} from selection`)
                            onSelect(item)
                            requestAnimationFrame(() => {
                              if (remaining > 0) {
                                const nextBtn =
                                  chipWrapper?.querySelector<HTMLButtonElement>('button')
                                nextBtn?.focus()
                              } else {
                                focusFallback()
                              }
                            })
                          }}
                          className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center text-gray-300 hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-sm"
                          aria-label={`Remove ${item}`}
                          title={`Remove ${item}`}
                        >
                          <XMarkIcon className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                    {selected.length > 3 && (
                      <div
                        className="min-h-[24px] px-1.5 flex items-center bg-gray-900 border border-gray-800 rounded-md text-[10px] text-gray-300 shrink-0"
                        title={selected.slice(3).join(', ')}
                        aria-label={`${selected.length - 3} more selected: ${selected.slice(3).join(', ')}`}
                      >
                        +{selected.length - 3}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectionAnnouncement('Cleared all selected biomarkers')
                      onClearSelection()
                      focusFallback()
                    }}
                    className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center p-1 text-gray-300 hover:text-red-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded transition-colors shrink-0"
                    title="Clear Selection"
                    aria-label="Clear all selected items"
                  >
                    <TrashIcon className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}
              <span className="sr-only" aria-live="polite">
                {selectionAnnouncement}
              </span>

              <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                <AnalyzeMenu
                  selectedCount={selected.length}
                  filterTag={filterTag}
                  onVisualize={onVisualize}
                  onPValue={onPValue}
                  isMatrixViewOpen={isMatrixViewOpen}
                  onToggleMatrixView={onToggleMatrixView}
                  isNetworkViewOpen={isNetworkViewOpen}
                  onToggleNetworkView={onToggleNetworkView}
                  isEvolutionViewOpen={isEvolutionViewOpen}
                  onToggleEvolutionView={onToggleEvolutionView}
                  onOpenClustering={onOpenClustering}
                  onSupplementCorrelation={onSupplementCorrelation}
                />

                {/* Ask AI - Text label hidden below md to save space */}
                <button
                  type="button"
                  onClick={isAsking ? abortInFlightAI : onAskAI}
                  disabled={!isAsking && selected.length === 0}
                  aria-busy={isAsking}
                  className={cn(
                    'min-w-[28px] min-h-[28px] flex items-center justify-center gap-1.5 p-1.5 md:px-4 md:py-1.5 rounded-lg text-xs font-semibold transition-all shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400',
                    'border border-gray-700 text-gray-300 hover:text-white hover:border-gray-500',
                    'disabled:opacity-30 disabled:cursor-not-allowed',
                  )}
                  title={
                    isAsking
                      ? 'Cancel AI analysis'
                      : selected.length === 0
                        ? 'Select at least 1 biomarker to ask AI'
                        : 'Ask AI about selected biomarkers'
                  }
                  aria-label={isAsking ? 'Analyzing biomarkers — click to cancel' : 'Ask AI'}
                >
                  {isAsking ? (
                    <>
                      <span className="motion-reduce:hidden flex items-center">
                        <Spinner />
                      </span>
                      <XMarkIcon
                        className="hidden motion-reduce:inline h-4 w-4 text-red-300"
                        aria-hidden="true"
                      />
                    </>
                  ) : (
                    <SparklesIcon className="h-4 w-4 text-blue-400" aria-hidden="true" />
                  )}
                  <span className="hidden md:inline">{isAsking ? 'Cancel AI' : 'Ask AI'}</span>
                </button>

                {/* Quick Notes - Positioned immediately on the right side of Ask AI */}
                <button
                  type="button"
                  onClick={handleOpenNoteEditor}
                  className={cn(
                    'min-w-[28px] min-h-[28px] flex items-center justify-center gap-1.5 p-1.5 md:px-4 md:py-1.5 rounded-lg text-xs font-semibold transition-all shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400',
                    'border border-gray-700 text-gray-300 hover:text-white hover:border-gray-500',
                  )}
                  title="Quick Notes"
                  aria-label="Quick Notes"
                >
                  <DocumentTextIcon className="h-4 w-4 text-blue-400" aria-hidden="true" />
                  <span className="hidden md:inline">Notes</span>
                </button>

                {/* Export TSV - Positioned immediately after Notes */}
                <button
                  type="button"
                  onClick={handleExportTsv}
                  disabled={!exportTsvHandler.fn}
                  className={cn(
                    'min-w-[28px] min-h-[28px] flex items-center justify-center gap-1.5 p-1.5 md:px-4 md:py-1.5 rounded-lg text-xs font-semibold transition-all shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400',
                    isExported
                      ? 'border border-green-600 text-green-300 bg-green-900/20'
                      : 'border border-gray-700 text-gray-300 hover:text-white hover:border-gray-500',
                    'disabled:opacity-30 disabled:cursor-not-allowed',
                  )}
                  title={
                    exportTsvHandler.fn
                      ? isExported
                        ? 'Exported TSV'
                        : 'Export visible biomarkers as TSV'
                      : 'Export unavailable in this view or when no rows are visible'
                  }
                  aria-label={
                    isExported ? 'Exported biomarkers as TSV' : 'Export visible biomarkers as TSV'
                  }
                >
                  {isExported ? (
                    <CheckIcon className="h-4 w-4 text-green-400" aria-hidden="true" />
                  ) : (
                    <ArrowDownTrayIcon className="h-4 w-4 text-blue-400" aria-hidden="true" />
                  )}
                  <span className="hidden md:inline">
                    {isExported ? 'Exported!' : 'Export TSV'}
                  </span>
                </button>
              </div>
              <span className="sr-only" aria-live="polite">
                {isExported ? 'Biomarkers exported as TSV' : ''}
              </span>
            </div>
          </div>
        </header>

        {askError && (
          <div
            role="alert"
            className="fixed bottom-4 left-4 right-4 sm:left-auto z-50 max-w-[calc(100vw-2rem)] sm:max-w-md flex items-start justify-between gap-3 px-4 py-3 bg-red-950/95 border border-red-700 text-red-100 rounded-lg shadow-xl text-sm"
          >
            <span className="break-words min-w-0">{askError}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              {selected.length > 0 && (
                <button
                  type="button"
                  onClick={onAskAI}
                  className="min-h-[24px] px-2 py-0.5 text-xs font-medium bg-red-800/80 hover:bg-red-700 text-red-100 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                >
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setAskError(null)
                  focusFallback()
                }}
                className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center text-red-200 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400 rounded"
                aria-label="Dismiss AI error"
                title="Dismiss"
              >
                <XMarkIcon className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {hasGistViewerMounted && (
          <ErrorBoundary
            variant="inline"
            onReset={() => setIsGistViewerOpen(false)}
            resetLabel="Dismiss"
          >
            <React.Suspense
              fallback={
                <FloatingStatusToast
                  label="Loading history..."
                  className={askError ? 'bottom-20' : 'bottom-4'}
                />
              }
            >
              <GistViewer isOpen={isGistViewerOpen} onClose={() => setIsGistViewerOpen(false)} />
            </React.Suspense>
          </ErrorBoundary>
        )}

        {hasNoteEditorMounted && (
          <ErrorBoundary
            variant="inline"
            onReset={() => setIsNoteEditorOpen(false)}
            resetLabel="Dismiss"
          >
            <React.Suspense
              fallback={
                <FloatingStatusToast
                  label="Loading notes..."
                  className={askError ? 'bottom-20' : 'bottom-4'}
                />
              }
            >
              <NoteEditor isOpen={isNoteEditorOpen} onClose={() => setIsNoteEditorOpen(false)} />
            </React.Suspense>
          </ErrorBoundary>
        )}

        {(canvasText !== null || hasAIDrawerMounted) && (
          <ErrorBoundary variant="inline" onReset={handleCloseAIDrawer} resetLabel="Dismiss">
            <React.Suspense
              fallback={
                <FloatingStatusToast
                  label="Loading AI analysis..."
                  className={askError ? 'bottom-20' : 'bottom-4'}
                />
              }
            >
              <AskAIDrawer
                canvasText={canvasText}
                selected={askedBiomarkers}
                gistToken={gistToken}
                onClose={handleCloseAIDrawer}
              />
            </React.Suspense>
          </ErrorBoundary>
        )}

        {(show || hasMobileDrawerMounted) && (
          <ErrorBoundary variant="inline" onReset={handleCloseMobileDrawer} resetLabel="Dismiss">
            <React.Suspense
              fallback={
                <FloatingStatusToast
                  label="Loading menu..."
                  className={askError ? 'bottom-20' : 'bottom-4'}
                />
              }
            >
              <MobileMenuDrawer
                show={show}
                onClose={handleCloseMobileDrawer}
                filterText={filterText}
                onTextChange={onTextChange}
                onClearSearch={onClearSearch}
                isFilterTagNull={isFilterTagNull}
                onFilterByTag={onFilterByTag}
                selectedCount={selected.length}
                onVisualize={onVisualize}
                onPValue={onPValue}
                isMatrixViewOpen={isMatrixViewOpen}
                onToggleMatrixView={onToggleMatrixView}
                filterTag={filterTag}
                isNetworkViewOpen={isNetworkViewOpen}
                onToggleNetworkView={onToggleNetworkView}
                isEvolutionViewOpen={isEvolutionViewOpen}
                onToggleEvolutionView={onToggleEvolutionView}
                onOpenClustering={onOpenClustering}
                onSupplementCorrelation={onSupplementCorrelation}
                onAskAI={onAskAI}
                onCancelAI={abortInFlightAI}
                isAsking={isAsking}
                onOpenNoteEditor={handleOpenNoteEditor}
                onExportTsv={handleExportTsv}
                showRecords={showRecords}
                onShowRecordsChange={onShowRecordsChange}
                showOrigColumns={showOrigColumns}
                onOriginValueToggle={onOriginValueToggle}
                averageCount={averageCount}
                onAverageCount={onAverageCount}
                onOpenHistory={handleOpenHistory}
              />
            </React.Suspense>
          </ErrorBoundary>
        )}
      </>
    )
  },
)
