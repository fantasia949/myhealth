import React, { Fragment, useEffect, useState, useSyncExternalStore } from 'react'
import cn from 'classnames'
import { Dialog, Transition } from '@headlessui/react'
import { useAtomValue } from 'jotai'
import {
  XMarkIcon,
  MagnifyingGlassIcon,
  CalendarIcon,
  ChartBarIcon,
  ClockIcon,
  BeakerIcon,
  SparklesIcon,
  DocumentTextIcon,
  ArrowDownTrayIcon,
  ArrowLeftIcon,
} from '@heroicons/react/24/outline'
import { uniqueSupplementsAtom, exportTsvHandlerAtom } from '../atom/dataAtom'
import { stripTagPrefix } from '../utils/format'
import { tags } from '../processors'
import { Spinner } from '../components/ui/Spinner'

const subscribeLgMediaQuery = (callback: () => void) => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {}
  }
  const mq = window.matchMedia('(min-width: 1024px)')
  mq.addEventListener('change', callback)
  return () => mq.removeEventListener('change', callback)
}

const getLgMatches = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(min-width: 1024px)').matches
    : false

interface MobileMenuDrawerProps {
  show: boolean
  onClose: () => void
  filterText: string
  onTextChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  onClearSearch?: () => void
  isFilterTagNull: boolean
  onFilterByTag: (e: React.MouseEvent<HTMLElement>) => void
  selectedCount: number
  onVisualize: () => void
  onPValue: () => void
  isMatrixViewOpen: boolean
  onToggleMatrixView: () => void
  filterTag: string | null
  isNetworkViewOpen: boolean
  onToggleNetworkView: () => void
  isEvolutionViewOpen?: boolean
  onToggleEvolutionView?: () => void
  onOpenClustering?: () => void
  onSupplementCorrelation: (name: string) => void
  onAskAI: () => void
  onCancelAI?: () => void
  isAsking: boolean
  onOpenNoteEditor: () => void
  onExportTsv?: () => void
  showRecords: number
  onShowRecordsChange: (e: React.ChangeEvent<HTMLSelectElement>) => void
  showOrigColumns?: boolean
  onOriginValueToggle?: (checked: boolean) => void
  averageCount: string
  onAverageCount: (e: React.ChangeEvent<HTMLSelectElement>) => void
  onOpenHistory: () => void
}

