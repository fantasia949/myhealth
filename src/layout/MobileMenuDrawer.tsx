import React, { Fragment } from 'react'
import cn from 'classnames'
import { Dialog, Transition } from '@headlessui/react'
import {
  XMarkIcon,
  MagnifyingGlassIcon,
  CalendarIcon,
  ChartBarIcon,
  ClockIcon,
  BeakerIcon,
  SparklesIcon,
  DocumentTextIcon,
} from '@heroicons/react/24/outline'

interface MobileMenuDrawerProps {
  show: boolean
  onClose: () => void
  filterText: string
  onTextChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  isFilterTagNull: boolean
  onFilterByTag: (e: React.MouseEvent<HTMLElement>) => void
  popupTagElements: React.JSX.Element[]
  selectedCount: number
  onVisualize: () => void
  isMatrixViewOpen: boolean
  onToggleMatrixView: () => void
  filterTag: string | null
  isNetworkViewOpen: boolean
  onToggleNetworkView: () => void
  isEvolutionViewOpen?: boolean
  onToggleEvolutionView?: () => void
  onOpenClustering?: () => void
  onAskAI: () => void
  isAsking: boolean
  onOpenNoteEditor: () => void
  showRecords: number
  onShowRecordsChange: (e: React.ChangeEvent<HTMLSelectElement>) => void
  averageCount: string
  onAverageCount: (e: React.ChangeEvent<HTMLSelectElement>) => void
  onOpenHistory: () => void
}

