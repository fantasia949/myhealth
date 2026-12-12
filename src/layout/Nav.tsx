import React, { Fragment } from 'react'
import cn from 'classnames'
import { Popover, Transition } from '@headlessui/react'
import {
  Bars3Icon,
  XMarkIcon,
  MagnifyingGlassIcon,
  TrashIcon,
  CalendarIcon,
  ChartBarIcon,
  ClockIcon,
  ChevronDownIcon,
  BeakerIcon,
  SparklesIcon,
  ArrowLeftIcon,
  DocumentTextIcon,
} from '@heroicons/react/24/outline'
import { tags } from '../processors'
import { askBiomarkerAnalysis } from '../features/ai/askBiomarkerAnalysis'
import { useAtom, useAtomValue } from 'jotai'
import {
  visibleDataAtom,
  dataAtom,
  aiKeyAtom,
  gistTokenAtom,
  aiModelAtom,
  rankedDataMapAtom,
  nonInferredDataAtom,
  noteValuesAtom,
  averageCountAtom,
} from '../atom/dataAtom'
import { Spinner } from '../components/ui/Spinner'
import AskAIDrawer from '../features/ai/AskAIDrawer'
import MobileMenuDrawer from './MobileMenuDrawer'
import type { NoteRecord } from '../types/notes'

