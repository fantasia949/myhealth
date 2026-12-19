import React from 'react'
import cn from 'classnames'
import { useAtomValue } from 'jotai'
import { useTable, flexRender, GroupingState, ExpandedState } from '@tanstack/react-table'
import {
  ChevronRightIcon,
  ChevronDownIcon,
  InboxIcon,
  MagnifyingGlassIcon,
} from '@heroicons/react/24/outline'
import SupplementsPopover from '../components/ui/SupplementsPopover'
import { Spinner } from '../components/ui/Spinner'
import { labels } from '../data'
import {
  visibleDataAtom,
  notesAtom,
  filterTextAtom,
  tagAtom,
  averageCountAtom,
} from '../atom/dataAtom'
import { tableSetupFeatures, columns } from './table/columns'
import { TableRow } from './table/TableRow'
import type { DisplayedEntry, TableColumnMeta, TableProps } from './table/types'

const BiomarkerCorrelation = React.lazy(
  () => import('../features/correlation/biomarker-supplements/BiomarkerCorrelation'),
)

export default React.memo(
  ({
    showOrigColumns,
    selected,
    onSelect,
    onSelectMany,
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
    const [hasBiomarkerCorrMounted, setHasBiomarkerCorrMounted] = React.useState(false)
    const handleOpenBiomarkerCorr = React.useCallback((name: string | null) => {
      if (name) setHasBiomarkerCorrMounted(true)
      setCorrelationBiomarker(name)
    }, [])
    const filterText = useAtomValue(filterTextAtom)
    const tag = useAtomValue(tagAtom)
    const [expandedRowId, setExpandedRowId] = React.useState<string | null>(null)
    const [showHiddenPerGroup, setShowHiddenPerGroup] = React.useState<Record<string, boolean>>({})

    const toggleShowHidden = React.useCallback((groupTag: string) => {
      setShowHiddenPerGroup((prev) => ({
        ...prev,
        [groupTag]: !prev[groupTag],
      }))
    }, [])

    const onCellClick = React.useCallback(async (text: string) => {
      await navigator.clipboard.writeText(text)
    }, [])

    const toggleExpand = React.useCallback((id: string) => {
      setExpandedRowId((prev) => (prev === id ? null : id))
    }, [])

    const effectiveShowRecords = showRecords ? Math.min(showRecords, labels.length) : 0

    const cellBaseClasses = React.useMemo(() => {
      const count = effectiveShowRecords || labels.length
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
    }, [effectiveShowRecords])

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

        const hasActiveFilterText = filterText.trim().length > 0
        const hasRecords =
          !effectiveShowRecords ||
          (values &&
            values.length > 0 &&
            values[values.length - 1] !== null &&
            values[values.length - 1] !== undefined)

        if (!hasRecords) {
          for (let j = 0; j < processedTags.length; j++) {
            const { tag: itemTag } = processedTags[j]
            hiddenCounts[itemTag] = (hiddenCounts[itemTag] || 0) + 1
          }
        }

        // Show row in a group if it has latest records, user is searching by text,
        // or that specific group's inactive toggle is enabled (avoiding cross-group leakage).
        let shouldShow = hasRecords || hasActiveFilterText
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

          if (effectiveShowRecords && values && values.length > 0) {
            const valLen = values.length
            const start = Math.max(0, valLen - effectiveShowRecords)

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

          const tagsLen = processedTags.length
          for (let j = 0; j < tagsLen; j++) {
            const { tag: itemTag, displayTag, sortKey } = processedTags[j]
            if (!hasRecords && !hasActiveFilterText && !showHiddenPerGroup[itemTag]) {
              continue
            }
            result.push({
              name,
              values,
              visibleValues,
              visibleOptimality,
              visibleOriginValues,
              unit,
              extra,
              tag: itemTag,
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
    }, [convertedEntries, effectiveShowRecords, showHiddenPerGroup, filterText])

    const columnState = React.useMemo(() => {
      // Optimization: Consolidate chained .filter().map() into a single loop
      // to avoid multiple array allocations and garbage collection overhead.
      const state: Record<string, boolean> = { tag: false }

      if (effectiveShowRecords) {
        const limit = labels.length - effectiveShowRecords
        for (let i = 0; i < limit; i++) {
          state[labels[i]] = false
        }
      }

      if (!showOrigColumns) {
        state.origUnit = false
      }

      return state
    }, [effectiveShowRecords, showOrigColumns])

    const selectedSet = React.useMemo(() => new Set(selected), [selected])

    const { uniqueDisplayedNames, allDisplayedSelected, rowSelection } = React.useMemo(() => {
      const names: string[] = []
      const seen = new Set<string>()
      const selectionState: Record<string, true> = {}

      for (let i = 0; i < displayedEntries.length; i++) {
        const entry = displayedEntries[i]
        if (!seen.has(entry.name)) {
          seen.add(entry.name)
          names.push(entry.name)
        }
        if (selectedSet.has(entry.name)) {
          selectionState[entry.name + entry.tag] = true
        }
      }

      const allSelected = names.length > 0 && names.every((name) => selectedSet.has(name))

      return {
        uniqueDisplayedNames: names,
        allDisplayedSelected: allSelected,
        rowSelection: selectionState,
      }
    }, [displayedEntries, selectedSet])

    const handleToggleAllRows = React.useCallback(() => {
      if (onSelectMany) {
        onSelectMany(uniqueDisplayedNames, !allDisplayedSelected)
      } else {
        for (let i = 0; i < uniqueDisplayedNames.length; i++) {
          const name = uniqueDisplayedNames[i]
          const isSelected = selectedSet.has(name)
          if (allDisplayedSelected ? isSelected : !isSelected) {
            onSelect(name)
          }
        }
      }
    }, [onSelectMany, onSelect, uniqueDisplayedNames, allDisplayedSelected, selectedSet])

    const [grouping, setGrouping] = React.useState<GroupingState>(['tag'])
    const [expanded, setExpanded] = React.useState<ExpandedState>(true)

    const table = useTable({
      features: tableSetupFeatures,

      meta: {
        onOriginValueToggle,
        showOrigColumns,
        allSelected: allDisplayedSelected,
        onToggleAll: handleToggleAllRows,
      },
      data: displayedEntries,
      columns,
      enableRowSelection: true,
      onGroupingChange: setGrouping,
      onExpandedChange: setExpanded,
      autoResetExpanded: false,
      groupedColumnMode: false,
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

    return (
      <>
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
          <div
            className="w-full overflow-x-auto max-h-[calc(100dvh-7.5rem)] overflow-y-auto scroll-pt-12"
            tabIndex={0}
            role="region"
            aria-label="Biomarker measurements table"
          >
            <table className="w-full text-sm text-left border-collapse bg-dark-table-row text-dark-text">
              <thead className="sticky top-0 z-10 bg-dark-table-header-solid">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => {
                      const meta = header.column.columnDef.meta as TableColumnMeta | undefined
                      const isStickyCol =
                        header.id === 'selection' || header.id === 'expand' || header.id === 'name'
                      return (
                        <th
                          key={header.id}
                          title={notes[meta?.title as string]?.items?.join('\n')}
                          className={cn(
                            'p-2 border border-gray-700 whitespace-nowrap',
                            {
                              relative: !isStickyCol,
                              'text-right': meta?.isRecord,
                              'text-center': meta?.align === 'center',
                              'is-latest': meta?.isLatest,
                              'sticky-left z-20 bg-dark-table-header-solid': isStickyCol,
                              'left-0': header.id === 'selection',
                              'left-[40px]': header.id === 'expand',
                              'left-[152px]': header.id === 'name',
                              'w-1/4': meta?.placeholder,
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
                            <MagnifyingGlassIcon
                              className="h-8 w-8 text-gray-400"
                              aria-hidden="true"
                            />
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
                  table.getRowModel().rows.map((row, rowIndex, allRows) => {
                    if (row.getIsGrouped()) {
                      return (
                        <tr key={row.id} className="bg-dark-accent font-bold">
                          <td
                            colSpan={table.getVisibleLeafColumns().length}
                            className="p-2 border border-gray-700"
                          >
                            <div className="flex items-center justify-between w-full">
                              <button
                                type="button"
                                {...{
                                  onClick: row.getToggleExpandedHandler(),
                                  style: {
                                    cursor: row.getCanExpand() ? 'pointer' : 'default',
                                  },
                                }}
                                className="min-h-[24px] flex items-center gap-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded p-1"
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
                                  const groupTag = row.original.tag
                                  const isHiddenShown = showHiddenPerGroup[groupTag]
                                  const hiddenCount = hiddenCountPerGroup[groupTag]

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
                                        toggleShowHidden(groupTag)
                                      }}
                                      className="min-h-[24px] text-xs font-normal text-gray-300 hover:text-white px-2 py-1 rounded bg-gray-800 hover:bg-gray-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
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
                    const isFirstRow =
                      rowIndex === 0 || (rowIndex === 1 && allRows[0]?.getIsGrouped())

                    return (
                      <TableRow
                        key={row.id}
                        entry={row.original}
                        isSelected={selectedSet.has(row.original.name)}
                        isExpanded={isExpanded}
                        isFirstRow={isFirstRow}
                        rowId={row.id}
                        toggleExpand={toggleExpand}
                        onSelect={onSelect}
                        onCorrelation={onCorrelation}
                        setCorrelationBiomarker={handleOpenBiomarkerCorr}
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
                      const meta = header.column.columnDef.meta as TableColumnMeta | undefined
                      const isStickyCol =
                        header.id === 'selection' || header.id === 'expand' || header.id === 'name'
                      return (
                        <th
                          key={header.id}
                          className={cn(
                            'border border-gray-700 text-center p-0 h-full',
                            {
                              relative: !isStickyCol,
                              'is-latest': meta?.isLatest,
                              'sticky-left z-10 bg-dark-table-row-solid': isStickyCol,
                              'left-0': header.id === 'selection',
                              'left-[40px]': header.id === 'expand',
                              'left-[152px]': header.id === 'name',
                              'w-1/4': meta?.placeholder,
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
          </div>
        </React.Suspense>
        {hasBiomarkerCorrMounted && (
          <React.Suspense fallback={null}>
            <BiomarkerCorrelation
              biomarkerId={correlationBiomarker}
              onClose={() => setCorrelationBiomarker(null)}
            />
          </React.Suspense>
        )}
      </>
    )
  },
)
