import React, { Fragment } from 'react'
import { Dialog, Transition } from '@headlessui/react'
import { XMarkIcon, ClipboardDocumentIcon, CheckIcon } from '@heroicons/react/24/outline'
import { useAtomValue } from 'jotai'
import {
  correlationAlphaAtom,
  correlationAlternativeAtom,
  correlationMethodAtom,
} from '../../atom/correlationAtom'
import { calculatePearson, calculateSpearman, parseFiniteNumber } from '../../processors/stats'
import { BioMarker } from '../../types/biomarker'

interface PValueProps {
  comparedSourceTarget: BioMarker[] | null
  onClose: () => void
}

export default React.memo(({ comparedSourceTarget, onClose }: PValueProps) => {
  const [copiedFor, setCopiedFor] = React.useState<BioMarker[] | null>(null)
  const isCopied = !!comparedSourceTarget && copiedFor === comparedSourceTarget
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const alpha = useAtomValue(correlationAlphaAtom)
  const alternative = useAtomValue(correlationAlternativeAtom)
  const method = useAtomValue(correlationMethodAtom)

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  const text: [string, string] | undefined = React.useMemo(() => {
    if (!Array.isArray(comparedSourceTarget) || comparedSourceTarget.length < 2) {
      return
    }
    const [source, target] = comparedSourceTarget
    const sourceValues = source[1]
    const targetValues = target[1]

    const len = Math.min(sourceValues.length, targetValues.length)
    const x = new Float64Array(len)
    const y = new Float64Array(len)
    let count = 0

    for (let i = 0; i < len; i++) {
      const vNum = parseFiniteNumber(sourceValues[i])
      const tNum = parseFiniteNumber(targetValues[i])

      if (!Number.isNaN(vNum) && !Number.isNaN(tNum)) {
        x[count] = vNum
        y[count] = tNum
        count++
      }
    }

    if (count < 4) return undefined

    const xSlice = x.subarray(0, count)
    const ySlice = y.subarray(0, count)
    const result =
      method === 'pearson'
        ? calculatePearson(xSlice, ySlice, { alpha, alternative })
        : calculateSpearman(xSlice, ySlice, { alpha, alternative })

    return [result.print(), JSON.stringify(result, null, '\t')]
  }, [comparedSourceTarget, alpha, alternative, method])

  return (
    <Transition appear show={!!comparedSourceTarget} as={Fragment}>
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
              <Dialog.Panel className="w-full max-w-md transform overflow-hidden bg-[#222222] text-dark-text p-6 text-left align-middle shadow-xl transition-all h-screen ml-auto border-l border-gray-700">
                <Dialog.Title
                  as="div"
                  className="flex justify-between items-center text-lg font-medium leading-6 mb-4"
                >
                  <span>{method === 'pearson' ? 'Pearson' : 'Spearman Rank'} Correlation</span>
                  <button
                    type="button"
                    onClick={onClose}
                    className="text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                    aria-label="Close dialog"
                    title="Close dialog"
                  >
                    <XMarkIcon className="h-6 w-6" aria-hidden="true" />
                  </button>
                </Dialog.Title>
                <div className="mt-2 text-sm whitespace-pre-wrap flex-1" style={{ fontSize: 14 }}>
                  {comparedSourceTarget && (
                    <div className="mb-4 font-bold text-base flex items-center justify-center bg-dark-bg p-3 rounded border border-gray-700">
                      <span className="text-blue-400">{comparedSourceTarget[0][0]}</span>
                      <span className="mx-3 text-gray-400 font-normal text-xs uppercase tracking-widest">
                        vs
                      </span>
                      <span className="text-blue-400">{comparedSourceTarget[1][0]}</span>
                    </div>
                  )}
                  {text ? (
                    text[0] || text[1]
                  ) : (
                    <div
                      className="text-gray-400 p-6 text-center border border-dashed border-gray-700 rounded bg-white/5 my-4 flex flex-col gap-2"
                      role="status"
                      aria-live="polite"
                    >
                      <span className="font-semibold text-gray-300">
                        Not enough overlapping data points
                      </span>
                      <span>
                        A minimum of 4 overlapping data points are required to calculate the{' '}
                        {method === 'pearson' ? 'Pearson' : 'Spearman Rank'} correlation between
                        these biomarkers.
                      </span>
                    </div>
                  )}
                </div>
                {!!text && (
                  <div className="mt-4 flex justify-end pt-4 border-t border-gray-700">
                    <button
                      type="button"
                      onClick={() => {
                        if (!navigator.clipboard?.writeText) {
                          console.error('Clipboard API unavailable')
                          return
                        }
                        const contentToCopy = text?.[0] || text?.[1] || ''
                        let prefix = ''
                        if (comparedSourceTarget) {
                          prefix = `${comparedSourceTarget[0][0]} vs ${comparedSourceTarget[1][0]}\n\n`
                        }
                        navigator.clipboard
                          .writeText(prefix + contentToCopy)
                          .then(() => {
                            setCopiedFor(comparedSourceTarget)
                            if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
                            copyTimerRef.current = setTimeout(() => setCopiedFor(null), 2000)
                          })
                          .catch((err) => console.error('Failed to copy to clipboard:', err))
                      }}
                      className={`px-4 py-2 border rounded flex items-center justify-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 min-w-[160px] ${
                        isCopied
                          ? 'border-green-600 text-green-400 bg-green-900/20'
                          : 'border-gray-600 text-gray-300 hover:bg-gray-700 hover:text-white'
                      }`}
                      title="Copy analysis to clipboard"
                    >
                      {isCopied ? (
                        <>
                          <CheckIcon className="h-5 w-5" aria-hidden="true" /> Copied!
                        </>
                      ) : (
                        <>
                          <ClipboardDocumentIcon className="h-5 w-5" aria-hidden="true" /> Copy
                          Analysis
                        </>
                      )}
                    </button>
                    <span className="sr-only" aria-live="polite">
                      {isCopied ? 'Analysis copied to clipboard' : ''}
                    </span>
                  </div>
                )}
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  )
})
