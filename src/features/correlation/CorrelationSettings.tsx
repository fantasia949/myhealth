import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import {
  ALLOWED_ALPHA_VALUES,
  correlationAdjustmentAtom,
  correlationAlphaAtom,
  correlationAlternativeAtom,
  correlationDateRangeAtom,
  correlationMethodAtom,
  effectiveCorrelationRangeAtom,
  type AdjustmentType,
  type AlternativeType,
  type MethodType,
} from '../../atom/correlationAtom'
import { formattedLabels } from '../../data'

interface CorrelationSettingsProps {
  idPrefix: string
  className?: string
  compact?: boolean
  onAlternativeChange?: (nextAlternative: AlternativeType) => void
}

export default function CorrelationSettings({
  idPrefix,
  className = 'mb-4 p-3 border border-gray-700 rounded bg-dark-bg/50 flex flex-col gap-2',
  compact = true,
  onAlternativeChange,
}: CorrelationSettingsProps) {
  const [method, setMethod] = useAtom(correlationMethodAtom)
  const [alpha, setAlpha] = useAtom(correlationAlphaAtom)
  const [alternative, setAlternative] = useAtom(correlationAlternativeAtom)
  const [adjustment, setAdjustment] = useAtom(correlationAdjustmentAtom)
  const { startIndex, endIndex, isFiltered } = useAtomValue(effectiveCorrelationRangeAtom)
  const setDateRange = useSetAtom(correlationDateRangeAtom)

  const maxIndex = Math.max(0, formattedLabels.length - 1)
  const selectedCount = formattedLabels.length > 0 ? endIndex - startIndex + 1 : 0

  const labelClass = compact ? 'text-[11px] text-gray-400' : 'text-xs text-gray-400'
  const selectClass =
    'min-h-[24px] px-2 py-1 bg-dark-bg border border-gray-600 rounded text-xs text-white focus:border-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer'

  const handleRangeChange = (nextStart: number, nextEnd: number) => {
    if (nextStart === 0 && nextEnd === maxIndex) {
      setDateRange(null)
    } else {
      setDateRange([nextStart, nextEnd])
    }
  }

  return (
    <div className={className}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${idPrefix}-method`} className={labelClass}>
            Method
          </label>
          <select
            id={`${idPrefix}-method`}
            value={method}
            onChange={(e) => setMethod(e.target.value as MethodType)}
            className={selectClass}
          >
            <option value="spearman">Spearman</option>
            <option value="pearson">Pearson</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${idPrefix}-alpha`} className={labelClass}>
            Alpha
          </label>
          <select
            id={`${idPrefix}-alpha`}
            value={alpha}
            onChange={(e) => setAlpha(Number(e.target.value))}
            className={selectClass}
          >
            {ALLOWED_ALPHA_VALUES.map((val) => (
              <option key={val} value={val}>
                {val}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${idPrefix}-alt`} className={labelClass}>
            Hypothesis
          </label>
          <select
            id={`${idPrefix}-alt`}
            value={alternative}
            onChange={(e) => {
              const nextAlternative = e.target.value as AlternativeType
              setAlternative(nextAlternative)
              onAlternativeChange?.(nextAlternative)
            }}
            className={selectClass}
          >
            <option value="two-sided">Two-sided</option>
            <option value="less">Less</option>
            <option value="greater">Greater</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${idPrefix}-adjust`} className={labelClass}>
            Correction
          </label>
          <select
            id={`${idPrefix}-adjust`}
            value={adjustment}
            onChange={(e) => setAdjustment(e.target.value as AdjustmentType)}
            className={selectClass}
          >
            <option value="fdr">FDR (BH)</option>
            <option value="none">None</option>
          </select>
        </div>
      </div>

      {formattedLabels.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-700/60">
          <span className={`${labelClass} shrink-0`}>Date Range:</span>
          <div className="flex items-center gap-1.5">
            <label htmlFor={`${idPrefix}-date-from`} className="sr-only">
              From test date
            </label>
            <select
              id={`${idPrefix}-date-from`}
              aria-label="From test date"
              value={startIndex}
              onChange={(e) => {
                const nextStart = Number(e.target.value)
                handleRangeChange(nextStart, Math.max(nextStart, endIndex))
              }}
              className={selectClass}
            >
              {formattedLabels.map((lbl, idx) => (
                <option key={`${lbl}-${idx}`} value={idx} disabled={idx > endIndex}>
                  {lbl}
                </option>
              ))}
            </select>
            <span className="text-xs text-gray-400" aria-hidden="true">
              –
            </span>
            <label htmlFor={`${idPrefix}-date-to`} className="sr-only">
              To test date
            </label>
            <select
              id={`${idPrefix}-date-to`}
              aria-label="To test date"
              value={endIndex}
              onChange={(e) => {
                const nextEnd = Number(e.target.value)
                handleRangeChange(Math.min(startIndex, nextEnd), nextEnd)
              }}
              className={selectClass}
            >
              {formattedLabels.map((lbl, idx) => (
                <option key={`${lbl}-${idx}`} value={idx} disabled={idx < startIndex}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>
          <span className="text-[11px] text-gray-400 font-mono">
            ({selectedCount}/{formattedLabels.length} tests)
          </span>
          {isFiltered && (
            <button
              type="button"
              aria-label="Reset date range"
              onClick={() => setDateRange(null)}
              className="min-h-[24px] px-2 py-0.5 text-xs text-blue-400 hover:text-blue-300 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      )}
    </div>
  )
}
