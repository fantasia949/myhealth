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
  }: {
    className?: string
    rawValue: string
    onCopy?: (text: string) => Promise<void>
    displayValue: string | number | null
  }) => {
    const [copied, setCopied] = React.useState(false)
    const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

    React.useEffect(() => {
      return () => {
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      }
    }, [])

    const handleInteraction = React.useCallback(async () => {
      try {
        if (onCopy) await onCopy(rawValue)
        setCopied(true)
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
        copyTimerRef.current = setTimeout(() => setCopied(false), 1500)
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

    return (
      <td className={cn(className, 'relative group')}>
        <button
          type="button"
          onClick={handleInteraction}
          className="w-full h-full text-right cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-sm hover:bg-gray-600/30 transition-colors"
          aria-label={
            typeof displayValue === 'string' || typeof displayValue === 'number'
              ? `Copy ${displayValue}`
              : 'Copy value'
          }
          title="Copy to clipboard"
        >
          {displayValue}
        </button>
        <span className="sr-only" aria-live="polite">
          {copied ? 'Copied to clipboard' : ''}
        </span>
        {copied && (
          <span
            aria-hidden="true"
            className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-1 px-2 py-1 text-xs text-white bg-blue-600 rounded shadow-lg z-50 animate-fade-in-out pointer-events-none whitespace-nowrap"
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
  rowId: string
  toggleExpand: (id: string) => void
  onSelect: (name: string) => void
  onCorrelation: (name: string) => void
  setCorrelationBiomarker: (name: string | null) => void
  cellBaseClasses: string[]
  showOrigColumns: boolean
  averageCountValue: string
  visibleLeafColumnsCount: number
  onCellClick: (text: string) => Promise<void>
}

// Optimization: Extracted TableRow to prevent re-rendering all rows when one is selected.
// With React.memo, only the rows whose props change (e.g. selection state) will re-render.
export const TableRow = React.memo(
  ({
    entry,
    isSelected,
    isExpanded,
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
    const safeNameId = String(rowId).replace(/[^a-zA-Z0-9-_]/g, '-')
    const displayUnit = typeof unit === 'string' ? unit : ''

    const useOrigin = showOrigColumns && extra.hasOrigin
    const valuesToMap = useOrigin ? visibleOriginValues : visibleValues

    const isCorrelationExcluded = CORRELATION_EXCLUDED_BIOMARKERS.includes(name)
    const correlationTitle = isCorrelationExcluded
      ? `${name} correlation is excluded`
      : `Correlate ${name} with other biomarkers`
    const correlationClass = isCorrelationExcluded
      ? 'text-gray-600 cursor-not-allowed opacity-50'
      : 'hover:text-blue-400'

    return (
      <React.Fragment>
        <tr
          className={cn(
            'border-b border-gray-700 transition-colors',
            isSelected
              ? 'bg-blue-900/40 hover:bg-blue-900/50'
              : 'hover:bg-gray-700 odd:bg-dark-accent',
          )}
        >
          <td className="p-2 border border-gray-700 text-center">
            <input
              id={safeNameId}
              type="checkbox"
              className="w-4 h-4 text-blue-600 bg-gray-700 border-gray-600 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
              name={name}
              aria-label={`Select ${name}`}
              title={`Select ${name}`}
              onChange={() => onSelect(name)}
              checked={isSelected}
            />
          </td>
          <td className="p-2 border border-gray-700 text-center align-middle">
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => toggleExpand(rowId)}
                title={isExpanded ? `Collapse chart for ${name}` : `Expand chart for ${name}`}
                className="hover:text-blue-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded p-1"
                aria-label={isExpanded ? `Collapse chart for ${name}` : `Expand chart for ${name}`}
                aria-expanded={isExpanded}
                aria-controls={`expanded-chart-${safeNameId}`}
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
                className={`focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded p-1 ${correlationClass}`}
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
                className={`focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded p-1 ${
                  isCorrelationExcluded
                    ? 'text-gray-600 cursor-not-allowed opacity-50'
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
            className="p-2 border border-gray-700 whitespace-nowrap sticky-left bg-dark-table-row-solid"
            title={extra.description}
          >
            <label
              htmlFor={safeNameId}
              className="cursor-pointer hover:text-blue-400 block w-full h-full select-none"
            >
              {name}
            </label>
          </th>
          {valuesToMap?.map((value: number | string | null, index: number) => {
            const baseClass = cellBaseClasses[index]
            const isBad = visibleOptimality && visibleOptimality[index]
            return (
              <DataCell
                // Optimization: use pre-calculated base classes to avoid repetitive cn() calls in render loop
                className={isBad ? `${baseClass} v-bad` : baseClass}
                key={index}
                rawValue={value != null ? value.toString() : ''}
                displayValue={value}
                onCopy={onCellClick}
              />
            )
          })}
          <td className="p-2 border border-gray-700 hidden lg:table-cell">
            {averageCountValue ? extra.getSamples(+averageCountValue).join(', ') : null}
          </td>
          <td className="p-2 border border-gray-700 whitespace-nowrap text-center hidden md:table-cell">
            {extra.range}
          </td>
          <td className="p-2 border border-gray-700 hidden sm:table-cell">{displayUnit}</td>
          {showOrigColumns && (
            <td className="p-2 border border-gray-700 hidden lg:table-cell">
              {extra.hasOrigin ? extra.originUnit : ''}
            </td>
          )}
        </tr>
        {isExpanded && (
          <tr id={`expanded-chart-${safeNameId}`} className="bg-gray-800">
            <td colSpan={visibleLeafColumnsCount} className="border border-gray-700">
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
            </td>
          </tr>
        )}
      </React.Fragment>
    )
  },
)
