import {
  createColumnHelper,
  createGroupedRowModel,
  createExpandedRowModel,
  tableFeatures,
  rowExpandingFeature,
  columnGroupingFeature,
  columnVisibilityFeature,
  type ColumnDef,
} from '@tanstack/react-table'
import { labels } from '../../data'
import type { DisplayedEntry } from './types'

export interface TableMeta {
  allSelected?: boolean
  someSelected?: boolean
  hasRows?: boolean
  onToggleAll?: () => void
  showOrigColumns?: boolean
  onOriginValueToggle?: (checked: boolean) => void
}

export const tableSetupFeatures = tableFeatures({
  rowExpandingFeature,
  columnGroupingFeature,
  columnVisibilityFeature,
  groupedRowModel: createGroupedRowModel(),
  expandedRowModel: createExpandedRowModel(),
})

type TableFeaturesType = typeof tableSetupFeatures
const columnHelper = createColumnHelper<TableFeaturesType, DisplayedEntry>()

export function formatShortDateLabel(label: string) {
  return label.length >= 4 ? `${label.slice(0, 2)}/${label.slice(2, 4)}` : label
}

// Heterogeneous column defs require `any` value type due to TanStack Table's TValue invariance.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const columns: ColumnDef<TableFeaturesType, DisplayedEntry, any>[] = [
  columnHelper.display({
    id: 'selection',
    meta: {
      className: 'w-[40px] min-w-[40px] max-w-[40px]',
    },
    header: ({ table }) => {
      const meta = table.options.meta as TableMeta | undefined
      const isDisabled = meta?.hasRows === false
      return (
        <label className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center cursor-pointer has-[:disabled]:cursor-not-allowed">
          <input
            type="checkbox"
            ref={(el) => {
              if (el) el.indeterminate = !!meta?.someSelected && !meta?.allSelected
            }}
            disabled={isDisabled}
            className="w-4 h-4 text-blue-600 bg-gray-700 border-gray-600 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            checked={!!meta?.allSelected}
            onChange={() => meta?.onToggleAll?.()}
            aria-label="Select all rows"
            title="Select all rows"
          />
        </label>
      )
    },
  }),
  columnHelper.display({
    id: 'expand',
    header: () => <span className="sr-only">Actions</span>,
    meta: {
      className: 'w-[112px] min-w-[112px] max-w-[112px]',
    },
  }),
  columnHelper.accessor('tag', {
    header: 'Tag',
    getGroupingValue: (row) => row.tag,
  }),
  columnHelper.accessor('name', {
    header: 'Name',
  }),
  ...(() => {
    const numLabels = labels.length
    const result = []
    for (let index = 0; index < numLabels; index++) {
      const label = labels[index]
      const dist = numLabels - 1 - index
      let className = ''
      if (dist === 2) className = 'hidden sm:table-cell'
      else if (dist > 2 && dist <= 4) className = 'hidden md:table-cell'
      else if (dist > 4) className = 'hidden lg:table-cell'

      result.push(
        columnHelper.accessor((row) => row.values[index], {
          id: label,
          header: formatShortDateLabel(label),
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
    header: 'Average',
    meta: {
      placeholder: true,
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
    header: ({ table }) => {
      const meta = table.options.meta as TableMeta | undefined
      return (
        <label
          htmlFor="toggle-origin"
          className="min-h-[24px] inline-flex items-center gap-2 cursor-pointer"
          onClick={(e) => e.stopPropagation()}
        >
          <span>Unit</span>
          <span className="flex items-center gap-1.5 ml-1">
            <input
              id="toggle-origin"
              type="checkbox"
              className="w-3.5 h-3.5 text-blue-600 bg-gray-700 border-gray-600 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
              aria-label="Toggle origin values"
              title="Toggle origin values"
              checked={!!meta?.showOrigColumns}
              onChange={(e) => {
                meta?.onOriginValueToggle?.(e.target.checked)
              }}
            />
          </span>
        </label>
      )
    },
    meta: {
      ref: true,
      className: 'hidden sm:table-cell',
    },
  }),
  columnHelper.accessor((row) => row.extra.originUnit, {
    id: 'origUnit',
    header: 'Orig Unit',
    meta: {
      ref: true,
      className: 'hidden sm:table-cell',
    },
  }),
]
