import { useAtom } from 'jotai'
import {
  ALLOWED_ALPHA_VALUES,
  correlationAdjustmentAtom,
  correlationAlphaAtom,
  correlationAlternativeAtom,
  correlationMethodAtom,
  type AdjustmentType,
  type AlternativeType,
  type MethodType,
} from '../../atom/correlationAtom'

interface CorrelationSettingsProps {
  idPrefix: string
  className?: string
  compact?: boolean
  onAlternativeChange?: (nextAlternative: AlternativeType) => void
}

export default function CorrelationSettings({
  idPrefix,
  className = 'mb-4 p-3 border border-gray-700 rounded bg-dark-bg/50 grid grid-cols-1 sm:grid-cols-4 gap-2',
  compact = true,
  onAlternativeChange,
}: CorrelationSettingsProps) {
  const [method, setMethod] = useAtom(correlationMethodAtom)
  const [alpha, setAlpha] = useAtom(correlationAlphaAtom)
  const [alternative, setAlternative] = useAtom(correlationAlternativeAtom)
  const [adjustment, setAdjustment] = useAtom(correlationAdjustmentAtom)

  const labelClass = compact ? 'text-[11px] text-gray-400' : 'text-xs text-gray-400'
  const selectClass =
    'min-h-[24px] px-2 py-1 bg-dark-bg border border-gray-600 rounded text-xs text-white focus:border-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer'

  return (
    <div className={className}>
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
  )
}
