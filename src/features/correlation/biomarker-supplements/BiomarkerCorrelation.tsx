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
import { BiomarkerCorrelationProps, CorrelationResult } from '../types'
import BiomarkerCorrelationGraph from './BiomarkerCorrelationGraph'
import BiomarkerCorrelationBumpChart from './BiomarkerCorrelationBumpChart'

const BiomarkerCorrelation = React.memo(({ biomarkerId, onClose }: BiomarkerCorrelationProps) => {
  const [copiedFor, setCopiedFor] = React.useState<string | null>(null)
  const isCopied = !!biomarkerId && copiedFor === biomarkerId
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const noteValues = useAtomValue(noteValuesAtom)
  const dataMap = useAtomValue(dataMapAtom) // Access pre-calculated O(1) map
  const [alpha, setAlpha] = useAtom(correlationAlphaAtom)
  const [alternative, setAlternative] = useAtom(correlationAlternativeAtom)
  const [method, setMethod] = useAtom(correlationMethodAtom)

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  const correlations = useMemo(() => {
    if (!biomarkerId) return []

    // Find the biomarker entry in the raw data
    const biomarkerEntry = dataMap.get(biomarkerId)
    if (!biomarkerEntry) return []

    const rawValues = biomarkerEntry[1] // number[]

    // Extract all unique supplements
    // noteValues order corresponds to the data indices.

    // Safety check: ensure lengths match
    if (rawValues.length !== noteValues.length) {
      console.warn(
        'Biomarker values and notes length mismatch',
        rawValues.length,
        noteValues.length,
      )
    }

    const results: CorrelationResult[] = []

    // Optimization: Hoist invariant calculations outside the loop
    // 1. Identify valid indices: where biomarker value is finite numeric AND note exists
    // Pre-allocate typed arrays to avoid Array.push() overhead in the hot loop
    const maxLen = rawValues.length
    const validIndicesArray = new Int32Array(maxLen)
    const filteredBiomarkerValuesArray = new Float64Array(maxLen)
    let count = 0

    for (let index = 0; index < maxLen; index++) {
      const numVal = parseFiniteNumber(rawValues[index])
      if (!Number.isNaN(numVal) && index < noteValues.length) {
        validIndicesArray[count] = index
        filteredBiomarkerValuesArray[count] = numVal
        count++
      }
    }

    const validIndices = validIndicesArray.subarray(0, count)
    const filteredBiomarkerValues = filteredBiomarkerValuesArray.subarray(0, count)

    // If we don't have enough data points, we can't correlate
    if (count < 3) return []

    // Check variation in biomarker values once
    let hasBiomarkerVariation = false
    const firstBioVal = filteredBiomarkerValues[0]
    for (let i = 1; i < count; i++) {
      if (filteredBiomarkerValues[i] !== firstBioVal) {
        hasBiomarkerVariation = true
        break
      }
    }
    if (!hasBiomarkerVariation) return []

    // Prepare biomarker vector (raw values for Pearson, ranked values for Spearman)
    const continuousBiomarker =
      method === 'pearson' ? filteredBiomarkerValues : rankData(filteredBiomarkerValues)

    // Optimization: Build supplement vectors dynamically over valid indices.
    // This avoids allocating O(K) arrays for supplements that were never taken
    // during the timeframe when this specific biomarker was tested.
    // Using Int8Array instead of standard Array provides zero-initialization by default.
    const suppVectors = new Map<string, Int8Array>()

    // ⚡ Bolt Optimization: Hoist options object outside the loop to avoid recreating it
    // on every iteration. This reduces memory allocations and garbage collection overhead.
    const options = { alpha, alternative }

    for (let k = 0; k < count; k++) {
      const i = validIndices[k]
      const note = noteValues[i]
      if (note && note.supps) {
        for (let j = 0; j < note.supps.length; j++) {
          const supp = note.supps[j]
          let vector = suppVectors.get(supp)
          if (!vector) {
            vector = new Int8Array(count)
            suppVectors.set(supp, vector)
          }
          vector[k] = 1
        }
      }
    }

    // ⚡ Bolt Optimization: Replaced suppVectors.forEach with a native for...of loop.
    // Iterating over Map entries natively avoids creating a new function closure
    // and its associated environment allocations on every run of this useMemo.
    for (const [suppName, filteredSuppVector] of suppVectors.entries()) {
      // Calculate frequency of the supplement (number of times it was taken, i.e., 1s in the vector)
      let suppFrequency = 0
      for (let k = 0; k < count; k++) {
        if (filteredSuppVector[k] === 1) {
          suppFrequency++
        }
      }

      // Check if there is variation in the supplement vector
      const firstVal = filteredSuppVector[0]
      let hasSuppVariation = false
      for (let k = 1; k < count; k++) {
        if (filteredSuppVector[k] !== firstVal) {
          hasSuppVariation = true
          break
        }
      }

      if (!hasSuppVariation) {
        continue
      }

      // Calculate point-biserial (Pearson) or Spearman correlation
      const result = calculatePearson(continuousBiomarker, filteredSuppVector, options)

      const rho = result.pcorr
      const pVal = result.pValue

      if (rho !== undefined && !isNaN(rho) && pVal <= alpha) {
        results.push({
          name: suppName,
          rho: rho,
          pValue: pVal,
          count: suppFrequency,
        })
      }
    }

    // Sort by P-value ascending
    return results.sort((a, b) => a.pValue - b.pValue)
  }, [biomarkerId, noteValues, dataMap, alpha, alternative, method])

  const metricLabel = method === 'pearson' ? 'r' : 'Rho'

  return (
    <Transition appear show={!!biomarkerId} as={Fragment}>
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
              enter="transform transition ease-in-out duration-500 sm:duration-700"
              enterFrom="translate-x-full"
              enterTo="translate-x-0"
              leave="transform transition ease-in-out duration-500 sm:duration-700"
              leaveFrom="translate-x-0"
              leaveTo="translate-x-full"
            >
              <Dialog.Panel className="w-full lg:w-1/3 transform overflow-hidden bg-[#222222] text-dark-text shadow-xl transition-all h-dvh ml-auto border-l border-gray-700 flex flex-col">
                <div className="p-6 pb-2 border-b border-gray-700 flex justify-between items-center shrink-0">
                  <Dialog.Title className="text-lg font-medium leading-6 truncate pr-2">
                    Correlations: {biomarkerId}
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
                            const header = `Supplement\tFreq\tP-Value\t${metricLabel}\n`
                            const rows = correlations
                              .map(
                                (item) =>
                                  `${item.name}\t${item.count}\t${item.pValue.toFixed(4)}\t${item.rho.toFixed(3)}`,
                              )
                              .join('\n')
                            navigator.clipboard
                              .writeText(header + rows)
                              .then(() => {
                                setCopiedFor(biomarkerId ?? null)
                                if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
                                copyTimerRef.current = setTimeout(() => setCopiedFor(null), 2000)
                              })
                              .catch((err) => console.error('Failed to copy to clipboard:', err))
                          }}
                          className={`min-h-[24px] px-2 py-1 border text-xs rounded flex items-center justify-center gap-1 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 min-w-[70px] ${
                            isCopied
                              ? 'border-green-600 text-green-400 bg-green-900/20'
                              : 'border-gray-600 text-gray-300 hover:bg-gray-700 hover:text-white'
                          }`}
                          title="Copy analysis to clipboard"
                          aria-label="Copy analysis to clipboard"
                        >
                          {isCopied ? (
                            <>
                              <CheckIcon className="h-4 w-4" aria-hidden="true" /> Copied!
                            </>
                          ) : (
                            <>
                              <ClipboardDocumentIcon className="h-4 w-4" aria-hidden="true" /> Copy
                            </>
                          )}
                        </button>
                        <span className="sr-only" aria-live="polite">
                          {isCopied ? 'Correlations copied to clipboard' : ''}
                        </span>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded shrink-0"
                      aria-label="Close dialog"
                      title="Close dialog"
                    >
                      <XMarkIcon className="h-6 w-6" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="overflow-y-auto flex-grow p-6 pt-3">
                  <div className="mb-4 p-3 border border-gray-700 rounded bg-dark-bg/50 grid grid-cols-3 gap-2">
                    <div className="flex flex-col gap-1">
                      <label htmlFor="bio-supp-method" className="text-[11px] text-gray-400">
                        Method
                      </label>
                      <select
                        id="bio-supp-method"
                        value={method}
                        onChange={(e) => setMethod(e.target.value as 'spearman' | 'pearson')}
                        className="px-2 py-1 bg-dark-bg border border-gray-600 rounded text-xs text-white focus:border-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
                      >
                        <option value="spearman">Spearman</option>
                        <option value="pearson">Pearson</option>
                      </select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="bio-supp-alpha" className="text-[11px] text-gray-400">
                        Alpha
                      </label>
                      <select
                        id="bio-supp-alpha"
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
                      <label htmlFor="bio-supp-alt" className="text-[11px] text-gray-400">
                        Hypothesis
                      </label>
                      <select
                        id="bio-supp-alt"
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
                  {biomarkerId && correlations.length > 0 && (
                    <BiomarkerCorrelationGraph
                      biomarkerId={biomarkerId}
                      correlations={correlations}
                      method={method}
                    />
                  )}
                  {biomarkerId && correlations.length >= 2 && (
                    <BiomarkerCorrelationBumpChart
                      targetBiomarker={biomarkerId}
                      correlations={correlations}
                      noteValues={noteValues}
                    />
                  )}
                  <table className="min-w-full divide-y divide-gray-700 mt-6">
                    <thead className="bg-[#222222] sticky top-0 z-10">
                      <tr>
                        <th
                          scope="col"
                          className="py-3 pr-2 text-left text-xs font-medium text-gray-400 uppercase tracking-wider bg-[#222222]"
                        >
                          Supplement
                        </th>
                        <th
                          scope="col"
                          className="py-3 px-2 text-right text-xs font-medium text-gray-400 uppercase tracking-wider bg-[#222222]"
                        >
                          Freq
                        </th>
                        <th
                          scope="col"
                          className="py-3 px-2 text-right text-xs font-medium text-gray-400 uppercase tracking-wider bg-[#222222]"
                        >
                          P-Value
                        </th>
                        <th
                          scope="col"
                          className="py-3 pl-2 text-right text-xs font-medium text-gray-400 uppercase tracking-wider bg-[#222222]"
                        >
                          {metricLabel}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-700">
                      {correlations.map((item) => (
                        <tr key={item.name} className="hover:bg-gray-800 transition-colors">
                          <td className="py-2 pr-2 text-sm text-gray-200 break-words">
                            {item.name}
                          </td>
                          <td className="py-2 px-2 text-sm text-right font-mono text-gray-400 whitespace-nowrap">
                            {item.count}
                          </td>
                          <td className="py-2 px-2 text-sm text-right font-mono whitespace-nowrap text-green-400 font-bold">
                            {item.pValue.toFixed(4)}
                          </td>
                          <td className="py-2 pl-2 text-sm text-right font-mono text-gray-400 whitespace-nowrap">
                            {item.rho.toFixed(3)}
                          </td>
                        </tr>
                      ))}
                      {correlations.length === 0 && (
                        <tr>
                          <td
                            colSpan={4}
                            className="py-4 text-center text-sm text-gray-400"
                            role="status"
                            aria-live="polite"
                          >
                            No correlations found (p &le; {alpha}).
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  )
})

export default BiomarkerCorrelation
