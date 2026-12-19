import React, { Fragment, useMemo } from 'react'
import { Dialog, Transition } from '@headlessui/react'
import { XMarkIcon, ClipboardDocumentIcon, CheckIcon } from '@heroicons/react/24/outline'
import { useAtom, useAtomValue } from 'jotai'
import { noteValuesAtom, dataMapAtom } from '../../../atom/dataAtom'
import {
  correlationAlphaAtom,
  correlationAlternativeAtom,
  correlationMethodAtom,
} from '../../../atom/correlationAtom'
import { rankData, calculatePearson, parseFiniteNumber } from '../../../processors/stats'
import { SupplementCorrelationProps, CorrelationResult } from '../types'
import { CORRELATION_EXCLUDED_BIOMARKERS } from '../../../config/correlations'
import SupplementCorrelationGraph from './SupplementCorrelationGraph'

const SupplementCorrelation = React.memo(
  ({ supplementName, onClose }: SupplementCorrelationProps) => {
    const [copiedFor, setCopiedFor] = React.useState<string | null>(null)
    const isCopied = !!supplementName && copiedFor === supplementName
    const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
    const noteValues = useAtomValue(noteValuesAtom)
    const dataMap = useAtomValue(dataMapAtom)
    const [alpha, setAlpha] = useAtom(correlationAlphaAtom)
    const [alternative, setAlternative] = useAtom(correlationAlternativeAtom)
    const [method, setMethod] = useAtom(correlationMethodAtom)

    React.useEffect(() => {
      return () => {
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      }
    }, [])

    const correlations = useMemo(() => {
      if (!supplementName) return []

      // 1. First, build the boolean array for this specific supplement across all dates
      const maxLen = noteValues.length
      const suppVector = new Int8Array(maxLen)

      for (let i = 0; i < maxLen; i++) {
        const note = noteValues[i]
        if (note?.supps?.includes(supplementName)) {
          suppVector[i] = 1
        }
      }

      // Check if there is variation in the supplement vector
      let hasSuppVariation = false
      const firstVal = suppVector[0]
      for (let i = 1; i < maxLen; i++) {
        if (suppVector[i] !== firstVal) {
          hasSuppVariation = true
          break
        }
      }

      if (!hasSuppVariation) {
        return []
      }

      const results: CorrelationResult[] = []

      // ⚡ Bolt Optimization: Hoist options object outside the loop to avoid recreating it
      // on every iteration. This reduces memory allocations and garbage collection overhead.
      const options = { alpha, alternative }

      // 2. Iterate through all biomarkers
      // ⚡ Bolt Optimization: Pre-allocate TypedArrays outside the loop and reuse them
      // via .subarray() to eliminate O(N) array allocations inside the hot correlation loop.
      const sharedValidIndices = new Int32Array(maxLen)
      const sharedFilteredBiomarkerValues = new Float64Array(maxLen)
      const sharedFilteredSuppVector = new Float64Array(maxLen)

      for (const [biomarkerId, biomarkerEntry] of dataMap.entries()) {
        if (CORRELATION_EXCLUDED_BIOMARKERS.includes(biomarkerId)) continue
        const rawValues = biomarkerEntry[1] // number[]

        if (rawValues.length !== maxLen) {
          // Skip mismatches
          continue
        }

        // 3. Find valid indices where biomarker has a finite numeric value
        let count = 0

        for (let i = 0; i < maxLen; i++) {
          const numVal = parseFiniteNumber(rawValues[i])
          if (!Number.isNaN(numVal)) {
            sharedFilteredBiomarkerValues[count] = numVal
            sharedValidIndices[count] = i
            count++
          }
        }

        if (count < 3) continue // Need at least 3 valid points

        const filteredBiomarkerValues = sharedFilteredBiomarkerValues.subarray(0, count)
        const filteredSuppVector = sharedFilteredSuppVector.subarray(0, count)

        let localSuppFrequency = 0
        for (let k = 0; k < count; k++) {
          const v = suppVector[sharedValidIndices[k]]
          filteredSuppVector[k] = v
          if (v === 1) localSuppFrequency++
        }

        // Check variation in biomarker values
        let hasBiomarkerVariation = false
        const firstBioVal = filteredBiomarkerValues[0]
        for (let k = 1; k < count; k++) {
          if (filteredBiomarkerValues[k] !== firstBioVal) {
            hasBiomarkerVariation = true
            break
          }
        }
        if (!hasBiomarkerVariation) continue

        // Check variation in filtered supp vector
        let hasLocalVariation = false
        const localFirstVal = filteredSuppVector[0]
        for (let k = 1; k < count; k++) {
          if (filteredSuppVector[k] !== localFirstVal) {
            hasLocalVariation = true
            break
          }
        }

        if (!hasLocalVariation) continue

        const continuousBiomarkerValues =
          method === 'pearson' ? filteredBiomarkerValues : rankData(filteredBiomarkerValues)

        const result = calculatePearson(continuousBiomarkerValues, filteredSuppVector, options)
        const rho = result.pcorr
        const pVal = result.pValue

        if (rho !== undefined && !isNaN(rho) && pVal <= alpha) {
          results.push({
            name: biomarkerId,
            rho: rho,
            pValue: pVal,
            count: localSuppFrequency,
          })
        }
      }

      return results.sort((a, b) => a.pValue - b.pValue)
    }, [supplementName, noteValues, dataMap, alpha, alternative, method])

    const metricLabel = method === 'pearson' ? 'r' : 'Rho'

    const rowElements = React.useMemo(() => {
      const rows = []
      for (let i = 0; i < correlations.length; i++) {
        const item = correlations[i]
        rows.push(
          <tr key={item.name} className="hover:bg-gray-800/50 transition-colors">
            <td className="py-3 px-4 text-sm font-medium text-gray-200">{item.name}</td>
            <td className="py-3 px-4 text-sm text-center text-gray-400 font-mono">{item.count}</td>
            <td className="py-3 px-4 text-sm text-right font-mono font-bold text-green-400">
              {item.pValue.toFixed(4)}
            </td>
            <td className="py-3 px-4 text-sm text-right text-gray-400 font-mono">
              {item.rho > 0 ? '+' : ''}
              {item.rho.toFixed(3)}
            </td>
          </tr>,
        )
      }
      return rows
    }, [correlations])

    return (
      <Transition appear show={!!supplementName} as={Fragment}>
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
            <div className="fixed inset-0 bg-black/50" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-end p-0 text-center">
              <Transition.Child
                as={Fragment}
                enter="transform transition ease-in-out duration-300 sm:duration-500"
                enterFrom="translate-x-full"
                enterTo="translate-x-0"
                leave="transform transition ease-in-out duration-300 sm:duration-500"
                leaveFrom="translate-x-0"
                leaveTo="translate-x-full"
              >
                <Dialog.Panel className="w-full lg:w-1/3 transform overflow-hidden bg-[#222222] text-dark-text shadow-xl transition-all h-dvh ml-auto border-l border-gray-700 flex flex-col">
                  <div className="p-6 pb-2 border-b border-gray-700 flex justify-between items-center shrink-0">
                    <Dialog.Title className="text-lg font-medium leading-6 truncate pr-2">
                      Correlations: {supplementName}
                    </Dialog.Title>
                    <div className="flex items-center gap-2 shrink-0">
                      {correlations && correlations.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              if (!navigator.clipboard?.writeText) {
                                console.error('Clipboard API unavailable')
                                return
                              }
                              const header = `Biomarker\tFreq\tP-Value\t${metricLabel}\n`
                              const rows = correlations
                                .map(
                                  (item) =>
                                    `${item.name}\t${item.count}\t${item.pValue.toFixed(4)}\t${item.rho.toFixed(3)}`,
                                )
                                .join('\n')
                              navigator.clipboard
                                .writeText(header + rows)
                                .then(() => {
                                  setCopiedFor(supplementName ?? null)
                                  if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
                                  copyTimerRef.current = setTimeout(() => setCopiedFor(null), 2000)
                                })
                                .catch((err) => console.error('Failed to copy to clipboard:', err))
                            }}
                            className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center text-gray-400 hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded p-1"
                            title={isCopied ? 'Copied to clipboard' : 'Copy to clipboard'}
                            aria-label="Copy correlations to clipboard"
                          >
                            {isCopied ? (
                              <CheckIcon className="h-5 w-5 text-green-500" aria-hidden="true" />
                            ) : (
                              <ClipboardDocumentIcon className="h-5 w-5" aria-hidden="true" />
                            )}
                          </button>
                          <span className="sr-only" aria-live="polite">
                            {isCopied ? 'Correlations copied to clipboard' : ''}
                          </span>
                        </>
                      )}
                      <button
                        type="button"
                        className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center rounded-md text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        onClick={onClose}
                        title="Close dialog"
                        aria-label="Close dialog"
                      >
                        <XMarkIcon className="h-6 w-6" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-6 relative">
                    <div className="mb-4 p-3 border border-gray-700 rounded bg-dark-bg/50 grid grid-cols-3 gap-2">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="supp-bio-method" className="text-[11px] text-gray-400">
                          Method
                        </label>
                        <select
                          id="supp-bio-method"
                          value={method}
                          onChange={(e) => setMethod(e.target.value as 'spearman' | 'pearson')}
                          className="px-2 py-1 bg-dark-bg border border-gray-600 rounded text-xs text-white focus:border-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
                        >
                          <option value="spearman">Spearman</option>
                          <option value="pearson">Pearson</option>
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="supp-bio-alpha" className="text-[11px] text-gray-400">
                          Alpha
                        </label>
                        <select
                          id="supp-bio-alpha"
                          value={alpha}
                          onChange={(e) => setAlpha(Number(e.target.value))}
                          className="px-2 py-1 bg-dark-bg border border-gray-600 rounded text-xs text-white focus:border-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
                        >
                          <option value={0.1}>0.1</option>
                          <option value={0.05}>0.05</option>
                          <option value={0.01}>0.01</option>
                          <option value={0.005}>0.005</option>
                          <option value={0.001}>0.001</option>
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="supp-bio-alt" className="text-[11px] text-gray-400">
                          Hypothesis
                        </label>
                        <select
                          id="supp-bio-alt"
                          value={alternative}
                          onChange={(e) =>
                            setAlternative(e.target.value as 'two-sided' | 'less' | 'greater')
                          }
                          className="px-2 py-1 bg-dark-bg border border-gray-600 rounded text-xs text-white focus:border-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
                        >
                          <option value="two-sided">Two-sided</option>
                          <option value="less">Less</option>
                          <option value="greater">Greater</option>
                        </select>
                      </div>
                    </div>
                    {correlations.length === 0 ? (
                      <div
                        className="flex items-center justify-center h-64 text-gray-400"
                        role="status"
                        aria-live="polite"
                      >
                        No significant correlations found (p &le; {alpha}).
                      </div>
                    ) : (
                      <div className="flex flex-col gap-8">
                        <div className="h-[400px] w-full shrink-0 border border-gray-700 rounded bg-[#1a1a1a]">
                          {supplementName && (
                            <SupplementCorrelationGraph
                              supplementName={supplementName}
                              correlations={correlations}
                              method={method}
                            />
                          )}
                        </div>
                        <div className="overflow-x-auto">
                          <table className="min-w-full divide-y divide-gray-700">
                            <thead>
                              <tr>
                                <th
                                  scope="col"
                                  className="py-3 px-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider"
                                >
                                  Biomarker
                                </th>
                                <th
                                  scope="col"
                                  className="py-3 px-4 text-center text-xs font-medium text-gray-400 uppercase tracking-wider"
                                >
                                  Freq
                                </th>
                                <th
                                  scope="col"
                                  className="py-3 px-4 text-right text-xs font-medium text-gray-400 uppercase tracking-wider"
                                >
                                  P-Value
                                </th>
                                <th
                                  scope="col"
                                  className="py-3 px-4 text-right text-xs font-medium text-gray-400 uppercase tracking-wider"
                                >
                                  {metricLabel}
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-700">{rowElements}</tbody>
                          </table>
                        </div>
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
  },
)

export default SupplementCorrelation
