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
import { BiomarkerCorrelationProps, CorrelationResult } from '../types'
import { escapeTsvCell } from '../../../utils/escapeTsv'
import { formatCoeff, formatPValue } from '../../../utils/format'
import { useCopyToClipboard } from '../../../hooks/useCopyToClipboard'
import CopyButton from '../../../components/ui/CopyButton'
import Drawer from '../../../components/ui/Drawer'
import CorrelationSettings from '../CorrelationSettings'
import BiomarkerCorrelationGraph from './BiomarkerCorrelationGraph'
import BiomarkerCorrelationBumpChart from './BiomarkerCorrelationBumpChart'

const BiomarkerCorrelation = React.memo(({ biomarkerId, onClose }: BiomarkerCorrelationProps) => {
  const [renderedBiomarkerId, setRenderedBiomarkerId] = React.useState<string | null>(biomarkerId)
  if (biomarkerId && biomarkerId !== renderedBiomarkerId) {
    setRenderedBiomarkerId(biomarkerId)
  }
  const activeBiomarkerId = biomarkerId ?? renderedBiomarkerId

  const noteValues = useAtomValue(noteValuesAtom)
  const dataMap = useAtomValue(dataMapAtom)
  const alpha = useAtomValue(correlationAlphaAtom)
  const alternative = useAtomValue(correlationAlternativeAtom)
  const method = useAtomValue(correlationMethodAtom)
  const adjustment = useAtomValue(correlationAdjustmentAtom)
  const { startIndex, endIndex } = useAtomValue(effectiveCorrelationRangeAtom)

  const copyKey = activeBiomarkerId
    ? `${activeBiomarkerId}\0${method}\0${alpha}\0${alternative}\0${adjustment}\0${startIndex}\0${endIndex}`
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
    if (!activeBiomarkerId) return []

    const biomarkerEntry = dataMap.get(activeBiomarkerId)
    if (!biomarkerEntry) return []

    const rawValues = biomarkerEntry[1]
    const inferredIndices = biomarkerEntry[3]?.inferredIndices

    if (rawValues.length !== noteValues.length) {
      console.warn(
        'Biomarker values and notes length mismatch',
        rawValues.length,
        noteValues.length,
      )
    }

    const results: CorrelationResult[] = []
    const maxLen = rawValues.length
    const rangeStart = Math.max(0, startIndex)
    const rangeEnd = Math.min(maxLen - 1, noteValues.length - 1, endIndex)
    const validIndicesArray = new Int32Array(Math.max(0, rangeEnd - rangeStart + 1))
    const filteredBiomarkerValuesArray = new Float64Array(Math.max(0, rangeEnd - rangeStart + 1))
    let count = 0

    for (let index = rangeStart; index <= rangeEnd; index++) {
      if (inferredIndices?.[index]) continue
      const numVal = parseFiniteNumber(rawValues[index])
      if (!Number.isNaN(numVal)) {
        validIndicesArray[count] = index
        filteredBiomarkerValuesArray[count] = numVal
        count++
      }
    }

    const validIndices = validIndicesArray.subarray(0, count)
    const filteredBiomarkerValues = filteredBiomarkerValuesArray.subarray(0, count)

    if (count < 3) return []

    let hasBiomarkerVariation = false
    const firstBioVal = filteredBiomarkerValues[0]
    for (let i = 1; i < count; i++) {
      if (filteredBiomarkerValues[i] !== firstBioVal) {
        hasBiomarkerVariation = true
        break
      }
    }
    if (!hasBiomarkerVariation) return []

    const continuousBiomarker =
      method === 'pearson' ? filteredBiomarkerValues : rankData(filteredBiomarkerValues)

    // Lazily build supplement vectors over valid indices only
    const suppVectors = new Map<string, Int8Array>()
    const options = { alpha: 0.05, alternative }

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

    for (const [suppName, filteredSuppVector] of suppVectors.entries()) {
      let suppFrequency = 0
      for (let k = 0; k < count; k++) {
        if (filteredSuppVector[k] === 1) {
          suppFrequency++
        }
      }

      const firstVal = filteredSuppVector[0]
      let hasSuppVariation = false
      for (let k = 1; k < count; k++) {
        if (filteredSuppVector[k] !== firstVal) {
          hasSuppVariation = true
          break
        }
      }
      if (!hasSuppVariation) continue

      const result = calculatePearson(continuousBiomarker, filteredSuppVector, options)
      const rho = result.pcorr
      const pVal = result.pValue

      if (!Number.isNaN(rho)) {
        results.push({
          name: suppName,
          rho,
          pValue: pVal,
          count: suppFrequency,
        })
      }
    }

    return results.sort(
      (a, b) =>
        a.pValue - b.pValue || Math.abs(b.rho) - Math.abs(a.rho) || a.name.localeCompare(b.name),
    )
  }, [activeBiomarkerId, noteValues, dataMap, alternative, method, startIndex, endIndex])

  const correlations = useMemo(() => {
    // The correction family is all supplements tested here, not just those passing alpha.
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

  return (
    <Drawer
      open={!!biomarkerId}
      onClose={onClose}
      title={`Correlations: ${activeBiomarkerId ?? ''}`}
      panelClassName="w-full max-w-2xl bg-[#222222] text-dark-text border-l border-gray-700 flex flex-col"
      headerClassName="p-6 pb-2 border-b border-gray-700 flex justify-between items-center shrink-0 gap-2"
      headerActions={
        correlations.length > 0 ? (
          <CopyButton
            isCopied={isCopied}
            liveMessage="Correlations copied to clipboard"
            title="Copy analysis to clipboard"
            ariaLabel="Copy analysis to clipboard"
            onClick={() =>
              copy(() => {
                const isFdr = adjustment === 'fdr'
                const header = `Supplement\tFreq\tP-Value\t${isFdr ? 'Q-Value (FDR)\t' : ''}${metricLabel}\n`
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
        setRenderedBiomarkerId(null)
        resetCopy()
      }}
    >
      <div className="overflow-y-auto flex-grow p-6 pt-3">
        {copyError && (
          <div
            className="mb-3 p-2 rounded border border-red-700 bg-red-900/30 text-xs text-red-300"
            role="alert"
          >
            {copyError}
          </div>
        )}
        <CorrelationSettings idPrefix="bio-supp" />
        {activeBiomarkerId && correlations.length > 0 && (
          <BiomarkerCorrelationGraph
            biomarkerId={activeBiomarkerId}
            correlations={correlations}
            method={method}
          />
        )}
        {activeBiomarkerId && correlations.length >= 2 && (
          <BiomarkerCorrelationBumpChart
            targetBiomarker={activeBiomarkerId}
            correlations={correlations}
            noteValues={noteValues}
          />
        )}
        <div className="overflow-x-auto overflow-y-auto max-h-[60vh] mt-6">
          <table
            className="min-w-full divide-y divide-gray-700"
            aria-label={`Supplement correlations for ${activeBiomarkerId ?? 'selected biomarker'}`}
          >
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
                {adjustment === 'fdr' && (
                  <th
                    scope="col"
                    className="py-3 px-2 text-right text-xs font-medium text-gray-400 uppercase tracking-wider bg-[#222222]"
                  >
                    Q-Value
                  </th>
                )}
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
                  <td className="py-2 pr-2 text-sm text-gray-200 break-words">{item.name}</td>
                  <td className="py-2 px-2 text-sm text-right font-mono text-gray-400 whitespace-nowrap">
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
                  <td className="py-2 pl-2 text-sm text-right font-mono text-gray-400 whitespace-nowrap">
                    {formatCoeff(item.rho, 3, { signed: true })}
                  </td>
                </tr>
              ))}
              {correlations.length === 0 && (
                <tr>
                  <td
                    colSpan={adjustment === 'fdr' ? 5 : 4}
                    className="py-8 text-center text-sm text-gray-400"
                    role="status"
                    aria-live="polite"
                  >
                    <div>
                      No correlations found ({adjustment === 'fdr' ? 'q' : 'p'} &le; {alpha}).
                    </div>
                    <div className="text-xs mt-1 text-gray-400">
                      Try raising the Alpha threshold or switching the hypothesis.
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Drawer>
  )
})

export default BiomarkerCorrelation
