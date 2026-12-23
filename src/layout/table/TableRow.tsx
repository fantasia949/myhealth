import React from 'react'
import cn from 'classnames'
import {
  ChartBarIcon,
  MinusIcon,
  CalculatorIcon,
  ArrowsRightLeftIcon,
} from '@heroicons/react/24/outline'
import { CORRELATION_EXCLUDED_BIOMARKERS } from '../../config/correlations'
import { Spinner } from '../../components/ui/Spinner'
import { ErrorBoundary } from '../../components/ui/ErrorBoundary'
import type { DisplayedEntry } from './types'

const LineChart = React.lazy(() => import('../../components/charts/LineChart'))
const BoxplotChart = React.lazy(() => import('../../components/charts/BoxplotChart'))
const HistogramChart = React.lazy(() => import('../../components/charts/HistogramChart'))

// Optimization: DataCell accepts stable props (displayValue, rawValue) instead of children
// to ensure React.memo works effectively. Passing JSX as children
// creates new object references on every render, defeating memoization.
const DataCell = React.memo(
  ({
    className,
    rawValue,
    onCopy,
    displayValue,
    isBad = false,
    showCopiedBelow = false,
    alignTooltipRight = false,
  }: {
    className?: string
    rawValue: string
    onCopy?: (text: string) => Promise<boolean | void>
    displayValue: string | number | null | undefined
    isBad?: boolean
    showCopiedBelow?: boolean
    alignTooltipRight?: boolean
  }) => {
    const [copied, setCopied] = React.useState(false)
    const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
    const isMountedRef = React.useRef(true)

    React.useEffect(() => {
      isMountedRef.current = true
      return () => {
        isMountedRef.current = false
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      }
    }, [])

    const handleInteraction = React.useCallback(async () => {
      try {
        if (onCopy) {
          const ok = await onCopy(rawValue)
          if (ok === false || !isMountedRef.current) return
        }
        if (!isMountedRef.current) return
        setCopied(true)
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
        copyTimerRef.current = setTimeout(() => {
          if (isMountedRef.current) setCopied(false)
        }, 2000)
      } catch (err) {
        console.error('Failed to copy cell value:', err)
      }
    }, [onCopy, rawValue])

    if (displayValue === null || displayValue === undefined || displayValue === '') {
      return <td className={className}></td>
    }

    if (
      (typeof displayValue === 'number' && Number.isNaN(displayValue)) ||
      (typeof displayValue === 'string' && displayValue.trim() === '') ||
      displayValue === '-'
    ) {
      return <td className={className}>{displayValue}</td>
    }

    const baseLabel =
      typeof displayValue === 'string' || typeof displayValue === 'number'
        ? `Copy ${displayValue}`
        : 'Copy value'

    return (
      <td className={cn((className ?? '').replace(/\bp-2\b/g, 'p-0'), 'relative group')}>
        <button
          type="button"
          onClick={handleInteraction}
          className="w-full h-full min-w-[24px] min-h-[24px] p-2 text-right cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-sm hover:bg-gray-600/30 transition-colors"
          aria-label={isBad ? `${baseLabel} (out of range)` : baseLabel}
          title={isBad ? 'Out of range — click to copy' : 'Copy to clipboard'}
        >
          {displayValue}
        </button>
        <span className="sr-only" aria-live="polite">
          {copied ? 'Copied to clipboard' : ''}
        </span>
        {copied && (
          <span
            aria-hidden="true"
            className={cn(
              'absolute transform px-2 py-1 text-xs text-white bg-blue-600 rounded shadow-lg z-50 animate-fade-in-out pointer-events-none whitespace-nowrap',
              alignTooltipRight
                ? 'right-0 sm:left-1/2 sm:right-auto sm:-translate-x-1/2'
                : 'left-1/2 -translate-x-1/2',
              showCopiedBelow ? 'top-full mt-1' : 'bottom-full mb-1',
            )}
          >
            Copied!
          </span>
        )}
      </td>
    )
  },
)

interface TableRowProps {
  entry: DisplayedEntry
  isSelected: boolean
  isExpanded: boolean
  isFirstRow?: boolean
  rowId: string
  toggleExpand: (id: string) => void
  onSelect: (name: string) => void
  onCorrelation: (name: string) => void
  setCorrelationBiomarker: (name: string | null) => void
  cellBaseClasses: string[]
  showOrigColumns: boolean
  averageCountValue: string
  visibleLeafColumnsCount: number
  onCellClick: (text: string) => Promise<boolean | void>
}

