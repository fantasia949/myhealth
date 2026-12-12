import SupplementsPopover from '../components/ui/SupplementsPopover'
import React from 'react'
import cn from 'classnames'
import { labels } from '../data'
import {
  visibleDataAtom,
  notesAtom,
  filterTextAtom,
  tagAtom,
  averageCountAtom,
} from '../atom/dataAtom'
import { useAtomValue } from 'jotai'
import {
  useTable,
  createFilteredRowModel,
  createColumnHelper,
  flexRender,
  createGroupedRowModel,
  createExpandedRowModel,
  GroupingState,
  ExpandedState,
  tableFeatures,
  filterFns,
  columnFilteringFeature,
  rowExpandingFeature,
  columnGroupingFeature,
  rowSelectionFeature,
  columnVisibilityFeature,
} from '@tanstack/react-table'
import {
  ChevronRightIcon,
  ChevronDownIcon,
  ChartBarIcon,
  MinusIcon,
  CalculatorIcon,
  ArrowsRightLeftIcon,
  InboxIcon,
  MagnifyingGlassIcon,
} from '@heroicons/react/24/outline'
import { BioMarker } from '../types/biomarker'

const BiomarkerCorrelation = React.lazy(
  () => import('../features/correlation/BiomarkerCorrelation'),
)

export interface TableProps {
  onOriginValueToggle: (checked: boolean) => void
  onCorrelation: (name: string) => void
  showOrigColumns: boolean
  selected: string[]
  onSelect: (name: string) => void
  showRecords: number
  onClearFilters?: () => void
  setCorrelationSupplement?: (name: string | null) => void
}

export type DisplayedEntry = {
  name: string
  values: number[]
  visibleValues: number[]
  visibleOptimality: boolean[] | null
  visibleOriginValues: (number | string | null)[] | null | undefined
  unit: string
  extra: BioMarker[3]
  tag: string
  displayTag: string
  sortKey: string
}
import { CORRELATION_EXCLUDED_BIOMARKERS } from '../config/correlations'
import { Spinner } from '../components/ui/Spinner'

const LineChart = React.lazy(() => import('../components/charts/LineChart'))
const BoxplotChart = React.lazy(() => import('../components/charts/BoxplotChart'))
const HistogramChart = React.lazy(() => import('../components/charts/HistogramChart'))

const features = tableFeatures({
  columnFilteringFeature,
  rowExpandingFeature,
  columnGroupingFeature,
  rowSelectionFeature,
  columnVisibilityFeature,
  filteredRowModel: createFilteredRowModel(),
  groupedRowModel: createGroupedRowModel(),
  expandedRowModel: createExpandedRowModel(),
  filterFns,
})
export type TableFeaturesType = typeof features
const columnHelper = createColumnHelper<TableFeaturesType, DisplayedEntry>()

function getKeyFromTime(label: string) {
  return label.slice(0, 2) + '/' + label.slice(2, 4)
}

// Optimization: DataCell accepts stable props (unit, displayValue) instead of children
// to ensure React.memo works effectively. Passing JSX as children (e.g. <a...>)
// creates new object references on every render, defeating memoization.
const DataCell = React.memo(
  ({
    className,
    rawValue,
    onCopy,
    unit,
    displayValue,
  }: {
    className?: string
    rawValue: string
    onCopy?: (text: string) => Promise<void>
    unit: string | { url: string } | undefined
    displayValue: string | number | null
  }) => {
    const [copied, setCopied] = React.useState(false)

    const handleInteraction = React.useCallback(async () => {
      if (onCopy) await onCopy(rawValue)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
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

    const isUrlUnit =
      typeof unit === 'object' && unit !== null && 'url' in unit && typeof unit.url === 'string'

    if (isUrlUnit) {
      return (
        <td className={className}>
          <a
            href={(unit as { url: string }).url}
            target="_blank"
            rel="noreferrer"
            className="text-blue-400 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-sm"
          >
            {displayValue}
          </a>
        </td>
      )
    }

    return (
      <td
        className={cn(
          className,
          'relative group focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-sm hover:bg-gray-600/30 transition-colors',
        )}
        onClick={handleInteraction}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            handleInteraction()
          }
        }}
        role="button"
        aria-label={
          typeof displayValue === 'string' || typeof displayValue === 'number'
            ? `Copy ${displayValue}`
            : 'Copy value'
        }
        title="Copy to clipboard"
      >
        {displayValue}
        {copied && (
          <span
            className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-1 px-2 py-1 text-xs text-white bg-blue-600 rounded shadow-lg z-50 animate-fade-in-out pointer-events-none whitespace-nowrap"
            aria-live="polite"
          >
            Copied!
          </span>
        )}
      </td>
    )
  },
)

