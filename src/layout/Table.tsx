import React from 'react'
import cn from 'classnames'
import { useAtomValue, useSetAtom } from 'jotai'
import { useTable, flexRender, GroupingState, ExpandedState } from '@tanstack/react-table'
import {
  ChevronRightIcon,
  ChevronDownIcon,
  InboxIcon,
  MagnifyingGlassIcon,
} from '@heroicons/react/24/outline'
import SupplementsPopover from '../components/ui/SupplementsPopover'
import { Spinner } from '../components/ui/Spinner'
import { ErrorBoundary } from '../components/ui/ErrorBoundary'
import { escapeTsvCell } from '../utils/escapeTsv'
import { labels } from '../data'
import {
  visibleDataAtom,
  notesAtom,
  filterTextAtom,
  tagAtom,
  averageCountAtom,
  exportTsvHandlerAtom,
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
    const setExportTsvHandler = useSetAtom(exportTsvHandlerAtom)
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
    const [copyError, setCopyError] = React.useState<string | null>(null)
    const copyErrorTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

    React.useEffect(() => {
      return () => {
        if (copyErrorTimerRef.current) clearTimeout(copyErrorTimerRef.current)
      }
    }, [])

    const toggleShowHidden = React.useCallback((groupTag: string) => {
      setShowHiddenPerGroup((prev) => ({
        ...prev,
        [groupTag]: !prev[groupTag],
      }))
    }, [])

    const onCellClick = React.useCallback(async (text: string): Promise<boolean> => {
      setCopyError(null)
      if (!navigator.clipboard?.writeText) {
        setCopyError('Clipboard access is unavailable in this browser.')
        if (copyErrorTimerRef.current) clearTimeout(copyErrorTimerRef.current)
        copyErrorTimerRef.current = setTimeout(() => setCopyError(null), 3000)
        return false
      }
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch (err) {
        console.error('Failed to copy cell value:', err)
        setCopyError('Failed to copy value to clipboard.')
        if (copyErrorTimerRef.current) clearTimeout(copyErrorTimerRef.current)
        copyErrorTimerRef.current = setTimeout(() => setCopyError(null), 3000)
        return false
      }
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

    // Pre-slice parallel arrays once per (convertedEntries, effectiveShowRecords) so toggling
    // one group's inactive rows does not allocate new DisplayedEntry objects for unaffected rows.
    const preparedEntries = React.useMemo(() => {
      const len = convertedEntries.length
      const prepared: Array<{
        entry: (typeof convertedEntries)[number]
        hasRecords: boolean
        rowsByTag: Map<string, DisplayedEntry>
      }> = []

      for (let i = 0; i < len; i++) {
        const entry = convertedEntries[i]
        const name = entry[0]
        const values = entry[1]
        const unit = entry[2]
        const extra = entry[3]
        const processedTags = extra.processedTags!

        const latestVal = values && values.length > 0 ? values[values.length - 1] : undefined
        const hasRecords =
          !effectiveShowRecords ||
          (latestVal !== null && latestVal !== undefined && String(latestVal).trim() !== '')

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

        const rowsByTag = new Map<string, DisplayedEntry>()
        for (let j = 0; j < processedTags.length; j++) {
          const { tag: itemTag, displayTag, sortKey } = processedTags[j]
          rowsByTag.set(itemTag, {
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

        prepared.push({ entry, hasRecords, rowsByTag })
      }
      return prepared
    }, [convertedEntries, effectiveShowRecords])

    const { displayedEntries, hiddenCountPerGroup, hiddenOnlyGroups } = React.useMemo(() => {
      const result: DisplayedEntry[] = []
      const hiddenCounts: Record<string, number> = {}
      const groupMeta = new Map<string, { displayTag: string; sortKey: string }>()
      const visibleGroupTags = new Set<string>()
      const hasActiveFilterText = filterText.trim().length > 0

      for (let i = 0; i < preparedEntries.length; i++) {
        const { entry, hasRecords, rowsByTag } = preparedEntries[i]
        const processedTags = entry[3].processedTags!

        if (!hasRecords && !hasActiveFilterText) {
          for (let j = 0; j < processedTags.length; j++) {
            const { tag: itemTag, displayTag, sortKey } = processedTags[j]
            if (tag !== null && itemTag !== tag) continue
            hiddenCounts[itemTag] = (hiddenCounts[itemTag] || 0) + 1
            if (!groupMeta.has(itemTag)) {
              groupMeta.set(itemTag, { displayTag, sortKey })
            }
          }
        }

        for (let j = 0; j < processedTags.length; j++) {
          const itemTag = processedTags[j].tag
          if (tag !== null && itemTag !== tag) continue
          if (!hasRecords && !hasActiveFilterText && !showHiddenPerGroup[itemTag]) {
            continue
          }
          const rowEntry = rowsByTag.get(itemTag)
          if (rowEntry) {
            visibleGroupTags.add(itemTag)
            result.push(rowEntry)
          }
        }
      }

      const hiddenOnly: Array<{ tag: string; displayTag: string; sortKey: string; count: number }> =
        []
      for (const [groupTag, count] of Object.entries(hiddenCounts)) {
        if (count > 0 && !visibleGroupTags.has(groupTag)) {
          const meta = groupMeta.get(groupTag)
          if (meta) {
            hiddenOnly.push({
              tag: groupTag,
              displayTag: meta.displayTag,
              sortKey: meta.sortKey,
              count,
            })
          }
        }
      }
      hiddenOnly.sort((a, b) => (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0))

      return {
        displayedEntries: result.sort((a, b) => {
          if (a.sortKey < b.sortKey) return -1
          if (a.sortKey > b.sortKey) return 1
          return 0
        }),
        hiddenCountPerGroup: hiddenCounts,
        hiddenOnlyGroups: hiddenOnly,
      }
    }, [preparedEntries, showHiddenPerGroup, filterText, tag])

    const columnState = React.useMemo(() => {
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

    const { uniqueDisplayedNames, allDisplayedSelected, someDisplayedSelected, rowSelection } =
      React.useMemo(() => {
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

        const selectedCount = names.filter((name) => selectedSet.has(name)).length
        const allSelected = names.length > 0 && selectedCount === names.length
        const someSelected = selectedCount > 0

        return {
          uniqueDisplayedNames: names,
          allDisplayedSelected: allSelected,
          someDisplayedSelected: someSelected,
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

    const handleExportTsv = React.useCallback(() => {
      if (displayedEntries.length === 0) return
      const visibleLabels = effectiveShowRecords
        ? labels.slice(Math.max(0, labels.length - effectiveShowRecords))
        : labels
      const header = ['Group', 'Biomarker', ...visibleLabels, 'Range', 'Unit']
      if (showOrigColumns) header.push('Orig Unit')

      const lines = [header.map(escapeTsvCell).join('\t')]
      const seen = new Set<string>()
      for (let i = 0; i < displayedEntries.length; i++) {
        const entry = displayedEntries[i]
        const key = `${entry.tag}\0${entry.name}`
        if (seen.has(key)) continue
        seen.add(key)
        const useOrigin = showOrigColumns && entry.extra.hasOrigin
        const vals = visibleLabels.map((_, idx) => {
          const raw = useOrigin
            ? (entry.visibleOriginValues?.[idx] ?? entry.visibleValues[idx])
            : entry.visibleValues[idx]
          return escapeTsvCell(raw != null ? String(raw) : '')
        })
        const row = [
          escapeTsvCell(entry.displayTag),
          escapeTsvCell(entry.name),
          ...vals,
          escapeTsvCell(typeof entry.extra.range === 'string' ? entry.extra.range : ''),
          escapeTsvCell(typeof entry.unit === 'string' ? entry.unit : ''),
        ]
        if (showOrigColumns) {
          row.push(escapeTsvCell(entry.extra.hasOrigin ? (entry.extra.originUnit ?? '') : ''))
        }
        lines.push(row.join('\t'))
      }

      const blob = new Blob([lines.join('\n')], { type: 'text/tab-separated-values;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'myhealth-biomarkers.tsv'
      document.body.appendChild(anchor)
      anchor.click()
      document.body.removeChild(anchor)
      URL.revokeObjectURL(url)
    }, [displayedEntries, effectiveShowRecords, showOrigColumns])

    React.useEffect(() => {
      if (displayedEntries.length === 0) {
        setExportTsvHandler({ fn: null })
      } else {
        setExportTsvHandler({ fn: handleExportTsv })
      }
      return () => {
        setExportTsvHandler({ fn: null })
      }
    }, [displayedEntries.length, handleExportTsv, setExportTsvHandler])

    const [grouping, setGrouping] = React.useState<GroupingState>(['tag'])
    const [expanded, setExpanded] = React.useState<ExpandedState>(true)

    const table = useTable({
      features: tableSetupFeatures,

      meta: {
        onOriginValueToggle,
        showOrigColumns,
        allSelected: allDisplayedSelected,
        someSelected: someDisplayedSelected,
        hasRows: uniqueDisplayedNames.length > 0,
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

    const visibleLeafColumnsCount = table.getVisibleLeafColumns().length
    const rows = table.getRowModel().rows

    const emptyStateMessage = React.useMemo(() => {
      if (filterText && tag) return `No biomarkers match "${filterText}" with tag "${tag.slice(2)}"`
      if (filterText) return `No biomarkers match "${filterText}"`
      if (tag) return `No biomarkers found in "${tag.slice(2)}"`
      return 'No records found'
    }, [filterText, tag])

    return (
      <>
        {copyError && (
          <div
            role="alert"
            className="fixed bottom-4 left-4 z-50 px-4 py-2 rounded-lg border border-red-700 bg-red-950/95 text-red-100 text-xs shadow-xl"
          >
            {copyError}
          </div>
        )}
        <div
          className="w-full overflow-x-auto max-h-[calc(100dvh-7.5rem)] overflow-y-auto scroll-pt-12 sm:scroll-pl-[280px]"
          tabIndex={0}
          role="region"
          aria-label="Biomarker measurements table"
        >
          <table className="w-full text-sm text-left border-collapse bg-dark-table-row text-dark-text">
            <thead className="sticky top-0 z-10">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    const meta = header.column.columnDef.meta as TableColumnMeta | undefined
                    const isStickyCol =
                      header.id === 'selection' || header.id === 'expand' || header.id === 'name'
                    return (
                      <th
                        key={header.id}
                        scope="col"
                        title={notes[meta?.title as string]?.items?.join('\n')}
                        className={cn(
                          'p-2 border border-gray-700 whitespace-nowrap backdrop-blur-md',
                          {
                            relative: !isStickyCol,
                            'bg-dark-table-header-solid/55': !isStickyCol && !meta?.isLatest,
                            'text-right': meta?.isRecord,
                            'text-center': meta?.align === 'center',
                            'is-latest': meta?.isLatest,
                            'sticky-left z-20 bg-dark-table-header-solid/65': isStickyCol,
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
              {rows.length === 0 && hiddenOnlyGroups.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleLeafColumnsCount}
                    className="p-16 text-center border border-gray-700 bg-dark-bg/50 backdrop-blur-sm"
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
                <>
                  {rows.map((row, rowIndex, allRows) => {
                    if (row.getIsGrouped()) {
                      return (
                        <tr key={row.id} className="bg-dark-accent-solid/35 font-bold">
                          <td
                            colSpan={visibleLeafColumnsCount}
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
                                aria-label={`Toggle group ${row.original.displayTag} (${row.subRows.length})`}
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
                                  const displayTag = row.original.displayTag

                                  let ariaLabel = ''
                                  let buttonTitle = ''
                                  let buttonText = ''

                                  if (isHiddenShown) {
                                    ariaLabel = `Hide ${hiddenCount} inactive ${displayTag} biomarkers`
                                    buttonTitle = `Hide inactive ${displayTag} biomarkers`
                                    buttonText = 'Hide inactive'
                                  } else {
                                    ariaLabel = `Show ${hiddenCount} inactive ${displayTag} biomarkers`
                                    buttonTitle = `Show inactive ${displayTag} biomarkers`
                                    buttonText = `Show ${hiddenCount} inactive`
                                  }

                                  return (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        toggleShowHidden(groupTag)
                                      }}
                                      className="min-h-[24px] text-xs font-normal text-gray-300 hover:text-white px-2 py-1 rounded bg-gray-800/75 hover:bg-gray-700/85 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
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
                        visibleLeafColumnsCount={visibleLeafColumnsCount}
                        onCellClick={onCellClick}
                      />
                    )
                  })}
                  {hiddenOnlyGroups.map((group) => (
                    <tr
                      key={`hidden-group-${group.tag}`}
                      className="bg-dark-accent-solid/35 font-bold"
                    >
                      <td colSpan={visibleLeafColumnsCount} className="p-2 border border-gray-700">
                        <div className="flex items-center justify-between w-full">
                          <span className="p-1 text-gray-300">{group.displayTag} (0)</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              toggleShowHidden(group.tag)
                            }}
                            className="min-h-[24px] text-xs font-normal text-gray-300 hover:text-white px-2 py-1 rounded bg-gray-800/75 hover:bg-gray-700/85 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                            aria-label={`Show ${group.count} inactive ${group.displayTag} biomarkers`}
                            title={`Show inactive ${group.displayTag} biomarkers`}
                          >
                            {`Show ${group.count} inactive`}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </>
              )}
            </tbody>
            <tfoot>
              {table.getFooterGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    const meta = header.column.columnDef.meta as TableColumnMeta | undefined
                    const isStickyCol =
                      header.id === 'selection' || header.id === 'expand' || header.id === 'name'
                    const title = typeof meta?.title === 'string' ? meta.title : undefined
                    const dateLabel =
                      title && title.length >= 4
                        ? `${title.slice(0, 2)}/${title.slice(2, 4)}`
                        : title
                    return (
                      <td
                        key={header.id}
                        className={cn(
                          'border border-gray-700 text-center p-0 h-full',
                          {
                            relative: !isStickyCol,
                            'is-latest': meta?.isLatest,
                            'sticky-left z-10 bg-dark-table-row-solid/60 backdrop-blur-md':
                              isStickyCol,
                            'left-0': header.id === 'selection',
                            'left-[40px]': header.id === 'expand',
                            'left-[152px]': header.id === 'name',
                            'w-1/4': meta?.placeholder,
                          },
                          meta?.className,
                        )}
                      >
                        {header.id === 'name' ? (
                          <span className="sr-only">Supplements</span>
                        ) : title && notes[title]?.supps ? (
                          <SupplementsPopover
                            supps={notes[title]?.supps ?? []}
                            dateLabel={dateLabel}
                            onSupplementClick={setCorrelationSupplement}
                          />
                        ) : null}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tfoot>
          </table>
        </div>
        {hasBiomarkerCorrMounted && (
          <ErrorBoundary>
            <React.Suspense
              fallback={
                <div
                  className="fixed bottom-4 right-4 z-50 flex items-center justify-center px-4 py-3 bg-gray-800 text-gray-300 rounded-md shadow-xl border border-gray-700 gap-3 motion-safe:animate-pulse"
                  aria-busy="true"
                  role="status"
                  aria-live="polite"
                >
                  <Spinner />
                  <span className="text-sm font-medium">Loading correlation...</span>
                </div>
              }
            >
              <BiomarkerCorrelation
                biomarkerId={correlationBiomarker}
                onClose={() => setCorrelationBiomarker(null)}
              />
            </React.Suspense>
          </ErrorBoundary>
        )}
      </>
    )
  },
)
