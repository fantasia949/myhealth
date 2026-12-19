import React, { Fragment } from 'react'
import cn from 'classnames'
import { Popover, Transition } from '@headlessui/react'
import {
  ChartBarIcon,
  ChevronDownIcon,
  BeakerIcon,
  SparklesIcon,
  ArrowLeftIcon,
} from '@heroicons/react/24/outline'
import { useAtomValue } from 'jotai'
import { noteValuesAtom } from '../atom/dataAtom'
import type { NoteRecord } from '../types/notes'

interface AnalyzeMenuProps {
  selectedCount: number
  filterTag: string | null
  onVisualize: () => void
  onPValue: () => void
  isMatrixViewOpen: boolean
  onToggleMatrixView: () => void
  isNetworkViewOpen: boolean
  onToggleNetworkView: () => void
  isEvolutionViewOpen?: boolean
  onToggleEvolutionView?: () => void
  onOpenClustering?: () => void
  onSupplementCorrelation: (name: string) => void
}

export default React.memo(function AnalyzeMenu({
  selectedCount,
  filterTag,
  onVisualize,
  onPValue,
  isMatrixViewOpen,
  onToggleMatrixView,
  isNetworkViewOpen,
  onToggleNetworkView,
  isEvolutionViewOpen,
  onToggleEvolutionView,
  onOpenClustering,
  onSupplementCorrelation,
}: AnalyzeMenuProps) {
  const noteValues = useAtomValue(noteValuesAtom) as NoteRecord[]
  const [activeSubMenu, setActiveSubMenu] = React.useState<'main' | 'supplements'>('main')
  const supplementsTriggerRef = React.useRef<HTMLButtonElement>(null)
  const backButtonRef = React.useRef<HTMLButtonElement>(null)
  const focusOnSubmenuChangeRef = React.useRef(false)

  React.useEffect(() => {
    if (!focusOnSubmenuChangeRef.current) return
    focusOnSubmenuChangeRef.current = false
    if (activeSubMenu === 'supplements') {
      backButtonRef.current?.focus()
    } else {
      supplementsTriggerRef.current?.focus()
    }
  }, [activeSubMenu])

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

  return (
    <Popover className="relative">
      {({ open, close }) => (
        <>
          <Popover.Button
            onClick={() => {
              focusOnSubmenuChangeRef.current = false
              setActiveSubMenu('main')
            }}
            className={cn(
              'min-h-[24px] flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold transition-all',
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
              {activeSubMenu === 'main' ? (
                <div className="space-y-1">
                  <div className="px-3 py-2 mb-1 text-[10px] font-bold text-gray-400 uppercase tracking-wider border-b border-gray-800/30">
                    Selected Markers ({selectedCount})
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onVisualize()
                      close()
                    }}
                    disabled={selectedCount === 0}
                    className={cn(
                      'flex w-full items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors text-left',
                      'text-gray-300 hover:bg-gray-800/80 hover:text-white',
                      'disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-300',
                    )}
                  >
                    <ChartBarIcon className="h-4 w-4 text-blue-400" aria-hidden="true" />
                    Visualize Selection
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onPValue()
                      close()
                    }}
                    disabled={selectedCount !== 2}
                    className={cn(
                      'flex w-full items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors text-left',
                      'text-gray-300 hover:bg-gray-800/80 hover:text-white',
                      'disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-300',
                    )}
                  >
                    <BeakerIcon className="h-4 w-4 text-blue-400" aria-hidden="true" />
                    Calculate P-Value
                  </button>

                  <div className="px-3 py-2 mt-2 mb-1 text-[10px] font-bold text-gray-400 uppercase tracking-wider border-t border-b border-gray-800/30">
                    Global Analysis
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onToggleMatrixView()
                      close()
                    }}
                    disabled={filterTag == null}
                    aria-pressed={isMatrixViewOpen}
                    className={cn(
                      'flex w-full items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors text-left',
                      'text-gray-300 hover:bg-gray-800/80 hover:text-white',
                      isMatrixViewOpen ? 'text-blue-400 font-semibold' : '',
                      'disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-gray-300',
                    )}
                  >
                    <div
                      className={cn(
                        'h-1.5 w-1.5 rounded-full bg-blue-400 transition-all',
                        isMatrixViewOpen ? 'scale-100 opacity-100' : 'scale-0 opacity-0',
                      )}
                    />
                    Correlation Matrix
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onToggleNetworkView()
                      close()
                    }}
                    aria-pressed={isNetworkViewOpen}
                    className={cn(
                      'flex w-full items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors text-left',
                      'text-gray-300 hover:bg-gray-800/80 hover:text-white',
                      isNetworkViewOpen ? 'text-blue-400 font-semibold' : '',
                    )}
                  >
                    <div
                      className={cn(
                        'h-1.5 w-1.5 rounded-full bg-blue-400 transition-all',
                        isNetworkViewOpen ? 'scale-100 opacity-100' : 'scale-0 opacity-0',
                      )}
                    />
                    Chord Diagram
                  </button>

                  {onToggleEvolutionView && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleEvolutionView()
                        close()
                      }}
                      aria-pressed={!!isEvolutionViewOpen}
                      className={cn(
                        'flex w-full items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors text-left',
                        'text-gray-300 hover:bg-gray-800/80 hover:text-white',
                        isEvolutionViewOpen ? 'text-blue-400 font-semibold' : '',
                      )}
                    >
                      <div
                        className={cn(
                          'h-1.5 w-1.5 rounded-full bg-blue-400 transition-all',
                          isEvolutionViewOpen ? 'scale-100 opacity-100' : 'scale-0 opacity-0',
                        )}
                      />
                      Evolution Matrix
                    </button>
                  )}

                  {onOpenClustering && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenClustering()
                        close()
                      }}
                      className={cn(
                        'flex w-full items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors text-left',
                        'text-gray-300 hover:bg-gray-800/80 hover:text-white',
                      )}
                    >
                      <SparklesIcon className="h-4 w-4 text-purple-400" aria-hidden="true" />
                      Detect Phases
                    </button>
                  )}

                  <div className="h-px bg-gray-800/40 my-1 mx-2" />

                  <button
                    ref={supplementsTriggerRef}
                    type="button"
                    onClick={() => {
                      focusOnSubmenuChangeRef.current = true
                      setActiveSubMenu('supplements')
                    }}
                    className={cn(
                      'flex w-full items-center justify-between px-3 py-2 rounded-lg text-xs transition-colors text-left',
                      'text-gray-300 hover:bg-gray-800/80 hover:text-white',
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <SparklesIcon className="h-4 w-4 text-purple-400" aria-hidden="true" />
                      Correlate supplement...
                    </div>
                    <ChevronDownIcon className="h-3 w-3 -rotate-90" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <div className="space-y-1">
                  <button
                    ref={backButtonRef}
                    type="button"
                    onClick={() => {
                      focusOnSubmenuChangeRef.current = true
                      setActiveSubMenu('main')
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-bold text-gray-300 hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
                  >
                    <ArrowLeftIcon className="h-3 w-3" aria-hidden="true" />
                    Back
                  </button>

                  <div className="px-3 py-1 mb-1 text-[10px] font-bold text-gray-400 uppercase tracking-wider border-b border-gray-800/30">
                    Select Supplement
                  </div>

                  <div className="max-h-56 overflow-y-auto no-scrollbar space-y-0.5">
                    {uniqueSupplements.length === 0 ? (
                      <div className="px-3 py-2 text-xs text-gray-400 italic">
                        No supplements recorded.
                      </div>
                    ) : (
                      uniqueSupplements.map((supp) => (
                        <button
                          key={supp}
                          type="button"
                          onClick={() => {
                            onSupplementCorrelation(supp)
                            close()
                          }}
                          className="flex w-full items-center px-3 py-2 rounded-lg text-xs text-gray-300 hover:bg-gray-800 hover:text-white transition-colors text-left"
                        >
                          {supp}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </Popover.Panel>
          </Transition>
        </>
      )}
    </Popover>
  )
})