export default function MobileMenuDrawer({
  show,
  onClose,
  filterText,
  onTextChange,
  isFilterTagNull,
  onFilterByTag,
  popupTagElements,
  selectedCount,
  onVisualize,
  isMatrixViewOpen,
  onToggleMatrixView,
  filterTag,
  isNetworkViewOpen,
  onToggleNetworkView,
  isEvolutionViewOpen,
  onToggleEvolutionView,
  onOpenClustering,
  onAskAI,
  isAsking,
  onOpenNoteEditor,
  showRecords,
  onShowRecordsChange,
  averageCount,
  onAverageCount,
  onOpenHistory,
}: MobileMenuDrawerProps) {
  return (
    <Transition.Root show={show} as={Fragment}>
      <Dialog as="div" className="relative z-50 lg:hidden" onClose={onClose}>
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
                <Dialog.Panel className="pointer-events-auto w-screen max-w-md">
                  <div className="flex h-full flex-col overflow-y-scroll bg-dark-bg shadow-2xl border-l border-gray-800 no-scrollbar">
                    <div className="px-6 py-6 border-b border-gray-800">
                      <div className="flex items-center justify-between">
                        <Dialog.Title className="text-lg font-bold text-white flex items-center gap-2">
                          <BeakerIcon className="h-5 w-5 text-accent" />
                          MyHealth
                        </Dialog.Title>
                        <button
                          type="button"
                          className="rounded-md text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          onClick={onClose}
                          aria-label="Close menu"
                          title="Close menu"
                        >
                          <XMarkIcon className="h-6 w-6" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="mt-6">
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-500">
                            <MagnifyingGlassIcon className="h-4 w-4" aria-hidden="true" />
                          </div>
                          <input
                            type="search"
                            value={filterText}
                            onChange={onTextChange}
                            placeholder="Search biomarkers..."
                            className="block w-full bg-gray-900 border border-gray-700 rounded-lg py-2 pl-9 pr-3 text-sm placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex-1 px-6 py-8 space-y-10">
                      {/* Filters Section */}
                      <section>
                        <h3 className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-4">
                          Categories
                        </h3>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            data-tag=""
                            onClick={(e) => {
                              onFilterByTag(e)
                              onClose()
                            }}
                            className={cn(
                              'px-4 py-2 rounded-lg text-sm font-medium transition-all',
                              isFilterTagNull
                                ? 'bg-accent text-white shadow-lg shadow-accent/20'
                                : 'bg-gray-900 text-gray-400 border border-gray-800 hover:bg-gray-800',
                            )}
                          >
                            All
                          </button>
                          {popupTagElements}
                        </div>
                      </section>

                      {/* Analyze Section */}
                      <section>
                        <h3 className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-4">
                          Analyze
                        </h3>
                        <div className="grid grid-cols-1 gap-3">
                          <button
                            onClick={() => {
                              onVisualize()
                              onClose()
                            }}
                            disabled={selectedCount === 0}
                            className="flex items-center gap-3 px-4 py-3 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium text-gray-300 hover:bg-gray-800 disabled:opacity-30"
                          >
                            <ChartBarIcon className="h-5 w-5 text-accent" />
                            Visualize Selection ({selectedCount})
                          </button>
                          <button
                            onClick={() => {
                              onToggleMatrixView()
                              onClose()
                            }}
                            disabled={filterTag == null}
                            aria-pressed={isMatrixViewOpen}
                            className={cn(
                              'flex items-center gap-3 px-4 py-3 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium transition-colors',
                              isMatrixViewOpen
                                ? 'text-accent border-accent/30 bg-accent/5'
                                : 'text-gray-300',
                            )}
                          >
                            <div
                              className={cn(
                                'h-2 w-2 rounded-full',
                                isMatrixViewOpen ? 'bg-accent' : 'bg-gray-700',
                              )}
                            />
                            Correlation Matrix
                          </button>
                          <button
                            onClick={() => {
                              onToggleNetworkView()
                              onClose()
                            }}
                            aria-pressed={isNetworkViewOpen}
                            className={cn(
                              'flex items-center gap-3 px-4 py-3 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium transition-colors',
                              isNetworkViewOpen
                                ? 'text-accent border-accent/30 bg-accent/5'
                                : 'text-gray-300',
                            )}
                          >
                            <div
                              className={cn(
                                'h-2 w-2 rounded-full',
                                isNetworkViewOpen ? 'bg-accent' : 'bg-gray-700',
                              )}
                            />
                            Chord Diagram
                          </button>
                          {onToggleEvolutionView && (
                            <button
                              onClick={() => {
                                onToggleEvolutionView()
                                onClose()
                              }}
                              aria-pressed={!!isEvolutionViewOpen}
                              className={cn(
                                'flex items-center gap-3 px-4 py-3 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium transition-colors',
                                isEvolutionViewOpen
                                  ? 'text-accent border-accent/30 bg-accent/5'
                                  : 'text-gray-300',
                              )}
                            >
                              <div
                                className={cn(
                                  'h-2 w-2 rounded-full',
                                  isEvolutionViewOpen ? 'bg-accent' : 'bg-gray-700',
                                )}
                              />
                              Evolution Matrix
                            </button>
                          )}
                          {onOpenClustering && (
                            <button
                              onClick={() => {
                                onOpenClustering()
                                onClose()
                              }}
                              className="flex items-center gap-3 px-4 py-3 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium text-gray-300"
                            >
                              <SparklesIcon className="h-5 w-5 text-purple-400" />
                              Detect Phases
                            </button>
                          )}
                          <button
                            onClick={() => {
                              onAskAI()
                              onClose()
                            }}
                            disabled={isAsking || selectedCount === 0}
                            className="flex items-center gap-3 px-4 py-3 bg-accent text-white rounded-xl text-sm font-bold shadow-lg shadow-accent/20 disabled:opacity-50"
                          >
                            <SparklesIcon className="h-5 w-5" />
                            {isAsking ? 'Asking AI...' : 'Ask AI'}
                          </button>

                          <button
                            onClick={() => {
                              onOpenNoteEditor()
                              onClose()
                            }}
                            className="flex items-center gap-3 px-4 py-3 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium text-gray-300 hover:bg-gray-800"
                          >
                            <DocumentTextIcon className="h-5 w-5 text-accent" />
                            Quick Notes
                          </button>
                        </div>
                      </section>

                      {/* View Section */}
                      <section>
                        <h3 className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-4">
                          View Settings
                        </h3>
                        <div className="space-y-4">
                          <div className="flex items-center justify-between p-4 bg-gray-900 border border-gray-800 rounded-xl">
                            <div className="flex items-center gap-3 text-gray-400">
                              <CalendarIcon className="h-5 w-5" />
                              <span className="text-sm font-medium">Record range</span>
                            </div>
                            <select
                              aria-label="Record range"
                              className="bg-transparent text-sm font-bold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded px-1"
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
                            <div className="flex items-center gap-3 text-gray-400">
                              <ChartBarIcon className="h-5 w-5" />
                              <span className="text-sm font-medium">Average mode</span>
                            </div>
                            <select
                              aria-label="Average mode"
                              className="bg-transparent text-sm font-bold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded px-1"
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
                          <button
                            onClick={() => {
                              onOpenHistory()
                              onClose()
                            }}
                            className="flex items-center gap-3 w-full p-4 bg-gray-900 border border-gray-800 rounded-xl text-sm font-medium text-gray-400 hover:text-white"
                          >
                            <ClockIcon className="h-5 w-5" />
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
}
