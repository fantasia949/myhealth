import mergeEntries from '../processors/merge'
import data from './aggregated'
import s251015 from './20251015'
import s251120 from './20251120'
import s251228 from './20251228'
import s260129 from './20260129'
import s260305 from './20260305'
import s260411 from './20260411'
import s260602 from './20260602'
import s260703 from './20260703'
import s260829 from './20260829'
import s261118 from './20261118'
import s261219 from './20261229'
import type { RawEntry } from '../types/biomarker'
import type { Notes } from '../types/notes'

const snapshots = [
  ['251015', s251015],
  ['251120', s251120],
  ['251228', s251228],
  ['260129', s260129],
  ['260305', s260305],
  ['260411', s260411],
  ['260602', s260602],
  ['260703', s260703],
  ['260829', s260829],
  ['261118', s261118],
  ['261219', s261219],
] as const

const addLabels = snapshots.map(([label]) => label)

// Optimization: Pre-allocate the labels array and use a simple for-loop
// instead of array spread and array.map to eliminate garbage collection overhead.
export const labels = Array<string>(data.length + addLabels.length)
for (let i = 0; i < data.length; i++) {
  labels[i] = data[i].time as string
}
for (let i = 0; i < addLabels.length; i++) {
  labels[data.length + i] = addLabels[i]
}

// ⚡ Bolt Optimization: Pre-calculate formatted date strings once at load time.
// This prevents redundant string manipulations and object allocations inside
// chart component render loops or useMemo hooks, reducing garbage collection overhead.
// Optimization: Use a pre-allocated array and a simple for-loop instead of array.map.
export const formattedLabels = Array<string>(labels.length)
for (let i = 0; i < labels.length; i++) {
  const label = labels[i]
  if (!label || label.length < 6) {
    formattedLabels[i] = label
  } else {
    formattedLabels[i] = `20${label.slice(0, 2)}/${label.slice(2, 4)}/${label.slice(4, 6)}`
  }
}

const mergeNotes = (inputs: Array<RawEntry>): Notes => {
  // Optimization: Replace Object.fromEntries(inputs.map(...)) with a traditional
  // for-loop to eliminate intermediate array allocations and closure creation.
  const notes: Notes = {}
  const len = inputs.length
  for (let i = 0; i < len; i++) {
    const label = labels[i]
    notes[label] = { date: label, supps: [], items: inputs[i].notes || [] }
  }
  return notes
}

const normalizedSnapshots: RawEntry[] = snapshots.map(([label, raw]) => {
  const normalized: RawEntry =
    typeof raw === 'object' && raw !== null && 'entries' in raw && Array.isArray(raw.entries)
      ? (raw as RawEntry)
      : { entries: raw as unknown as RawEntry['entries'] }
  return { ...normalized, time: label }
})

export const loadData = async () => {
  const newData: Array<RawEntry> = [...data, ...normalizedSnapshots]
  return [mergeEntries(newData), mergeNotes(newData)] as const
}

// https://www.scymed.com/en/smnxps/psxkc035_c.htm
