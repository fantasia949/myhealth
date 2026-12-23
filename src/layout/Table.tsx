import React from 'react'
import cn from 'classnames'
import { useAtomValue, useSetAtom } from 'jotai'
import { useTable, flexRender, GroupingState, ExpandedState } from '@tanstack/react-table'
import {
  ChevronRightIcon,
  ChevronDownIcon,
  InboxIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline'
import SupplementsPopover from '../components/ui/SupplementsPopover'
import { FloatingStatusToast } from '../components/ui/FloatingStatusToast'
import { ErrorBoundary } from '../components/ui/ErrorBoundary'
import { escapeTsvCell } from '../utils/escapeTsv'
import { stripTagPrefix } from '../utils/format'
import { labels } from '../data'
import {
  visibleDataAtom,
  notesAtom,
  filterTextAtom,
  tagAtom,
  averageCountAtom,
  exportTsvHandlerAtom,
  abortAIHandlerAtom,
  askErrorActiveAtom,
} from '../atom/dataAtom'
import { tableSetupFeatures, columns, formatShortDateLabel } from './table/columns'
import { TableRow } from './table/TableRow'
import type { DisplayedEntry, TableColumnMeta, TableProps } from './table/types'

const BiomarkerCorrelation = React.lazy(
  () => import('../features/correlation/biomarker-supplements/BiomarkerCorrelation'),
)

interface InactiveToggleButtonProps {
  groupTag: string
  displayTag: string
  hiddenCount: number
  isHiddenShown: boolean
  onToggle: (tag: string) => void
}

function InactiveToggleButton({
  groupTag,
  displayTag,
  hiddenCount,
  isHiddenShown,
  onToggle,
}: InactiveToggleButtonProps) {
  const ariaLabel = isHiddenShown
    ? `Hide ${hiddenCount} inactive ${displayTag} biomarkers`
    : `Show ${hiddenCount} inactive ${displayTag} biomarkers`
  const buttonTitle = isHiddenShown
    ? `Hide inactive ${displayTag} biomarkers`
    : `Show inactive ${displayTag} biomarkers`
  const buttonText = isHiddenShown ? 'Hide inactive' : `Show ${hiddenCount} inactive`

  return (
    <button
      type="button"
      data-group-tag={groupTag}
      onClick={(e) => {
        e.stopPropagation()
        onToggle(groupTag)
      }}
      className="min-h-[24px] text-xs font-normal text-gray-300 hover:text-white px-2 py-1 rounded bg-gray-800/75 hover:bg-gray-700/85 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      aria-label={ariaLabel}
      title={buttonTitle}
    >
      {buttonText}
    </button>
  )
}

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
    const abortAIHandler = useAtomValue(abortAIHandlerAtom)
    const askErrorActive = useAtomValue(askErrorActiveAtom)
    const [correlationBiomarker, setCorrelationBiomarker] = React.useState<string | null>(null)
    const [hasBiomarkerCorrMounted, setHasBiomarkerCorrMounted] = React.useState(false)
    const handleOpenBiomarkerCorr = React.useCallback(
      (name: string | null) => {
        if (name) {
          abortAIHandler.fn?.()
          setHasBiomarkerCorrMounted(true)
        }
        setCorrelationBiomarker(name)
      },
      [abortAIHandler],
    )
    const handleCloseBiomarkerCorr = React.useCallback(() => {
      setCorrelationBiomarker(null)
    }, [])
    const filterText = useAtomValue(filterTextAtom)
    const tag = useAtomValue(tagAtom)
    const [expandedRowId, setExpandedRowId] = React.useState<string | null>(null)
    const [showHiddenPerGroup, setShowHiddenPerGroup] = React.useState<Record<string, boolean>>({})
    const [copyError, setCopyError] = React.useState<string | null>(null)
    const [copiedAnnouncement, setCopiedAnnouncement] = React.useState('')
    const copyErrorTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
    const copiedTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
    const pendingGroupFocusRef = React.useRef<string | null>(null)

    React.useEffect(() => {
      return () => {
        if (copyErrorTimerRef.current) clearTimeout(copyErrorTimerRef.current)
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
      }
    }, [])

    React.useEffect(() => {
      const targetTag = pendingGroupFocusRef.current
      if (!targetTag) return
      pendingGroupFocusRef.current = null
      const frame = requestAnimationFrame(() => {
        const container = tableRegionRef.current
        if (!container) return
        const btn = Array.from(
          container.querySelectorAll<HTMLButtonElement>('button[data-group-tag]'),
        ).find((el) => el.dataset.groupTag === targetTag)
        btn?.focus()
      })
      return () => cancelAnimationFrame(frame)
    }, [showHiddenPerGroup])

    const toggleShowHidden = React.useCallback((groupTag: string) => {
      pendingGroupFocusRef.current = groupTag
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
        setCopiedAnnouncement(`Copied ${text} to clipboard`)
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
        copiedTimerRef.current = setTimeout(() => setCopiedAnnouncement(''), 2000)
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
          cn('p-2 border-b border-r border-gray-700 text-right cursor-pointer select-none', {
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
        const processedTags = extra.processedTags ?? []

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
        const processedTags = entry[3].processedTags ?? []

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

    const { uniqueDisplayedNames, allDisplayedSelected, someDisplayedSelected } =
      React.useMemo(() => {
        const names: string[] = []
        const seen = new Set<string>()

        for (let i = 0; i < displayedEntries.length; i++) {
          const entry = displayedEntries[i]
          if (!seen.has(entry.name)) {
            seen.add(entry.name)
            names.push(entry.name)
          }
        }

        const selectedCount = names.filter((name) => selectedSet.has(name)).length
        const allSelected = names.length > 0 && selectedCount === names.length
        const someSelected = selectedCount > 0

        return {
          uniqueDisplayedNames: names,
          allDisplayedSelected: allSelected,
          someDisplayedSelected: someSelected,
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
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }, [displayedEntries, effectiveShowRecords, showOrigColumns])

    React.useEffect(() => {
      if (displayedEntries.length === 0) {
        setExportTsvHandler({ fn: null })
      } else {
        setExportTsvHandler({ fn: handleExportTsv })
      }
      return () => {
        setExportTsvHandler((prev) => (prev.fn === handleExportTsv ? { fn: null } : prev))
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
      onGroupingChange: setGrouping,
      onExpandedChange: setExpanded,
      autoResetExpanded: false,
      groupedColumnMode: false,
      state: {
        columnVisibility: columnState,
        grouping,
        expanded,
      },
      getRowId: (originalRow) => `${originalRow.tag}\0${originalRow.name}`,
    })

    const visibleLeafColumnsCount = table.getVisibleLeafColumns().length
    const rows = table.getRowModel().rows

    const tableRegionRef = React.useRef<HTMLDivElement>(null)

    const emptyStateMessage = React.useMemo(() => {
      const displayTag = tag ? stripTagPrefix(tag) : ''
      if (filterText && tag) return `No biomarkers match "${filterText}" with tag "${displayTag}"`
      if (filterText) return `No biomarkers match "${filterText}"`
      if (tag) return `No biomarkers found in "${displayTag}"`
      return 'No records found'
    }, [filterText, tag])

    const hasVisibleOrHiddenRows = rows.length > 0 || hiddenOnlyGroups.length > 0

    return (
      <>
        <span className="sr-only" aria-live="polite">
          {copiedAnnouncement}
        </span>
        {copyError && (
          <div
            role="alert"
            className={cn(
              'fixed left-4 right-4 sm:right-auto z-50 max-w-[calc(100vw-2rem)] sm:max-w-md flex items-center justify-between gap-2 px-4 py-2 rounded-lg border border-red-700 bg-red-950/95 text-red-100 text-xs shadow-xl',
              askErrorActive ? 'bottom-20' : 'bottom-4',
            )}
          >
            <span>{copyError}</span>
            <button
              type="button"
              onClick={() => {
                if (copyErrorTimerRef.current) {
                  clearTimeout(copyErrorTimerRef.current)
                  copyErrorTimerRef.current = null
                }
                setCopyError(null)
              }}
              aria-label="Dismiss copy error"
              title="Dismiss"
              className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center text-red-200 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400 rounded shrink-0"
            >
              <XMarkIcon className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
        <div
          ref={tableRegionRef}
          className="w-full overflow-x-auto max-h-[calc(100dvh-7.5rem)] overflow-y-auto scroll-pt-12 sm:scroll-pl-[320px] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          tabIndex={0}
          role="region"
          aria-label="Biomarker measurements table"
        >
          <table className="w-full text-sm text-left border-separate border-spacing-0 bg-dark-table-row text-dark-text">
            <thead className="sticky top-0 z-10">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map((header, headerIdx) => {
                    const meta = header.column.columnDef.meta as TableColumnMeta | undefined
                    const isStickyCol =
                      header.id === 'selection' || header.id === 'expand' || header.id === 'name'
                    const title = typeof meta?.title === 'string' ? meta.title : undefined
                    return (
                      <th
                        key={header.id}
                        scope="col"
                        title={title ? notes[title]?.items?.join('\n') : undefined}
                        className={cn(
                          'p-2 border-t border-b border-r border-gray-700 whitespace-nowrap backdrop-blur-md',
                          {
                            'border-l': headerIdx === 0,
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
                    className="p-8 sm:p-16 text-center border-b border-r border-l border-gray-700 bg-dark-bg/70 backdrop-blur-sm"
                  >
                    <div className="flex flex-col items-center justify-center gap-4">
                      <div className="bg-gray-800/50 rounded-full p-4 mb-2">
                        {filterText || tag ? (
                          <MagnifyingGlassIcon
                            className="h-8 w-8 text-gray-300"
                            aria-hidden="true"
                          />
                        ) : (
                          <InboxIcon className="h-8 w-8 text-gray-300" aria-hidden="true" />
                        )}
                      </div>
                      <div
                        className="text-gray-200 text-lg font-medium"
                        role="status"
                        aria-live="polite"
                      >
                        {emptyStateMessage}
                      </div>
                      <p className="text-sm text-gray-300 max-w-sm mb-2">
                        {filterText || tag
                          ? 'Try adjusting your search or filters to find what you are looking for.'
                          : 'Import some data to see your biomarker records here.'}
                      </p>
                      {(filterText || tag) && onClearFilters && (
                        <button
                          type="button"
                          onClick={() => {
                            onClearFilters()
                            tableRegionRef.current?.focus()
                          }}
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
                            className="p-2 border-b border-r border-l border-gray-700"
                          >
                            <div className="sticky left-0 flex items-center justify-between w-full max-w-[calc(100vw-2rem)]">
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
                                    className="h-4 w-4 text-gray-300"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <ChevronRightIcon
                                    className="h-4 w-4 text-gray-300"
                                    aria-hidden="true"
                                  />
                                )}
                                {row.original.displayTag} ({row.subRows.length})
                              </button>
                              {hiddenCountPerGroup[row.original.tag] > 0 && (
                                <InactiveToggleButton
                                  groupTag={row.original.tag}
                                  displayTag={row.original.displayTag}
                                  hiddenCount={hiddenCountPerGroup[row.original.tag]}
                                  isHiddenShown={!!showHiddenPerGroup[row.original.tag]}
                                  onToggle={toggleShowHidden}
                                />
                              )}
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
                      <td
                        colSpan={visibleLeafColumnsCount}
                        className="p-2 border-b border-r border-l border-gray-700"
                      >
                        <div className="sticky left-0 flex items-center justify-between w-full max-w-[calc(100vw-2rem)]">
                          <span className="p-1 text-gray-300">{group.displayTag} (0)</span>
                          <InactiveToggleButton
                            groupTag={group.tag}
                            displayTag={group.displayTag}
                            hiddenCount={group.count}
                            isHiddenShown={false}
                            onToggle={toggleShowHidden}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </>
              )}
            </tbody>
            {hasVisibleOrHiddenRows && (
              <tfoot>
                {table.getFooterGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header, headerIdx) => {
                      const meta = header.column.columnDef.meta as TableColumnMeta | undefined
                      const isStickyCol =
                        header.id === 'selection' || header.id === 'expand' || header.id === 'name'
                      const title = typeof meta?.title === 'string' ? meta.title : undefined
                      const dateLabel = title ? formatShortDateLabel(title) : undefined
                      const noteEntry = title ? notes[title] : undefined
                      const hasPopoverContent = Boolean(
                        noteEntry?.supps?.length || noteEntry?.items?.length,
                      )
                      const cellClass = cn(
                        'border-b border-r border-gray-700 text-center p-0 h-full',
                        {
                          'border-l': headerIdx === 0,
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
                      )
                      if (header.id === 'name') {
                        return (
                          <th key={header.id} scope="row" className={cellClass}>
                            <span className="sr-only">Supplements</span>
                          </th>
                        )
                      }
                      return (
                        <td key={header.id} className={cellClass}>
                          {hasPopoverContent ? (
                            <SupplementsPopover
                              supps={noteEntry?.supps ?? []}
                              items={noteEntry?.items}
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
            )}
          </table>
        </div>
        {hasBiomarkerCorrMounted && (
          <ErrorBoundary variant="inline" onReset={handleCloseBiomarkerCorr} resetLabel="Dismiss">
            <React.Suspense
              fallback={
                <FloatingStatusToast
                  label="Loading correlation..."
                  className={askErrorActive ? 'bottom-20' : 'bottom-4'}
                />
              }
            >
              <BiomarkerCorrelation
                biomarkerId={correlationBiomarker}
                onClose={handleCloseBiomarkerCorr}
              />
            </React.Suspense>
          </ErrorBoundary>
        )}
      </>
    )
  },
)
