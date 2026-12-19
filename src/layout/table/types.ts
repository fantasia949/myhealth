import type { BioMarker } from '../../types/biomarker'

export interface TableProps {
  onOriginValueToggle: (checked: boolean) => void
  onCorrelation: (name: string) => void
  showOrigColumns: boolean
  selected: string[]
  onSelect: (name: string) => void
  onSelectMany?: (names: string[], checked: boolean) => void
  showRecords: number
  onClearFilters?: () => void
  setCorrelationSupplement?: (name: string | null) => void
}

export type DisplayedEntry = {
  name: string
  values: BioMarker[1]
  visibleValues: BioMarker[1]
  visibleOptimality: boolean[] | null
  visibleOriginValues: (number | string | null)[] | null | undefined
  unit: string
  extra: BioMarker[3]
  tag: string
  displayTag: string
  sortKey: string
}

export interface TableColumnMeta {
  title?: string
  isRecord?: boolean
  align?: string
  isLatest?: boolean
  placeholder?: boolean
  className?: string
  ref?: boolean
}