type NavProps = {
  selected: string[]
  onSelect: (name: string) => void
  onClearSelection: () => void
  filterText: string
  filterTag: string | null
  showRecords: number
  onShowRecordsChange: (e: React.ChangeEvent<HTMLSelectElement>) => void
  onTextChange: (e: React.ChangeEvent<HTMLInputElement>) => void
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
    onTextChange,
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
    const [averageCount, setAverageCount] = useAtom(averageCountAtom)
    const key = useAtomValue(aiKeyAtom)
    const model = useAtomValue(aiModelAtom)
    const gistToken = useAtomValue(gistTokenAtom)
    const data = useAtomValue(visibleDataAtom)
    const fullData = useAtomValue(dataAtom)
    const nonInferredData = useAtomValue(nonInferredDataAtom)
    const noteValues = useAtomValue(noteValuesAtom) as NoteRecord[]
    const rankedDataMap = useAtomValue(rankedDataMapAtom)

    // Optimization: Pre-calculate unique supplements for the dropdown
    const uniqueSupplements = React.useMemo(() => {
      const supps = new Set<string>()
      for (let i = 0; i < noteValues.length; i++) {
        const note = noteValues[i]
        if (note && note.supps) {
          for (let j = 0; j < note.supps.length; j++) {
            supps.add(note.supps[j])
          }
        }
      }
      const arr = new Array<string>(supps.size)
      let idx = 0
      for (const s of supps) {
        arr[idx++] = s
      }
      return arr.sort()
    }, [noteValues])

    const [show, setShow] = React.useState(false)
    const [isAsking, setIsAsking] = React.useState(false)
    const [isScrolled, setIsScrolled] = React.useState(false)
    const searchInputRef = React.useRef<HTMLInputElement>(null)

    // Optimization: Memoize tag buttons to prevent re-rendering on every keystroke
    const tagElements = React.useMemo(() => {
      // Optimization: Replace chained .map() with classic for-loop and push to avoid holey arrays
      const elements: React.JSX.Element[] = []
      for (let i = 0; i < tags.length; i++) {
        const tag = tags[i]
        const isSelectedTag = filterTag == tag
        elements.push(
          <button
            key={tag}
            type="button"
            data-tag={tag}
            onClick={onFilterByTag}
            className={cn(
              'px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap',
              isSelectedTag
                ? 'bg-accent text-white shadow-sm shadow-accent/20'
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/50',
            )}
          >
            {tag.slice(2)}
          </button>,
        )
      }
      return elements
    }, [filterTag, onFilterByTag])

    // Optimization: Memoize popup tag buttons to prevent re-rendering
    const popupTagElements = React.useMemo(() => {
      // Optimization: Replace chained .map() with classic for-loop and push to avoid holey arrays
      const elements: React.JSX.Element[] = []
      for (let i = 0; i < tags.length; i++) {
        const tag = tags[i]
        const isSelectedTag = filterTag == tag
        elements.push(
          <button
            key={tag}
            type="button"
            data-tag={tag}
            onClick={(e) => {
              onFilterByTag(e)
              setShow(false)
            }}
            className={cn(
              'px-4 py-2 rounded-lg text-sm font-medium transition-all',
              isSelectedTag
                ? 'bg-accent text-white shadow-lg shadow-accent/20'
                : 'bg-gray-900 text-gray-400 border border-gray-800 hover:bg-gray-800',
            )}
          >
            {tag.slice(2)}
          </button>,
        )
      }
      return elements
    }, [filterTag, onFilterByTag])

    // Pre-calculate filterTag checks outside JSX
    const isFilterTagNull = filterTag === null
    const filterTagAllClasses = cn(
      'px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap',
      isFilterTagNull
        ? 'bg-accent text-white shadow-sm shadow-accent/20'
        : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/50',
    )

    // Submenu state for Analyze Popover
    const [activeSubMenu, setActiveSubMenu] = React.useState<'main' | 'supplements'>('main')

    React.useEffect(() => {
      const handleScroll = () => {
        setIsScrolled(window.scrollY > 10)
      }
      window.addEventListener('scroll', handleScroll)
      return () => window.removeEventListener('scroll', handleScroll)
    }, [])

    React.useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (
          e.key === '/' &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          !['INPUT', 'TEXTAREA', 'SELECT'].includes(
            (document.activeElement as HTMLElement)?.tagName,
          )
        ) {
          e.preventDefault()
          searchInputRef.current?.focus()
        }
      }
      window.addEventListener('keydown', handleKeyDown)
      return () => window.removeEventListener('keydown', handleKeyDown)
    }, [])

    const [canvasText, setCanvasText] = React.useState<string | null>(null)

    const onAskAI = React.useCallback(async () => {
      if (selected.length === 0) {
        return
      }
      setIsAsking(true)

      try {
        const text = await askBiomarkerAnalysis({
          selected,
          visibleData: data,
          fullData,
          nonInferredData,
          rankedDataMap,
          apiKey: key,
          model,
          filterTag,
        })
        setCanvasText(text)
      } catch (err) {
        console.error(err)
        alert(err)
      } finally {
        setIsAsking(false)
      }
    }, [selected, data, filterTag, key, model, fullData, nonInferredData, rankedDataMap])

    const [isGistViewerOpen, setIsGistViewerOpen] = React.useState(false)
    const [hasGistViewerMounted, setHasGistViewerMounted] = React.useState(false)

    const [isNoteEditorOpen, setIsNoteEditorOpen] = React.useState(false)
    const [hasNoteEditorMounted, setHasNoteEditorMounted] = React.useState(false)

    const handleCloseAIDrawer = React.useCallback(() => {
      setCanvasText(null)
    }, [])

    const handleOpenNoteEditor = React.useCallback(() => {
      setIsNoteEditorOpen(true)
      setHasNoteEditorMounted(true)
    }, [])

    const handleOpenHistory = React.useCallback(() => {
      setIsGistViewerOpen(true)
      setHasGistViewerMounted(true)
    }, [])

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
              'bg-dark-accent/90 backdrop-blur-md': !isScrolled,
              'bg-dark-accent-solid': isScrolled,
            },
          )}
        >
          {/* Row 1: Identity + Global Controls */}
          <div className="flex items-center justify-between px-6 py-2 h-14 gap-4">
            <div className="flex items-center gap-8 flex-1 min-w-0">
              {/* Branding - Hidden below md breakpoint to save space */}
              <div className="hidden md:flex items-center gap-2 shrink-0">
                <BeakerIcon className="h-6 w-6 text-accent" />
                <span className="text-lg font-bold tracking-tight text-white">MyHealth</span>
              </div>

              {/* Category Filters - Moved to Row 1 on mobile/tablet (< md) */}
              <div className="flex md:hidden items-center gap-1 overflow-x-auto no-scrollbar mask-fade-right flex-1 min-w-0">
                <button
                  type="button"
                  data-tag=""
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
                    className="px-3 py-1 text-xs font-medium text-gray-500 hover:text-accent transition-colors"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="max-w-md w-full hidden md:block">
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-500 group-focus-within:text-accent transition-colors">
                    <MagnifyingGlassIcon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <input
                    id="search-biomarkers"
                    ref={searchInputRef}
                    type="search"
                    value={filterText}
                    onChange={onTextChange}
                    placeholder="Search biomarkers..."
                    className="block w-full bg-gray-900/50 border border-gray-700 rounded-lg py-1.5 pl-9 pr-12 text-sm placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent transition-all"
                  />
                  <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                    <kbd className="hidden sm:inline-flex items-center px-1.5 font-sans text-[10px] font-medium text-gray-500 border border-gray-700 rounded bg-gray-800">
                      /
                    </kbd>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-6 shrink-0">
              {/* View Controls */}
              <div className="hidden lg:flex items-center gap-4">
                <div className="flex items-center gap-2 text-gray-400">
                  <CalendarIcon className="h-4 w-4" />
                  <select
                    id="show-records"
                    aria-label="Record range"
                    className="bg-transparent text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded px-1 focus:text-white cursor-pointer hover:text-gray-200 transition-colors"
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

                <div className="flex items-center gap-2 text-gray-400 border-l border-gray-700 pl-4">
                  <ChartBarIcon className="h-4 w-4" />
                  <select
                    id="average-count"
                    aria-label="Average mode"
                    className="bg-transparent text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded px-1 focus:text-white cursor-pointer hover:text-gray-200 transition-colors"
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
                  className="flex items-center gap-2 text-gray-400 hover:text-white text-xs font-medium border-l border-gray-700 pl-4 transition-colors"
                >
                  <ClockIcon className="h-4 w-4" />
                  History
                </button>
              </div>

              <button
                type="button"
                className="lg:hidden p-2 text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg hover:bg-gray-800"
                onClick={() => setShow(true)}
                aria-label="Open menu"
                title="Open menu"
              >
                <Bars3Icon className="h-6 w-6" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Row 2: Context (Filters + Actions) */}
          <div className="flex items-center justify-between px-6 py-2 border-t border-gray-800 h-12 bg-black/20 gap-4">
            {/* Category Filters - Displayed in Row 2 only on desktop (>= md) */}
            <div className="hidden md:flex items-center gap-1 overflow-x-auto no-scrollbar mask-fade-right">
              <button
                type="button"
                data-tag=""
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
                  className="px-3 py-1 text-xs font-medium text-gray-500 hover:text-accent transition-colors"
                >
                  Reset
                </button>
              )}
            </div>

            {/* Actions - Anchored to the right using ml-auto */}
            <div className="flex items-center gap-3 ml-auto shrink-0">
              {selected.length > 0 && (
                <div className="flex items-center gap-2 pr-3 border-r border-gray-800 mr-1">
                  <div className="flex gap-1.5">
                    {selected.slice(0, 3).map((item) => (
                      <div
                        key={item}
                        className="h-5 px-2 flex items-center bg-gray-800 border border-gray-700 rounded-md text-[10px] text-gray-400 animate-fade-in gap-1"
                        title={item}
                      >
                        {item.length > 8 ? item.slice(0, 8) + '...' : item}
                        <button
                          type="button"
                          onClick={() => onSelect(item)}
                          className="ml-1 text-gray-500 hover:text-accent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-sm"
                          aria-label={`Remove ${item}`}
                          title={`Remove ${item}`}
                        >
                          <XMarkIcon className="h-2.5 w-2.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                    {selected.length > 3 && (
                      <div className="h-5 px-1 flex items-center bg-gray-900 border border-gray-800 rounded-md text-[10px] text-gray-500">
                        +{selected.length - 3}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onClearSelection}
                    className="p-1 text-gray-500 hover:text-red-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded transition-colors"
                    title="Clear Selection"
                    aria-label="Clear all selected items"
                  >
                    <TrashIcon className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* Analyze Popover with 2-Step Submenu Flow */}
              <Popover className="relative">
                {({ open, close }) => (
                  <>
                    <Popover.Button
                      onClick={() => setActiveSubMenu('main')}
                      className={cn(
                        'flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold transition-all',
                        'bg-accent text-white hover:bg-accent/90 shadow-sm shadow-accent/20',
                        'disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none',
                      )}
                    >
                      Analyze
                      <ChevronDownIcon
                        className={cn('h-3.5 w-3.5 transition-transform', open ? 'rotate-180' : '')}
                      />
                    </Popover.Button>

                    <Transition
                      as={Fragment}
                      enter="transition ease-out duration-100"
                      enterFrom="transform opacity-0 scale-95"
                      enterTo="transform opacity-100 scale-100"
                      leave="transition ease-in duration-75"
                      leaveFrom="transform opacity-100 scale-100"
                      leaveTo="transform opacity-0 scale-95"
                    >
                      <Popover.Panel className="absolute right-0 mt-2 w-64 origin-top-right bg-gray-900 border border-gray-800 rounded-xl shadow-2xl focus:outline-none z-30 p-1.5">
                        {(() => {
                          if (activeSubMenu === 'main') {
                            return (
                              <div className="space-y-1">
                                <div className="px-3 py-2 mb-1 text-[10px] font-bold text-gray-500 uppercase tracking-wider border-b border-gray-800/30">
                                  Selected Markers ({selected.length})
                                </div>

                                <button
                                  onClick={() => {
                                    onVisualize()
                                    close()
                                  }}
                                  disabled={selected.length === 0}
                                  className={cn(
                                    'flex w-full items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors text-left',
                                    'text-gray-300 hover:bg-gray-800/80 hover:text-white',
                                    'disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-300',
                                  )}
                                >
                                  <ChartBarIcon className="h-4 w-4 text-accent" />
                                  Visualize Selection
                                </button>

                                <button
                                  onClick={() => {
                                    onPValue()
                                    close()
                                  }}
                                  disabled={selected.length !== 2}
                                  className={cn(
                                    'flex w-full items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors text-left',
                                    'text-gray-300 hover:bg-gray-800/80 hover:text-white',
                                    'disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-300',
                                  )}
                                >
                                  <BeakerIcon className="h-4 w-4 text-accent" />
                                  Calculate P-Value
                                </button>

                                <div className="px-3 py-2 mt-2 mb-1 text-[10px] font-bold text-gray-500 uppercase tracking-wider border-t border-b border-gray-800/30">
                                  Global Analysis
                                </div>

                                <button
                                  onClick={() => {
                                    onToggleMatrixView()
                                    close()
                                  }}
                                  disabled={filterTag == null}
                                  aria-pressed={isMatrixViewOpen}
                                  className={cn(
                                    'flex w-full items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors text-left',
                                    'text-gray-300 hover:bg-gray-800/80 hover:text-white',
                                    isMatrixViewOpen ? 'text-accent font-semibold' : '',
                                    'disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-300',
                                  )}
                                >
                                  <div
                                    className={cn(
                                      'h-1.5 w-1.5 rounded-full bg-accent transition-all',
                                      isMatrixViewOpen
                                        ? 'scale-100 opacity-100'
                                        : 'scale-0 opacity-0',
                                    )}
                                  />
                                  Correlation Matrix
                                </button>

                                <button
                                  onClick={() => {
                                    onToggleNetworkView()
                                    close()
                                  }}
                                  aria-pressed={isNetworkViewOpen}
                                  className={cn(
                                    'flex w-full items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors text-left',
                                    'text-gray-300 hover:bg-gray-800/80 hover:text-white',
                                    isNetworkViewOpen ? 'text-accent font-semibold' : '',
                                  )}
                                >
                                  <div
                                    className={cn(
                                      'h-1.5 w-1.5 rounded-full bg-accent transition-all',
                                      isNetworkViewOpen
                                        ? 'scale-100 opacity-100'
                                        : 'scale-0 opacity-0',
                                    )}
                                  />
                                  Chord Diagram
                                </button>

                                {onToggleEvolutionView && (
                                  <button
                                    onClick={() => {
                                      onToggleEvolutionView()
                                      close()
                                    }}
                                    aria-pressed={!!isEvolutionViewOpen}
                                    className={cn(
                                      'flex w-full items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors text-left',
                                      'text-gray-300 hover:bg-gray-800/80 hover:text-white',
                                      isEvolutionViewOpen ? 'text-accent font-semibold' : '',
                                    )}
                                  >
                                    <div
                                      className={cn(
                                        'h-1.5 w-1.5 rounded-full bg-accent transition-all',
                                        isEvolutionViewOpen
                                          ? 'scale-100 opacity-100'
                                          : 'scale-0 opacity-0',
                                      )}
                                    />
                                    Evolution Matrix
                                  </button>
                                )}

                                {onOpenClustering && (
                                  <button
                                    onClick={() => {
                                      onOpenClustering()
                                      close()
                                    }}
                                    className={cn(
                                      'flex w-full items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors text-left',
                                      'text-gray-300 hover:bg-gray-800/80 hover:text-white',
                                    )}
                                  >
                                    <SparklesIcon className="h-4 w-4 text-purple-400" />
                                    Detect Phases
                                  </button>
                                )}

                                <div className="h-px bg-gray-800/40 my-1 mx-2" />

                                <button
                                  onClick={() => setActiveSubMenu('supplements')}
                                  className={cn(
                                    'flex w-full items-center justify-between px-3 py-2 rounded-lg text-xs transition-colors text-left',
                                    'text-gray-300 hover:bg-gray-800/80 hover:text-white',
                                  )}
                                >
                                  <div className="flex items-center gap-2.5">
                                    <SparklesIcon className="h-4 w-4 text-purple-400" />
                                    Correlate supplement...
                                  </div>
                                  <ChevronDownIcon className="h-3 w-3 -rotate-90" />
                                </button>
                              </div>
                            )
                          }

                          return (
                            <div className="space-y-1">
                              <button
                                onClick={() => setActiveSubMenu('main')}
                                className="flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-bold text-gray-400 hover:text-white transition-colors"
                              >
                                <ArrowLeftIcon className="h-3 w-3" />
                                Back
                              </button>

                              <div className="px-3 py-1 mb-1 text-[10px] font-bold text-gray-500 uppercase tracking-wider border-b border-gray-800/30">
                                Select Supplement
                              </div>

                              <div className="max-h-56 overflow-y-auto no-scrollbar space-y-0.5">
                                {uniqueSupplements.map((supp) => (
                                  <button
                                    key={supp}
                                    onClick={() => {
                                      onSupplementCorrelation(supp)
                                      close()
                                    }}
                                    className="flex w-full items-center px-3 py-2 rounded-lg text-xs text-gray-300 hover:bg-gray-800 hover:text-white transition-colors text-left"
                                  >
                                    {supp}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )
                        })()}
                      </Popover.Panel>
                    </Transition>
                  </>
                )}
              </Popover>

              {/* Ask AI - Text label hidden below md to save space */}
              <button
                type="button"
                onClick={onAskAI}
                disabled={isAsking || selected.length === 0}
                className={cn(
                  'flex items-center justify-center gap-1.5 p-1.5 md:px-4 md:py-1.5 rounded-lg text-xs font-semibold transition-all shrink-0',
                  'border border-gray-700 text-gray-300 hover:text-white hover:border-gray-500',
                  'disabled:opacity-30 disabled:cursor-not-allowed',
                )}
                title="Ask AI about selected biomarkers"
              >
                {isAsking ? <Spinner /> : <SparklesIcon className="h-3.5 w-3.5 text-accent" />}
                <span className="hidden md:inline">Ask AI</span>
              </button>

              {/* Quick Notes - Positioned immediately on the right side of Ask AI */}
              <button
                type="button"
                onClick={handleOpenNoteEditor}
                className={cn(
                  'flex items-center justify-center gap-1.5 p-1.5 md:px-4 md:py-1.5 rounded-lg text-xs font-semibold transition-all shrink-0',
                  'border border-gray-700 text-gray-300 hover:text-white hover:border-gray-500',
                )}
                title="Quick Notes"
                aria-label="Quick Notes"
              >
                <DocumentTextIcon className="h-3.5 w-3.5 text-accent" />
                <span className="hidden md:inline">Notes</span>
              </button>
            </div>
          </div>
        </header>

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
          {hasGistViewerMounted && (
            <GistViewer isOpen={isGistViewerOpen} onClose={() => setIsGistViewerOpen(false)} />
          )}
          {hasNoteEditorMounted && (
            <NoteEditor isOpen={isNoteEditorOpen} onClose={() => setIsNoteEditorOpen(false)} />
          )}
        </React.Suspense>

        <AskAIDrawer
          canvasText={canvasText}
          selected={selected}
          gistToken={gistToken}
          onClose={handleCloseAIDrawer}
        />

        <MobileMenuDrawer
          show={show}
          onClose={() => setShow(false)}
          filterText={filterText}
          onTextChange={onTextChange}
          isFilterTagNull={isFilterTagNull}
          onFilterByTag={onFilterByTag}
          popupTagElements={popupTagElements}
          selectedCount={selected.length}
          onVisualize={onVisualize}
          isMatrixViewOpen={isMatrixViewOpen}
          onToggleMatrixView={onToggleMatrixView}
          filterTag={filterTag}
          isNetworkViewOpen={isNetworkViewOpen}
          onToggleNetworkView={onToggleNetworkView}
          isEvolutionViewOpen={isEvolutionViewOpen}
          onToggleEvolutionView={onToggleEvolutionView}
          onOpenClustering={onOpenClustering}
          onAskAI={onAskAI}
          isAsking={isAsking}
          onOpenNoteEditor={handleOpenNoteEditor}
          showRecords={showRecords}
          onShowRecordsChange={onShowRecordsChange}
          averageCount={averageCount}
          onAverageCount={onAverageCount}
          onOpenHistory={handleOpenHistory}
        />
      </>
    )
  },
)