// Optimization: Extracted TableRow to prevent re-rendering all rows when one is selected.
// With React.memo, only the rows whose props change (e.g. selection state) will re-render.
export const TableRow = React.memo(
  ({
    entry,
    isSelected,
    isExpanded,
    isFirstRow = false,
    rowId,
    toggleExpand,
    onSelect,
    onCorrelation,
    setCorrelationBiomarker,
    cellBaseClasses,
    showOrigColumns,
    averageCountValue,
    visibleLeafColumnsCount,
    onCellClick,
  }: TableRowProps) => {
    const { name, values, visibleValues, visibleOptimality, visibleOriginValues, unit, extra } =
      entry
    const uniqueId = React.useId()
    const checkboxId = `row-check-${uniqueId}`
    const expandedId = `expanded-chart-${uniqueId}`
    const displayUnit = typeof unit === 'string' ? unit : ''

    const useOrigin = showOrigColumns && extra.hasOrigin

    const isCorrelationExcluded = CORRELATION_EXCLUDED_BIOMARKERS.includes(name)
    const correlationTitle = isCorrelationExcluded
      ? `${name} correlation is excluded`
      : `Correlate ${name} with other biomarkers`
    const correlationClass = isCorrelationExcluded
      ? 'text-gray-400 opacity-35 cursor-not-allowed'
      : 'hover:text-blue-400'
    const stickyBgClass = isSelected
      ? 'sm:bg-[#192848]/88 sm:backdrop-blur-md sm:group-hover/row:bg-[#1f3258]/92'
      : 'sm:bg-dark-table-row-solid/85 sm:backdrop-blur-md sm:group-odd/row:bg-[#2a2a2a]/85 sm:group-hover/row:bg-gray-700/88'

    return (
      <React.Fragment>
        <tr
          data-selected={isSelected ? 'true' : undefined}
          className={cn(
            'group/row transition-colors',
            isSelected
              ? 'bg-blue-900/40 hover:bg-blue-900/50'
              : 'hover:bg-gray-700/50 odd:bg-dark-accent-solid/30',
          )}
        >
          <td
            className={cn(
              'p-2 border-b border-r border-l border-gray-700 text-center w-[40px] min-w-[40px] max-w-[40px] sticky-left left-0 transition-colors',
              stickyBgClass,
            )}
          >
            <label className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center cursor-pointer">
              <input
                id={checkboxId}
                type="checkbox"
                className="w-4 h-4 text-blue-600 bg-gray-700 border-gray-600 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
                name={name}
                aria-label={`Select ${name}`}
                title={`Select ${name}`}
                onChange={() => onSelect(name)}
                checked={isSelected}
              />
            </label>
          </td>
          <td
            className={cn(
              'p-2 border-b border-r border-gray-700 text-center align-middle w-[112px] min-w-[112px] max-w-[112px] sticky-left left-[40px] transition-colors',
              stickyBgClass,
            )}
          >
            <div className="flex items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => toggleExpand(rowId)}
                title={isExpanded ? `Collapse chart for ${name}` : `Expand chart for ${name}`}
                className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center hover:text-blue-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded p-1"
                aria-label={isExpanded ? `Collapse chart for ${name}` : `Expand chart for ${name}`}
                aria-expanded={isExpanded}
                aria-controls={isExpanded ? expandedId : undefined}
              >
                {isExpanded ? (
                  <MinusIcon className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <ChartBarIcon className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                disabled={isCorrelationExcluded}
                onClick={() => onCorrelation(name)}
                title={correlationTitle}
                className={`min-w-[24px] min-h-[24px] inline-flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded p-1 ${correlationClass}`}
                aria-label={correlationTitle}
              >
                <ArrowsRightLeftIcon className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={isCorrelationExcluded}
                onClick={() => setCorrelationBiomarker(name)}
                title={
                  isCorrelationExcluded
                    ? `${name} supplement correlation is excluded`
                    : `Correlate ${name} with supplements`
                }
                className={`min-w-[24px] min-h-[24px] inline-flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded p-1 ${
                  isCorrelationExcluded
                    ? 'text-gray-400 opacity-35 cursor-not-allowed'
                    : 'hover:text-blue-400'
                }`}
                aria-label={
                  isCorrelationExcluded
                    ? `${name} supplement correlation is excluded`
                    : `Correlate ${name} with supplements`
                }
              >
                <CalculatorIcon className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </td>
          <th
            scope="row"
            className={cn(
              'p-2 border-b border-r border-gray-700 whitespace-nowrap sticky-left left-[152px] transition-colors',
              stickyBgClass,
            )}
            title={extra.description}
          >
            <label
              htmlFor={checkboxId}
              className="cursor-pointer hover:text-blue-200 block w-full h-full select-none"
            >
              {name}
              {useOrigin && (
                <span className="block sm:hidden text-[10px] font-normal text-blue-300">
                  {extra.originUnit || 'orig'}
                </span>
              )}
            </label>
          </th>
          {visibleValues?.map((baseValue: number | string | null | undefined, index: number) => {
            const hasOrigAtIndex =
              useOrigin && visibleOriginValues?.[index] != null && visibleOriginValues[index] !== ''
            const value = hasOrigAtIndex ? visibleOriginValues[index] : baseValue
            const baseClass = cellBaseClasses[index]
            const isBad =
              value != null && value !== '' && !!(visibleOptimality && visibleOptimality[index])
            return (
              <DataCell
                // Optimization: use pre-calculated base classes to avoid repetitive cn() calls in render loop
                className={isBad ? `${baseClass} v-bad` : baseClass}
                key={index}
                rawValue={value != null ? value.toString() : ''}
                displayValue={value}
                isBad={isBad}
                onCopy={onCellClick}
                showCopiedBelow={isFirstRow}
                alignTooltipRight={baseClass?.includes('is-latest')}
              />
            )
          })}
          <td className="p-2 border-b border-r border-gray-700 hidden lg:table-cell">
            {averageCountValue
              ? (() => {
                  const originVals = extra.originValues
                  const hasCompleteOrigin =
                    useOrigin &&
                    Array.isArray(originVals) &&
                    entry.values.every(
                      (v, i) =>
                        v == null || v === '' || (originVals[i] != null && originVals[i] !== ''),
                    )
                  return extra
                    .getSamples(+averageCountValue, 1, hasCompleteOrigin ? originVals : undefined)
                    .join(', ')
                })()
              : null}
          </td>
          <td className="p-2 border-b border-r border-gray-700 whitespace-nowrap text-center hidden md:table-cell">
            {extra.range}
          </td>
          <td className="p-2 border-b border-r border-gray-700 hidden sm:table-cell">
            {displayUnit}
          </td>
          {showOrigColumns && (
            <td className="p-2 border-b border-r border-gray-700 hidden sm:table-cell">
              {extra.hasOrigin ? extra.originUnit : ''}
            </td>
          )}
        </tr>
        {isExpanded && (
          <tr id={expandedId} className="bg-gray-900/75 backdrop-blur-sm">
            <td
              colSpan={visibleLeafColumnsCount}
              className="border-b border-r border-l border-gray-700"
            >
              <div className="sticky left-0 max-w-[calc(100vw-2rem)] sm:max-w-none">
                <ErrorBoundary
                  variant="inline"
                  onReset={() => toggleExpand(rowId)}
                  resetLabel="Dismiss"
                >
                  <React.Suspense
                    fallback={
                      <div
                        className="p-8 flex flex-col items-center justify-center gap-3 text-gray-400"
                        aria-busy="true"
                        role="status"
                        aria-live="polite"
                      >
                        <Spinner />
                        <span>Loading charts...</span>
                      </div>
                    }
                  >
                    {(extra.description || useOrigin) && (
                      <div className="px-3 pt-2 space-y-1">
                        {extra.description && (
                          <p className="text-xs text-gray-300 leading-relaxed">
                            {extra.description}
                          </p>
                        )}
                        {useOrigin && (
                          <p className="text-xs text-gray-400">
                            Charts display standardized values
                            {displayUnit ? ` (${displayUnit})` : ''}.
                          </p>
                        )}
                      </div>
                    )}
                    <div className="p-3 grid grid-cols-1 md:grid-cols-3 gap-4">
                      <LineChart
                        name={name}
                        values={values}
                        rangeStr={typeof extra.range === 'string' ? extra.range : undefined}
                      />
                      <BoxplotChart name={name} values={values} />
                      <HistogramChart name={name} values={values} />
                    </div>
                  </React.Suspense>
                </ErrorBoundary>
              </div>
            </td>
          </tr>
        )}
      </React.Fragment>
    )
  },
)