// Optimization: Extracted TableRow to prevent re-rendering all rows when one is selected.
// With React.memo, only the rows whose props change (e.g. selection state) will re-render.
const TableRow = React.memo(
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
  }: {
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
  }) => {
    const { name, values, visibleValues, visibleOptimality, visibleOriginValues, unit, extra } =
      entry
    const safeNameId = String(name).replace(/[^a-zA-Z0-9-_]/g, '-')

    let displayUnit = ''
    if (typeof unit === 'string') {
      displayUnit = unit
    } else if (unit && typeof unit === 'object' && 'url' in unit) {
      displayUnit = (unit as { url: string }).url
    }

    const useOrigin = showOrigColumns && extra.hasOrigin
    const valuesToMap = useOrigin ? visibleOriginValues : visibleValues
    const cellUnit = useOrigin ? extra.originUnit : unit

    const isCorrelationExcluded = CORRELATION_EXCLUDED_BIOMARKERS.includes(name)
    const isExcludedFromSuppCorr = isCorrelationExcluded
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
                disabled={isExcludedFromSuppCorr}
                onClick={() => setCorrelationBiomarker(name)}
                title={
                  isExcludedFromSuppCorr
                    ? `${name} supplement correlation is excluded`
                    : `Correlate ${name} with supplements`
                }
                className={`focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded p-1 ${
                  isExcludedFromSuppCorr
                    ? 'text-gray-600 cursor-not-allowed opacity-50'
                    : 'hover:text-blue-400'
                }`}
                aria-label={
                  isExcludedFromSuppCorr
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
            className="p-2 border border-gray-700 whitespace-nowrap sticky-left bg-dark-table-row"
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
                unit={cellUnit}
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

const columns: any[] = [
  columnHelper.display({
    id: 'selection',
    header: ({ table }) => (
      <input
        type="checkbox"
        className="w-4 h-4 text-blue-600 bg-gray-700 border-gray-600 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
        checked={table.getIsAllRowsSelected()}
        onChange={table.getToggleAllRowsSelectedHandler()}
        aria-label="Select all rows"
        title="Select all rows"
      />
    ),
    cell: ({ row }) => (
      <input
        type="checkbox"
        className="w-4 h-4 text-blue-600 bg-gray-700 border-gray-600 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
        checked={row.getIsSelected()}
        onChange={row.getToggleSelectedHandler()}
        aria-label={`Select row ${row.original?.name || ''}`}
        title={`Select row ${row.original?.name || ''}`}
      />
    ),
  }),
  columnHelper.display({
    id: 'expand',
    header: '',
  }),
  columnHelper.accessor('tag', {
    header: 'Tag',
    getGroupingValue: (row) => row.tag,
  }),
  columnHelper.accessor('name', {
    header: 'Name',
    footer: 'Supp',
  }),
  ...(() => {
    // Optimization: Replace labels.map() with a classic for-loop and dense array.
    // This avoids closure allocation overhead and V8 'holey' array de-optimization.
    const numLabels = labels.length
    const result: any[] = []
    for (let index = 0; index < numLabels; index++) {
      const label = labels[index]
      const dist = numLabels - 1 - index
      let className = ''
      if (dist === 2) className = 'hidden sm:table-cell'
      else if (dist > 2 && dist <= 4) className = 'hidden md:table-cell'
      else if (dist > 4) className = 'hidden lg:table-cell'

      result.push(
        columnHelper.accessor((row) => row[label as keyof typeof row] ?? row.values[index], {
          id: label,
          header: getKeyFromTime(label),
          meta: {
            isRecord: true,
            isLatest: index === numLabels - 1,
            title: label,
            className,
          },
        }),
      )
    }
    return result
  })(),
  columnHelper.display({
    id: 'placeholder',
    header: '',
    meta: {
      placehoder: true,
      className: 'hidden lg:table-cell',
    },
  }),
  columnHelper.accessor((row) => row.extra.range, {
    id: 'range',
    header: 'Range',
    meta: {
      ref: true,
      align: 'center',
      className: 'hidden md:table-cell',
    },
  }),
  columnHelper.accessor('unit', {
    header: ({ table }) => (
      <label
        htmlFor="toggle-origin"
        className="flex items-center gap-2 cursor-pointer"
        onClick={(e) => e.stopPropagation()}
      >
        <span>Unit</span>
        <div className="flex items-center gap-1.5 ml-1">
          <input
            id="toggle-origin"
            type="checkbox"
            className="w-3 h-3 text-blue-600 bg-gray-700 border-gray-600 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
            aria-label="Toggle origin values"
            title="Toggle origin values"
            onChange={(e) => {
              const meta = table.options.meta as {
                onOriginValueToggle?: (checked: boolean) => void
              }
              meta?.onOriginValueToggle?.(e.target.checked)
            }}
          />
        </div>
      </label>
    ),
    meta: {
      ref: true,
      className: 'hidden sm:table-cell',
    },
  }),
  columnHelper.accessor((row) => row.extra.originUnit, {
    id: 'origUnit',
    header: 'Orig Unit',
    cell: (info) =>
      info.row.original.extra.hasOrigin &&
      (info.table.options.meta as { showOrigColumns?: boolean })?.showOrigColumns
        ? info.row.original.extra.originUnit
        : '',
    meta: {
      ref: true,
      className: 'hidden lg:table-cell',
    },
  }),
]

export default React.memo(
  ({
    showOrigColumns,
    selected,
    onSelect,
    showRecords,
    onClearFilters,
    onCorrelation,
    setCorrelationSupplement,
    onOriginValueToggle,
  }: TableProps) => {
    const convertedEntries = useAtomValue(visibleDataAtom)
    const averageCountValue = useAtomValue(averageCountAtom)
    const notes = useAtomValue(notesAtom)
    const [correlationBiomarker, setCorrelationBiomarker] = React.useState<string | null>(null)
    const filterText = useAtomValue(filterTextAtom)
    const tag = useAtomValue(tagAtom)
    const [expandedRowId, setExpandedRowId] = React.useState<string | null>(null)
    const [showHiddenPerGroup, setShowHiddenPerGroup] = React.useState<Record<string, boolean>>({})

    const toggleShowHidden = React.useCallback((tag: string) => {
      setShowHiddenPerGroup((prev) => ({
        ...prev,
        [tag]: !prev[tag],
      }))
    }, [])

    const onCellClick = React.useCallback(async (text: string) => {
      await navigator.clipboard.writeText(text)
    }, [])

    const toggleExpand = React.useCallback((id: string) => {
      setExpandedRowId((prev) => (prev === id ? null : id))
    }, [])

    const cellBaseClasses = React.useMemo(() => {
      const count = showRecords || labels.length
      const result: string[] = []
      for (let index = 0; index < count; index++) {
        const dist = count - 1 - index
        result.push(
          cn('p-2 border border-gray-700 text-right cursor-pointer select-none', {
            'is-latest': dist === 0,
            'hidden sm:table-cell': dist === 2,
            'hidden md:table-cell': dist > 2 && dist <= 4,
            'hidden lg:table-cell': dist > 4,
          }),
        )
      }
      return result
    }, [showRecords])

    const { displayedEntries, hiddenCountPerGroup } = React.useMemo(() => {
      // Optimization: Pre-calculate visible values/optimality to avoid slicing in the render loop.
      // This reduces render complexity from O(rows * cols) to O(rows), and keeps array references stable
      // when showRecords doesn't change, allowing React.memo to work effectively on cells.
      const result: DisplayedEntry[] = []
      const hiddenCounts: Record<string, number> = {}
      const len = convertedEntries.length

      // Optimization: Replace chained .filter().flatMap() with a single-pass loop.
      // This avoids creating intermediate arrays and closures, reducing garbage collection
      // overhead when visibleDataAtom updates (e.g., during rapid search filtering).
      for (let i = 0; i < len; i++) {
        const entry = convertedEntries[i]
        const values = entry[1]
        const extra = entry[3]
        const processedTags = extra.processedTags!

        const hasRecords =
          !showRecords ||
          (values &&
            values.length > 0 &&
            values[values.length - 1] !== null &&
            values[values.length - 1] !== undefined)

        if (!hasRecords) {
          for (let j = 0; j < processedTags.length; j++) {
            const { tag } = processedTags[j]
            hiddenCounts[tag] = (hiddenCounts[tag] || 0) + 1
          }
        }

        // We check if hasRecords is true or if ANY of the tags for this biomarker have showHiddenPerGroup enabled
        let shouldShow = hasRecords
        if (!shouldShow) {
          for (let j = 0; j < processedTags.length; j++) {
            if (showHiddenPerGroup[processedTags[j].tag]) {
              shouldShow = true
              break
            }
          }
        }

        if (shouldShow) {
          const name = entry[0]
          const unit = entry[2]

          // ⚡ Bolt Optimization: Avoid multiple array .slice() allocations for parallel arrays
          // inside a hot iteration block by using a unified single-pass loop.
          let visibleValues = values
          let visibleOptimality = extra.optimality ?? null
          let visibleOriginValues = extra.originValues

          if (showRecords && values && values.length > 0) {
            const valLen = values.length
            const start = Math.max(0, valLen - showRecords)

            visibleValues = []
            if (extra.optimality) visibleOptimality = []
            if (extra.originValues) visibleOriginValues = []

            for (let k = start; k < valLen; k++) {
              visibleValues.push(values[k])
              if (extra.optimality && visibleOptimality) {
                ;(visibleOptimality as boolean[]).push(extra.optimality[k])
              }
              if (extra.originValues && visibleOriginValues) {
                ;(visibleOriginValues as (number | string | null)[]).push(extra.originValues[k])
              }
            }
          }

          const processedTags = extra.processedTags!
          const tagsLen = processedTags.length
          for (let j = 0; j < tagsLen; j++) {
            const { tag, displayTag, sortKey } = processedTags[j]
            result.push({
              name,
              values,
              visibleValues,
              visibleOptimality,
              visibleOriginValues,
              unit,
              extra,
              tag,
              displayTag,
              sortKey,
            })
          }
        }
      }

      // Optimization: use standard comparison instead of localeCompare for ASCII keys
      return {
        displayedEntries: result.sort((a, b) => {
          if (a.sortKey < b.sortKey) return -1
          if (a.sortKey > b.sortKey) return 1
          return 0
        }),
        hiddenCountPerGroup: hiddenCounts,
      }
    }, [convertedEntries, showRecords, showHiddenPerGroup])

    const columnState = React.useMemo(() => {
      // Optimization: Consolidate chained .filter().map() into a single loop
      // to avoid multiple array allocations and garbage collection overhead.
      const state: Record<string, boolean> = { tag: false }

      if (showRecords) {
        const limit = labels.length - showRecords
        for (let i = 0; i < limit; i++) {
          state[labels[i]] = false
        }
      }

      if (!showOrigColumns) {
        state.origUnit = false
      }

      return state
    }, [showRecords, showOrigColumns])

    const rowSelection = React.useMemo(() => {
      // Optimization: Replace chained Array.map() and Object.fromEntries()
      // with a single loop to reduce object allocation.
      const state: Record<string, true> = {}
      for (let i = 0; i < selected.length; i++) {
        state[selected[i]] = true
      }
      return state
    }, [selected])

    const [grouping, setGrouping] = React.useState<GroupingState>(['tag'])
    const [expanded, setExpanded] = React.useState<ExpandedState>(true)

    const table = useTable({
      features,

      meta: {
        onOriginValueToggle,
        showOrigColumns,
      },
      data: displayedEntries,
      columns,
      enableRowSelection: true,
      onGroupingChange: setGrouping,
      onExpandedChange: setExpanded,
      autoResetExpanded: false,
      groupedColumnMode: false,
      onRowSelectionChange: (updater) => {
        const newState = typeof updater === 'function' ? updater(rowSelection) : updater
        const selectedRow = Object.keys(newState)[0]
        if (selectedRow) {
          onSelect(selectedRow)
        }
      },
      state: {
        columnVisibility: columnState,
        rowSelection,
        grouping,
        expanded,
      },
      getRowId: (originalRow) => originalRow.name + originalRow.tag,
    })

    const emptyStateMessage = React.useMemo(() => {
      if (filterText && tag) return `No biomarkers match "${filterText}" with tag "${tag.slice(2)}"`
      if (filterText) return `No biomarkers match "${filterText}"`
      if (tag) return `No biomarkers found in "${tag.slice(2)}"`
      return 'No records found'
    }, [filterText, tag])

    // Optimization: Replace O(N) Array.includes with O(1) Set.has lookup
    // inside the TableRow render loop.
    // Impact: Reduces complexity of row selection from O(Rows * SelectedItems) to O(Rows + SelectedItems).
    const selectedSet = React.useMemo(() => new Set(selected), [selected])

    return (
      <React.Suspense
        fallback={
          <div
            className="p-12 flex flex-col items-center justify-center gap-3 text-gray-400"
            aria-busy="true"
            role="status"
            aria-live="polite"
          >
            <Spinner />
            <span>Loading table...</span>
          </div>
        }
      >
        <table className="w-full text-sm text-left border-collapse bg-dark-table-row text-dark-text">
          <thead className="sticky top-[39px] z-10 bg-dark-table-header">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const meta = header.column.columnDef.meta as
                    | {
                        title?: string
                        isRecord?: boolean
                        align?: string
                        isLatest?: boolean
                        placehoder?: boolean
                        className?: string
                      }
                    | undefined
                  return (
                    <th
                      key={header.id}
                      title={notes[meta?.title as string]?.items?.join('\n')}
                      className={cn(
                        'p-2 border border-gray-700 relative whitespace-nowrap',
                        {
                          'text-right': meta?.isRecord,
                          'text-center': meta?.align === 'center',
                          'is-latest': meta?.isLatest,
                          'sticky-left bg-dark-table-header': header.id === 'name',
                          'w-1/4': meta?.placehoder,
                        },
                        meta?.className,
                      )}
                    >
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  )
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td
                  colSpan={table.getVisibleLeafColumns().length}
                  className="p-16 text-center border border-gray-700 bg-dark-bg"
                >
                  <div className="flex flex-col items-center justify-center gap-4">
                    <div className="bg-gray-800/50 rounded-full p-4 mb-2">
                      {filterText || tag ? (
                        <MagnifyingGlassIcon className="h-8 w-8 text-gray-400" aria-hidden="true" />
                      ) : (
                        <InboxIcon className="h-8 w-8 text-gray-400" aria-hidden="true" />
                      )}
                    </div>
                    <div
                      className="text-gray-300 text-lg font-medium"
                      role="status"
                      aria-live="polite"
                    >
                      {emptyStateMessage}
                    </div>
                    <p className="text-sm text-gray-400 max-w-sm mb-2">
                      {filterText || tag
                        ? 'Try adjusting your search or filters to find what you are looking for.'
                        : 'Import some data to see your biomarker records here.'}
                    </p>
                    {(filterText || tag) && onClearFilters && (
                      <button
                        type="button"
                        onClick={onClearFilters}
                        className="mt-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded hover:bg-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors"
                        aria-label="Clear all filters"
                        title="Clear all filters"
                      >
                        Clear Filters
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => {
                if (row.getIsGrouped()) {
                  return (
                    <tr key={row.id} className="bg-dark-accent font-bold">
                      <td colSpan={columns.length} className="p-2 border border-gray-700">
                        <div className="flex items-center justify-between w-full">
                          <button
                            type="button"
                            {...{
                              onClick: row.getToggleExpandedHandler(),
                              style: {
                                cursor: row.getCanExpand() ? 'pointer' : 'default',
                              },
                            }}
                            className="flex items-center gap-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded p-1"
                            aria-expanded={row.getIsExpanded()}
                            aria-label={`Toggle group ${row.original.displayTag}`}
                            title={`Toggle group ${row.original.displayTag}`}
                          >
                            {row.getIsExpanded() ? (
                              <ChevronDownIcon
                                className="h-4 w-4 text-gray-400"
                                aria-hidden="true"
                              />
                            ) : (
                              <ChevronRightIcon
                                className="h-4 w-4 text-gray-400"
                                aria-hidden="true"
                              />
                            )}
                            {row.original.displayTag} ({row.subRows.length})
                          </button>
                          {hiddenCountPerGroup[row.original.tag] > 0 &&
                            (() => {
                              const tag = row.original.tag
                              const isHiddenShown = showHiddenPerGroup[tag]
                              const hiddenCount = hiddenCountPerGroup[tag]

                              let ariaLabel = ''
                              let buttonTitle = ''
                              let buttonText = ''

                              if (isHiddenShown) {
                                ariaLabel = `Hide ${hiddenCount} inactive biomarkers`
                                buttonTitle = 'Hide inactive biomarkers'
                                buttonText = 'Hide inactive'
                              } else {
                                ariaLabel = `Show ${hiddenCount} inactive biomarkers`
                                buttonTitle = 'Show inactive biomarkers'
                                buttonText = `Show ${hiddenCount} inactive`
                              }

                              return (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    toggleShowHidden(tag)
                                  }}
                                  className="text-xs font-normal text-gray-400 hover:text-white px-2 py-1 rounded bg-gray-800 hover:bg-gray-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                  aria-label={ariaLabel}
                                  title={buttonTitle}
                                >
                                  {buttonText}
                                </button>
                              )
                            })()}
                        </div>
                      </td>
                    </tr>
                  )
                }

                const isExpanded = expandedRowId === row.id

                return (
                  <TableRow
                    key={row.id}
                    entry={row.original}
                    isSelected={selectedSet.has(row.original.name)}
                    isExpanded={isExpanded}
                    rowId={row.id}
                    toggleExpand={toggleExpand}
                    onSelect={onSelect}
                    onCorrelation={onCorrelation}
                    setCorrelationBiomarker={setCorrelationBiomarker}
                    cellBaseClasses={cellBaseClasses}
                    showOrigColumns={showOrigColumns}
                    averageCountValue={averageCountValue}
                    visibleLeafColumnsCount={table.getVisibleLeafColumns().length}
                    onCellClick={onCellClick}
                  />
                )
              })
            )}
          </tbody>
          <tfoot>
            {table.getFooterGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const meta = header.column.columnDef.meta as
                    | {
                        title?: string
                        isRecord?: boolean
                        align?: string
                        isLatest?: boolean
                        placehoder?: boolean
                        className?: string
                      }
                    | undefined
                  return (
                    <th
                      key={header.id}
                      className={cn(
                        'border border-gray-700 text-center relative p-0 h-full',
                        {
                          'is-latest': meta?.isLatest,
                          'sticky-left bg-dark-table-row': header.id === 'name',
                          'w-1/4': meta?.placehoder,
                        },
                        meta?.className,
                      )}
                    >
                      {notes[meta?.title as string]?.supps ? (
                        <SupplementsPopover
                          supps={notes[meta?.title as string]?.supps ?? []}
                          onSupplementClick={setCorrelationSupplement}
                        />
                      ) : null}
                    </th>
                  )
                })}
              </tr>
            ))}
          </tfoot>
        </table>
        {correlationBiomarker && (
          <BiomarkerCorrelation
            biomarkerId={correlationBiomarker}
            onClose={() => setCorrelationBiomarker(null)}
          />
        )}
      </React.Suspense>
    )
  },
)