export default React.memo(function MobileMenuDrawer({
  show,
  onClose,
  filterText,
  onTextChange,
  onClearSearch,
  isFilterTagNull,
  onFilterByTag,
  selectedCount,
  onVisualize,
  onPValue,
  isMatrixViewOpen,
  onToggleMatrixView,
  filterTag,
  isNetworkViewOpen,
  onToggleNetworkView,
  isEvolutionViewOpen,
  onToggleEvolutionView,
  onOpenClustering,
  onSupplementCorrelation,
  onAskAI,
  onCancelAI,
  isAsking,
  onOpenNoteEditor,
  onExportTsv,
  showRecords,
  onShowRecordsChange,
  showOrigColumns = false,
  onOriginValueToggle,
  averageCount,
  onAverageCount,
  onOpenHistory,
}: MobileMenuDrawerProps) {
  const uniqueSupplements = useAtomValue(uniqueSupplementsAtom)
  const exportTsvHandler = useAtomValue(exportTsvHandlerAtom)
  const [showSupplements, setShowSupplements] = useState(false)

  const isDesktop = useSyncExternalStore(subscribeLgMediaQuery, getLgMatches, () => false)
  const effectiveShow = show && !isDesktop
  if (isDesktop && showSupplements) {
    setShowSupplements(false)
  }

  const pendingActionRef = React.useRef<(() => void) | null>(null)
  const searchInputRef = React.useRef<HTMLInputElement>(null)

  const handleCloseDrawer = () => {
    pendingActionRef.current = null
    setShowSupplements(false)
    onClose()
  }

  const runAfterDrawerClose = (action: () => void) => {
    pendingActionRef.current = action
    setShowSupplements(false)
    onClose()
  }

  useEffect(() => {
    if (show && isDesktop) {
      pendingActionRef.current = null
      onClose()
    }
  }, [show, isDesktop, onClose])

  return (
    <Transition.Root
      show={effectiveShow}
      as={Fragment}
      beforeEnter={() => {
        pendingActionRef.current = null
      }}
      afterLeave={() => {
        setShowSupplements(false)
        const pendingAction = pendingActionRef.current
        pendingActionRef.current = null
        pendingAction?.()
      }}
    >
      <Dialog as="div" className="relative z-50 lg:hidden" onClose={handleCloseDrawer}>
        <Transition.Child
          as={Fragment}
          enter="ease-in-out duration-500"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in-out duration-500"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" />
        </Transition.Child>

        <div className="fixed inset-0 overflow-hidden">
          <div className="absolute inset-0 overflow-hidden">
            <div className="pointer-events-none fixed inset-y-0 right-0 flex max-w-full pl-10">
              <Transition.Child
                as={Fragment}
                enter="transform transition ease-in-out duration-500 sm:duration-700"
                enterFrom="translate-x-full"
                enterTo="translate-x-0"
                leave="transform transition ease-in-out duration-500 sm:duration-700"
                leaveFrom="translate-x-0"
                leaveTo="translate-x-full"
              >
                <Dialog.Panel
                  id="mobile-menu-drawer"
                  className="pointer-events-auto w-screen max-w-md"
                >
                  <div className="flex h-full flex-col overflow-y-scroll bg-dark-bg shadow-2xl border-l border-gray-800 no-scrollbar">
                    <div className="px-6 py-6 border-b border-gray-800">
                      <div className="flex items-center justify-between">
                        <Dialog.Title className="text-lg font-bold text-white flex items-center gap-2">
                          <BeakerIcon className="h-5 w-5 text-blue-400" aria-hidden="true" />
                          MyHealth
                        </Dialog.Title>
                        <button
                          type="button"
                          className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center rounded-md text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          onClick={handleCloseDrawer}
                          aria-label="Close menu"
                          title="Close menu"
                        >
                          <XMarkIcon className="h-6 w-6" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="mt-6">
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                            <MagnifyingGlassIcon className="h-4 w-4" aria-hidden="true" />
                          </div>
                          <input
                            ref={searchInputRef}
                            type="search"
                            aria-label="Search biomarkers"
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
                            className="block w-full bg-gray-900 border border-gray-700 rounded-lg py-2 pl-9 pr-9 text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
                          />
                          {filterText && onClearSearch && (
                            <button
                              type="button"
                              onClick={() => {
                                onClearSearch()
                                searchInputRef.current?.focus()
                              }}
                              aria-label="Clear search"
                              title="Clear search"
                              className="min-w-[24px] min-h-[24px] absolute inset-y-0 right-1.5 my-auto inline-flex items-center justify-center text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
                            >
                              <XMarkIcon className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex-1 px-6 py-8 space-y-10">
                      {/* Filters Section */}
                      <section>
                        <h3 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-4">
                          Categories
                        </h3>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            data-tag=""
                            aria-pressed={isFilterTagNull}
                            onClick={(e) => {
                              onFilterByTag(e)
                              handleCloseDrawer()
                            }}
                            className={cn(
                              'px-4 py-2 rounded-lg text-sm font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400',
                              isFilterTagNull
                                ? 'bg-accent text-white shadow-lg shadow-accent/20'
                                : 'bg-gray-900 text-gray-300 border border-gray-800 hover:bg-gray-800',
                            )}
                          >
                            All
                          </button>
                          {tags.map((tag) => {
                            const isSelectedTag = filterTag === tag
                            return (
                              <button
                                key={tag}
                                type="button"
                                data-tag={tag}
                                aria-pressed={isSelectedTag}
                                onClick={(e) => {
                                  onFilterByTag(e)
                                  handleCloseDrawer()
                                }}
                                className={cn(
                                  'px-4 py-2 rounded-lg text-sm font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400',
                                  isSelectedTag
                                    ? 'bg-accent text-white shadow-lg shadow-accent/20'
                                    : 'bg-gray-900 text-gray-300 border border-gray-800 hover:bg-gray-800',
                                )}
                              >
                                {stripTagPrefix(tag)}
                              </button>
                            )
                          })}
                        </div>
                      </section>

                      {/* Analyze Section */}
                      <section>
                        <h3 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-4">
                          Analyze
                        </h3>
                        <div className="grid grid-cols-1 gap-3">
                          <button
                            type="button"
                            onClick={() => runAfterDrawerClose(onVisualize)}
                            disabled={selectedCount === 0}
                            title={
                              selectedCount === 0
                                ? 'Select at least 1 biomarker to visualize'
                                : 'Visualize selected biomarkers'
                            }
                            className="flex items-center gap-3 px-4 py-3 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium text-gray-300 hover:bg-gray-800 disabled:opacity-30 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            <ChartBarIcon className="h-5 w-5 text-blue-400" aria-hidden="true" />
                            Visualize Selection ({selectedCount})
                          </button>
                          <button
                            type="button"
                            onClick={() => runAfterDrawerClose(onPValue)}
                            disabled={selectedCount !== 2}
                            title={
                              selectedCount !== 2
                                ? 'Select exactly 2 biomarkers to calculate p-value'
                                : 'Calculate p-value between selected biomarkers'
                            }
                            className="flex items-center gap-3 px-4 py-3 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium text-gray-300 hover:bg-gray-800 disabled:opacity-30 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            <BeakerIcon className="h-5 w-5 text-blue-400" aria-hidden="true" />
                            Calculate P-Value
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onToggleMatrixView()
                              handleCloseDrawer()
                            }}
                            disabled={filterTag === null}
                            title={
                              filterTag === null
                                ? 'Select a category filter to open Correlation Matrix'
                                : 'Toggle Correlation Matrix'
                            }
                            aria-pressed={isMatrixViewOpen}
                            className={cn(
                              'flex items-center gap-3 px-4 py-3 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium transition-colors disabled:opacity-30 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                              isMatrixViewOpen
                                ? 'text-blue-400 border-blue-400/30 bg-blue-500/10'
                                : 'text-gray-300',
                            )}
                          >
                            <span
                              className={cn(
                                'h-2 w-2 rounded-full',
                                isMatrixViewOpen ? 'bg-blue-400' : 'bg-gray-700',
                              )}
                              aria-hidden="true"
                            />
                            Correlation Matrix
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onToggleNetworkView()
                              handleCloseDrawer()
                            }}
                            aria-pressed={isNetworkViewOpen}
                            className={cn(
                              'flex items-center gap-3 px-4 py-3 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                              isNetworkViewOpen
                                ? 'text-blue-400 border-blue-400/30 bg-blue-500/10'
                                : 'text-gray-300',
                            )}
                          >
                            <span
                              className={cn(
                                'h-2 w-2 rounded-full',
                                isNetworkViewOpen ? 'bg-blue-400' : 'bg-gray-700',
                              )}
                              aria-hidden="true"
                            />
                            Chord Diagram
                          </button>
                          {onToggleEvolutionView && (
                            <button
                              type="button"
                              onClick={() => {
                                onToggleEvolutionView()
                                handleCloseDrawer()
                              }}
                              aria-pressed={!!isEvolutionViewOpen}
                              className={cn(
                                'flex items-center gap-3 px-4 py-3 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                                isEvolutionViewOpen
                                  ? 'text-blue-400 border-blue-400/30 bg-blue-500/10'
                                  : 'text-gray-300',
                              )}
                            >
                              <span
                                className={cn(
                                  'h-2 w-2 rounded-full',
                                  isEvolutionViewOpen ? 'bg-blue-400' : 'bg-gray-700',
                                )}
                                aria-hidden="true"
                              />
                              Evolution Matrix
                            </button>
                          )}
                          {onOpenClustering && (
                            <button
                              type="button"
                              onClick={() => runAfterDrawerClose(onOpenClustering)}
                              className="flex items-center gap-3 px-4 py-3 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium text-gray-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                            >
                              <SparklesIcon
                                className="h-5 w-5 text-purple-400"
                                aria-hidden="true"
                              />
                              Detect Phases
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setShowSupplements((prev) => !prev)}
                            aria-expanded={showSupplements}
                            aria-controls={showSupplements ? 'mobile-supplements-list' : undefined}
                            className="flex items-center justify-between px-4 py-3 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium text-gray-300 hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            <span className="flex items-center gap-3">
                              <BeakerIcon className="h-5 w-5 text-blue-400" aria-hidden="true" />
                              Correlate supplement...
                            </span>
                            <ArrowLeftIcon
                              className={cn(
                                'h-4 w-4 text-gray-400 transition-transform',
                                showSupplements ? '-rotate-90' : 'rotate-180',
                              )}
                              aria-hidden="true"
                            />
                          </button>
                          {showSupplements && (
                            <div
                              id="mobile-supplements-list"
                              className="max-h-48 overflow-y-auto rounded-xl border border-gray-800 bg-gray-900/70 p-2 space-y-1"
                            >
                              {uniqueSupplements.length === 0 ? (
                                <div className="px-3 py-2 text-xs text-gray-400 italic">
                                  No supplements recorded.
                                </div>
                              ) : (
                                uniqueSupplements.map((supp) => (
                                  <button
                                    key={supp}
                                    type="button"
                                    onClick={() =>
                                      runAfterDrawerClose(() => onSupplementCorrelation(supp))
                                    }
                                    className="flex w-full items-center px-3 py-2 rounded-lg text-xs text-gray-300 hover:bg-gray-800 hover:text-white transition-colors text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                                  >
                                    {supp}
                                  </button>
                                ))
                              )}
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              isAsking && onCancelAI ? onCancelAI() : runAfterDrawerClose(onAskAI)
                            }
                            disabled={isAsking ? !onCancelAI : selectedCount === 0}
                            title={
                              isAsking
                                ? onCancelAI
                                  ? 'Cancel AI analysis'
                                  : 'AI analysis in progress'
                                : selectedCount === 0
                                  ? 'Select at least 1 biomarker to ask AI'
                                  : 'Analyze selected biomarkers with AI'
                            }
                            aria-label={
                              isAsking && onCancelAI
                                ? 'Analyzing biomarkers — click to cancel'
                                : undefined
                            }
                            aria-busy={isAsking}
                            className="flex items-center gap-3 px-4 py-3 bg-accent text-white rounded-xl text-sm font-bold shadow-lg shadow-accent/20 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                          >
                            {isAsking ? (
                              <>
                                <span className="motion-reduce:hidden flex items-center">
                                  <Spinner />
                                </span>
                                <XMarkIcon
                                  className="hidden motion-reduce:inline h-5 w-5 text-red-200"
                                  aria-hidden="true"
                                />
                              </>
                            ) : (
                              <SparklesIcon className="h-5 w-5" aria-hidden="true" />
                            )}
                            {isAsking ? (onCancelAI ? 'Cancel AI' : 'Asking AI...') : 'Ask AI'}
                          </button>

                          <button
                            type="button"
                            onClick={() => runAfterDrawerClose(onOpenNoteEditor)}
                            className="flex items-center gap-3 px-4 py-3 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium text-gray-300 hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            <DocumentTextIcon
                              className="h-5 w-5 text-blue-400"
                              aria-hidden="true"
                            />
                            Quick Notes
                          </button>

                          <button
                            type="button"
                            disabled={!exportTsvHandler.fn}
                            title={
                              exportTsvHandler.fn
                                ? 'Export visible biomarkers as TSV'
                                : 'Export unavailable in this view or when no rows are visible'
                            }
                            onClick={() => {
                              const exportFn = onExportTsv ?? exportTsvHandler.fn
                              if (exportFn) {
                                exportFn()
                                handleCloseDrawer()
                              }
                            }}
                            className="flex items-center gap-3 px-4 py-3 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium text-gray-300 hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            <ArrowDownTrayIcon
                              className="h-5 w-5 text-blue-400"
                              aria-hidden="true"
                            />
                            Export TSV
                          </button>
                        </div>
                      </section>

                      {/* View Section */}
                      <section>
                        <h3 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-4">
                          View Settings
                        </h3>
                        <div className="space-y-4">
                          <div className="flex items-center justify-between p-4 bg-gray-900 border border-gray-800 rounded-xl">
                            <label
                              htmlFor="show-records-mobile"
                              className="flex items-center gap-3 text-gray-300 text-sm font-medium cursor-pointer"
                            >
                              <CalendarIcon className="h-5 w-5" aria-hidden="true" />
                              <span>Record range</span>
                            </label>
                            <select
                              id="show-records-mobile"
                              className="min-h-[24px] py-1 bg-transparent text-sm font-bold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded px-1"
                              value={showRecords.toString()}
                              onChange={onShowRecordsChange}
                            >
                              <option value="0" className="bg-gray-900">
                                All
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
                          <div className="flex items-center justify-between p-4 bg-gray-900 border border-gray-800 rounded-xl">
                            <label
                              htmlFor="average-count-mobile"
                              className="flex items-center gap-3 text-gray-300 text-sm font-medium cursor-pointer"
                            >
                              <ChartBarIcon className="h-5 w-5" aria-hidden="true" />
                              <span>Average mode</span>
                            </label>
                            <select
                              id="average-count-mobile"
                              className="min-h-[24px] py-1 bg-transparent text-sm font-bold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded px-1"
                              value={averageCount.toString()}
                              onChange={onAverageCount}
                            >
                              <option value="" className="bg-gray-900">
                                None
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
                          {onOriginValueToggle && (
                            <label
                              htmlFor="toggle-origin-mobile"
                              className="flex items-center justify-between w-full p-4 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium text-gray-300 cursor-pointer hover:text-white"
                            >
                              <span>Show original units</span>
                              <input
                                id="toggle-origin-mobile"
                                type="checkbox"
                                checked={showOrigColumns}
                                onChange={(e) => onOriginValueToggle(e.target.checked)}
                                className="h-4 w-4 rounded border-gray-600 bg-gray-800 text-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
                              />
                            </label>
                          )}
                          <button
                            type="button"
                            onClick={() => runAfterDrawerClose(onOpenHistory)}
                            className="flex items-center gap-3 w-full p-4 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium text-gray-300 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            <ClockIcon className="h-5 w-5" aria-hidden="true" />
                            View History
                          </button>
                        </div>
                      </section>
                    </div>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </div>
      </Dialog>
    </Transition.Root>
  )
})
