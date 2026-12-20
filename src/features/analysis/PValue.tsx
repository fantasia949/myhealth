import React from 'react'
import { useAtomValue } from 'jotai'
import {
  correlationAlphaAtom,
  correlationAlternativeAtom,
  correlationMethodAtom,
} from '../../atom/correlationAtom'
import { calculatePearson, calculateSpearman } from '../../processors/stats'
import { extractPairedValues } from '../../processors/correlationHelpers'
import { BioMarker } from '../../types/biomarker'
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard'
import CopyButton from '../../components/ui/CopyButton'
import Drawer from '../../components/ui/Drawer'

interface PValueProps {
  comparedSourceTarget: BioMarker[] | null
  onClose: () => void
}

export default React.memo(({ comparedSourceTarget, onClose }: PValueProps) => {
  const [renderedTarget, setRenderedTarget] = React.useState<BioMarker[] | null>(
    comparedSourceTarget,
  )
  if (comparedSourceTarget && comparedSourceTarget !== renderedTarget) {
    setRenderedTarget(comparedSourceTarget)
  }
  const activeTarget = comparedSourceTarget ?? renderedTarget

  const alpha = useAtomValue(correlationAlphaAtom)
  const alternative = useAtomValue(correlationAlternativeAtom)
  const method = useAtomValue(correlationMethodAtom)

  const copyKey =
    Array.isArray(activeTarget) && activeTarget.length >= 2
      ? `${activeTarget[0][0]}\0${activeTarget[1][0]}\0${method}\0${alpha}\0${alternative}`
      : ''
  const {
    isCopied,
    copyError,
    copy,
    reset: resetCopy,
  } = useCopyToClipboard({
    key: copyKey,
    failureMessage: 'Failed to copy analysis to clipboard.',
  })

  const text: [string, string] | undefined = React.useMemo(() => {
    if (!Array.isArray(activeTarget) || activeTarget.length < 2) {
      return
    }
    const [source, target] = activeTarget
    const maxLen = Math.min(source[1].length, target[1].length)
    const x = new Float64Array(maxLen)
    const y = new Float64Array(maxLen)
    const count = extractPairedValues(source, target, x, y)

    if (count < 4) return undefined

    const xSlice = x.subarray(0, count)
    const ySlice = y.subarray(0, count)
    const result =
      method === 'pearson'
        ? calculatePearson(xSlice, ySlice, { alpha, alternative })
        : calculateSpearman(xSlice, ySlice, { alpha, alternative })

    return [result.print(), JSON.stringify(result, null, '\t')]
  }, [activeTarget, alpha, alternative, method])

  return (
    <Drawer
      open={!!comparedSourceTarget}
      onClose={onClose}
      title={`${method === 'pearson' ? 'Pearson' : 'Spearman Rank'} Correlation`}
      panelClassName="w-full max-w-md bg-[#222222] text-dark-text p-6 border-l border-gray-700 flex flex-col"
      headerClassName="text-lg font-medium leading-6 mb-4 flex justify-between items-center shrink-0 gap-4"
      afterLeave={() => {
        setRenderedTarget(null)
        resetCopy()
      }}
    >
      <div
        className="mt-2 text-sm whitespace-pre-wrap flex-1 overflow-y-auto"
        style={{ fontSize: 14 }}
      >
        {Array.isArray(activeTarget) && activeTarget.length >= 2 && (
          <div className="mb-4 font-bold text-base flex flex-wrap gap-y-1 items-center justify-center text-center bg-dark-bg p-3 rounded border border-gray-700 break-words">
            <span className="text-blue-400 min-w-0">{activeTarget[0][0]}</span>
            <span className="mx-3 text-gray-400 font-normal text-xs uppercase tracking-widest">
              vs
            </span>
            <span className="text-blue-400 min-w-0">{activeTarget[1][0]}</span>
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
            <span className="font-semibold text-gray-300">Not enough overlapping data points</span>
            <span>
              A minimum of 4 overlapping data points are required to calculate the{' '}
              {method === 'pearson' ? 'Pearson' : 'Spearman Rank'} correlation between these
              biomarkers.
            </span>
          </div>
        )}
      </div>
      {!!text && (
        <div className="mt-4 flex flex-col items-end gap-2 pt-4 border-t border-gray-700 shrink-0">
          <CopyButton
            isCopied={isCopied}
            size="md"
            label="Copy Analysis"
            title="Copy analysis to clipboard"
            liveMessage="Analysis copied to clipboard"
            onClick={() =>
              copy(() => {
                const contentToCopy = text?.[0] || text?.[1] || ''
                const prefix =
                  Array.isArray(activeTarget) && activeTarget.length >= 2
                    ? `${activeTarget[0][0]} vs ${activeTarget[1][0]}\n\n`
                    : ''
                return prefix + contentToCopy
              })
            }
          />
          {copyError && (
            <div className="w-full text-right text-xs text-red-400" role="alert">
              {copyError}
            </div>
          )}
        </div>
      )}
    </Drawer>
  )
})
