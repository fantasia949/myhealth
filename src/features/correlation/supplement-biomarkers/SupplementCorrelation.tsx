import React, { useMemo } from 'react'
import { useAtomValue } from 'jotai'
import { noteValuesAtom, dataMapAtom } from '../../../atom/dataAtom'
import {
  correlationAdjustmentAtom,
  correlationAlphaAtom,
  correlationAlternativeAtom,
  correlationMethodAtom,
  effectiveCorrelationRangeAtom,
} from '../../../atom/correlationAtom'
import {
  applyPAdjustment,
  rankData,
  calculatePearson,
  parseFiniteNumber,
} from '../../../processors/stats'
import { SupplementCorrelationProps, CorrelationResult } from '../types'
import { CORRELATION_EXCLUDED_BIOMARKERS } from '../../../config/correlations'
import { escapeTsvCell } from '../../../utils/escapeTsv'
import { formatCoeff, formatPValue } from '../../../utils/format'
import { useCopyToClipboard } from '../../../hooks/useCopyToClipboard'
import CopyButton from '../../../components/ui/CopyButton'
import Drawer from '../../../components/ui/Drawer'
import CorrelationSettings from '../CorrelationSettings'
import SupplementCorrelationGraph from './SupplementCorrelationGraph'

const SupplementCorrelation = React.memo(
  ({ supplementName, onClose }: SupplementCorrelationProps) => {
    const [renderedSupplementName, setRenderedSupplementName] = React.useState<string | null>(
      supplementName,
    )
    if (supplementName && supplementName !== renderedSupplementName) {
      setRenderedSupplementName(supplementName)
    }
    const activeSupplementName = supplementName ?? renderedSupplementName

    const noteValues = useAtomValue(noteValuesAtom)
    const dataMap = useAtomValue(dataMapAtom)
    const alpha = useAtomValue(correlationAlphaAtom)
    const alternative = useAtomValue(correlationAlternativeAtom)
    const method = useAtomValue(correlationMethodAtom)
    const adjustment = useAtomValue(correlationAdjustmentAtom)
    const { startIndex, endIndex } = useAtomValue(effectiveCorrelationRangeAtom)

    const copyKey = activeSupplementName
      ? `${activeSupplementName}\0${method}\0${alpha}\0${alternative}\0${adjustment}\0${startIndex}\0${endIndex}`
      : ''
    const {
      isCopied,
      copyError,
      copy,
      reset: resetCopy,
    } = useCopyToClipboard({
      key: copyKey,
      failureMessage: 'Failed to copy correlations to clipboard.',
    })

    // alpha only filters visible correlations; keep raw stats cached across alpha changes.
    const allCorrelations = useMemo(() => {
      if (!activeSupplementName) return []

      const maxLen = noteValues.length
      const rangeStart = Math.max(0, startIndex)
      const rangeEnd = Math.min(maxLen - 1, endIndex)
      if (rangeEnd < rangeStart) return []

      const suppVector = new Int8Array(maxLen)

      for (let i = rangeStart; i <= rangeEnd; i++) {
        const note = noteValues[i]
        if (note?.supps?.includes(activeSupplementName)) {
          suppVector[i] = 1
        }
      }

      let hasSuppVariation = false
      const firstVal = suppVector[rangeStart]
      for (let i = rangeStart + 1; i <= rangeEnd; i++) {
        if (suppVector[i] !== firstVal) {
          hasSuppVariation = true
          break
        }
      }
      if (!hasSuppVariation) return []

      const results: CorrelationResult[] = []
      const options = { alpha: 0.05, alternative }
      const rangeLen = rangeEnd - rangeStart + 1
      const sharedValidIndices = new Int32Array(rangeLen)
      const sharedFilteredBiomarkerValues = new Float64Array(rangeLen)
      const sharedFilteredSuppVector = new Float64Array(rangeLen)

      for (const [biomarkerId, biomarkerEntry] of dataMap.entries()) {
        if (biomarkerEntry[3]?.inferred || CORRELATION_EXCLUDED_BIOMARKERS.includes(biomarkerId)) {
          continue
        }
        const rawValues = biomarkerEntry[1]
        const inferredIndices = biomarkerEntry[3]?.inferredIndices

        if (rawValues.length !== maxLen) {
          console.warn(
            'Biomarker values and notes length mismatch',
            biomarkerId,
            rawValues.length,
            maxLen,
          )
        }

        const overlapEnd = Math.min(rawValues.length - 1, rangeEnd)
        let count = 0

        for (let i = rangeStart; i <= overlapEnd; i++) {
          if (inferredIndices?.[i]) continue
          const numVal = parseFiniteNumber(rawValues[i])
          if (!Number.isNaN(numVal)) {
            sharedFilteredBiomarkerValues[count] = numVal
            sharedValidIndices[count] = i
            count++
          }
        }

        if (count < 3) continue

        const filteredBiomarkerValues = sharedFilteredBiomarkerValues.subarray(0, count)
        const filteredSuppVector = sharedFilteredSuppVector.subarray(0, count)

        let localSuppFrequency = 0
        for (let k = 0; k < count; k++) {
          const v = suppVector[sharedValidIndices[k]]
          filteredSuppVector[k] = v
          if (v === 1) localSuppFrequency++
        }

        let hasBiomarkerVariation = false
        const firstBioVal = filteredBiomarkerValues[0]
        for (let k = 1; k < count; k++) {
          if (filteredBiomarkerValues[k] !== firstBioVal) {
            hasBiomarkerVariation = true
            break
          }
        }
        if (!hasBiomarkerVariation) continue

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

        if (!Number.isNaN(rho)) {
          results.push({
            name: biomarkerId,
            rho,
            pValue: pVal,
            count: localSuppFrequency,
          })
        }
      }

      return results.sort(
        (a, b) =>
          a.pValue - b.pValue || Math.abs(b.rho) - Math.abs(a.rho) || a.name.localeCompare(b.name),
      )
    }, [activeSupplementName, noteValues, dataMap, alternative, method, startIndex, endIndex])

    const correlations = useMemo(() => {
      // The correction family is all biomarkers tested here, not just those passing alpha.
      const rawP = new Float64Array(allCorrelations.length)
      for (let i = 0; i < allCorrelations.length; i++) rawP[i] = allCorrelations[i].pValue
      const effectiveP = applyPAdjustment(rawP, adjustment)
      const result: CorrelationResult[] = []
      for (let i = 0; i < allCorrelations.length; i++) {
        if (effectiveP[i] <= alpha) {
          result.push(
            adjustment === 'fdr'
              ? { ...allCorrelations[i], qValue: effectiveP[i] }
              : allCorrelations[i],
          )
        }
      }
      return result
    }, [allCorrelations, alpha, adjustment])

    const metricLabel = method === 'pearson' ? 'r' : 'Rho'

    const rowElements = React.useMemo(() => {
      const rows = []
      for (let i = 0; i < correlations.length; i++) {
        const item = correlations[i]
        rows.push(
          <tr key={item.name} className="hover:bg-gray-800/50 transition-colors">
            <td className="py-2 pr-2 text-sm text-gray-200 break-words">{item.name}</td>
            <td className="py-2 px-2 text-sm text-right text-gray-400 font-mono whitespace-nowrap">
              {item.count}
            </td>
            <td
              className={`py-2 px-2 text-sm text-right font-mono whitespace-nowrap ${
                item.pValue < 0.001 ? 'text-green-400 font-bold' : 'text-gray-300'
              }`}
            >
              {formatPValue(item.pValue)}
            </td>
            {adjustment === 'fdr' && (
              <td className="py-2 px-2 text-sm text-right font-mono whitespace-nowrap text-gray-300">
                {formatPValue(item.qValue ?? item.pValue)}
              </td>
            )}
            <td className="py-2 pl-2 text-sm text-right text-gray-400 font-mono whitespace-nowrap">
              {formatCoeff(item.rho, 3, { signed: true })}
            </td>
          </tr>,
        )
      }
      return rows
    }, [correlations, adjustment])

    return (
      <Drawer
        open={!!supplementName}
        onClose={onClose}
        title={`Correlations: ${activeSupplementName ?? ''}`}
        panelClassName="w-full max-w-2xl bg-[#222222] text-dark-text border-l border-gray-700 flex flex-col"
        headerClassName="p-6 pb-2 border-b border-gray-700 flex justify-between items-center shrink-0 gap-2"
        headerActions={
          correlations.length > 0 ? (
            <CopyButton
              isCopied={isCopied}
              liveMessage="Correlations copied to clipboard"
              title="Copy correlations to clipboard"
              ariaLabel="Copy correlations to clipboard"
              onClick={() =>
                copy(() => {
                  const isFdr = adjustment === 'fdr'
                  const header = `Biomarker\tFreq\tP-Value\t${isFdr ? 'Q-Value (FDR)\t' : ''}${metricLabel}\n`
                  const rows = correlations
                    .map(
                      (item) =>
                        `${escapeTsvCell(item.name)}\t${item.count}\t${formatPValue(item.pValue, 6)}\t${isFdr ? `${formatPValue(item.qValue ?? item.pValue, 6)}\t` : ''}${formatCoeff(item.rho, 4, { signed: true })}`,
                    )
                    .join('\n')
                  return header + rows
                })
              }
            />
          ) : undefined
        }
        afterLeave={() => {
          setRenderedSupplementName(null)
          resetCopy()
        }}
      >
        <div className="flex-1 overflow-y-auto p-6 pt-3 relative">
          {copyError && (
            <div
              className="mb-3 p-2 rounded border border-red-700 bg-red-900/30 text-xs text-red-300"
              role="alert"
            >
              {copyError}
            </div>
          )}
          <CorrelationSettings idPrefix="supp-bio" />
          {correlations.length === 0 ? (
            <div
              className="flex flex-col items-center justify-center h-64 text-gray-400 text-center px-4"
              role="status"
              aria-live="polite"
            >
              <div>
                No significant correlations found ({adjustment === 'fdr' ? 'q' : 'p'} &le; {alpha}).
              </div>
              <div className="text-xs mt-1 text-gray-400">
                Try raising the Alpha threshold or switching the hypothesis.
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-8">
              <div className="h-[400px] w-full shrink-0 border border-gray-700 rounded bg-[#1a1a1a] overflow-hidden">
                {activeSupplementName && (
                  <SupplementCorrelationGraph
                    supplementName={activeSupplementName}
                    correlations={correlations}
                    method={method}
                  />
                )}
              </div>
              <div className="overflow-x-auto max-h-[60vh] overflow-y-auto">
                <table
                  className="min-w-full divide-y divide-gray-700"
                  aria-label={`Biomarker correlations for ${activeSupplementName ?? 'selected supplement'}`}
                >
                  <thead className="sticky top-0 z-10 bg-[#222222]">
                    <tr>
                      <th
                        scope="col"
                        className="py-3 pr-2 text-left text-xs font-medium text-gray-400 uppercase tracking-wider"
                      >
                        Biomarker
                      </th>
                      <th
                        scope="col"
                        className="py-3 px-2 text-right text-xs font-medium text-gray-400 uppercase tracking-wider"
                      >
                        Freq
                      </th>
                      <th
                        scope="col"
                        className="py-3 px-2 text-right text-xs font-medium text-gray-400 uppercase tracking-wider"
                      >
                        P-Value
                      </th>
                      {adjustment === 'fdr' && (
                        <th
                          scope="col"
                          className="py-3 px-2 text-right text-xs font-medium text-gray-400 uppercase tracking-wider"
                        >
                          Q-Value
                        </th>
                      )}
                      <th
                        scope="col"
                        className="py-3 pl-2 text-right text-xs font-medium text-gray-400 uppercase tracking-wider"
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
      </Drawer>
    )
  },
)

export default SupplementCorrelation
