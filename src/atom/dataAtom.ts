import { atom } from 'jotai'
import { atomWithStorage, unwrap } from 'jotai/utils'
import { loadData, labels, formattedLabels } from '../data'
import { processBiomarkers, processTime } from '../processors'
import { parseFiniteNumber, rankData } from '../processors/stats'
import { ALLOWED_GEMINI_MODELS, DEFAULT_AI_MODEL } from '../config/ai'
import { BioMarker } from '../types/biomarker'
import type { NoteRecord, Notes } from '../types/notes'
import { createValidatedStorage } from '../utils/validatedStorage'

const sourceAtom = atom(() => loadData())

export const getBioMarkersAtom = atom((get) =>
  get(sourceAtom).then(([data]) => processBiomarkers(data, formattedLabels)),
)

const asyncNotesAtom = atom((get) => get(sourceAtom).then(([, notes]) => processTime(notes)))

export const notesAtom = unwrap(asyncNotesAtom, () => ({}) as Notes)

export const noteValuesAtom = atom((get): NoteRecord[] => {
  const notes = get(notesAtom)
  if (Object.keys(notes).length === 0) return []
  return labels.map((label) => notes[label] ?? { date: label, items: [], supps: [] })
})

export const suppChangeDatesAtom = atom<{ xAxis: string; name: string }[]>((get) => {
  const noteValues = get(noteValuesAtom)
  const dates: { xAxis: string; name: string }[] = []
  const limit = Math.min(noteValues.length, formattedLabels.length)
  for (let i = 0; i < limit; i++) {
    const items = noteValues[i]?.items
    if (items && items.length > 0) {
      dates.push({ xAxis: formattedLabels[i], name: items.join(', ') })
    }
  }
  return dates
})

export const dataAtom = unwrap(getBioMarkersAtom, () => [] as BioMarker[])

export const dataMapAtom = atom((get) => {
  const data = get(dataAtom)
  const map = new Map<string, BioMarker>()
  for (let i = 0; i < data.length; i++) {
    const item = data[i]
    map.set(item[0], item)
  }
  return map
})

export const rankedDataMapAtom = atom((get) => {
  const data = get(dataAtom)
  const map = new Map<string, Float64Array>()

  if (data.length === 0) return map

  // Optimization: Pre-allocate shared buffers once instead of allocating per biomarker.
  let maxLen = 0
  for (let i = 0; i < data.length; i++) {
    if (data[i][1].length > maxLen) maxLen = data[i][1].length
  }
  const sharedBuffer = new Float64Array(maxLen)
  const sharedValidIndices = new Int32Array(maxLen)

  for (let i = 0; i < data.length; i++) {
    const item = data[i]
    const rawValues = item[1]
    const inferredIndices = item[3]?.inferredIndices
    const len = rawValues.length

    let validCount = 0
    for (let j = 0; j < len; j++) {
      if (inferredIndices?.[j]) continue
      const num = parseFiniteNumber(rawValues[j])
      if (!Number.isNaN(num)) {
        sharedBuffer[validCount] = num
        sharedValidIndices[validCount] = j
        validCount++
      }
    }

    const validRanks = rankData(sharedBuffer.subarray(0, validCount))
    const alignedRanks = new Float64Array(len)
    alignedRanks.fill(NaN)
    for (let k = 0; k < validCount; k++) {
      alignedRanks[sharedValidIndices[k]] = validRanks[k]
    }

    map.set(item[0], alignedRanks)
  }
  return map
})

export const filterTextAtom = atom('')
export const tagAtom = atom<string | null>(null)

export const visibleDataAtom = atom((get) => {
  let data = get(dataAtom)
  const filterText = get(filterTextAtom)
  const tag = get(tagAtom)
  if (data && (filterText || tag)) {
    const lowerFilterText = filterText ? filterText.toLowerCase() : ''
    const words = lowerFilterText.split(/\s+/).filter(Boolean)
    const hasFilterText = !!filterText

    // Optimization: Hoist invariant check outside of filter loop.
    if (hasFilterText && words.length === 0) {
      return []
    }

    // Optimization: Replace Array.filter and Array.some with traditional for-loops
    // to avoid closure creation and callback overhead during rapid search keystrokes.
    const filteredData: typeof data = []
    const wordsLen = words.length
    for (let i = 0; i < data.length; i++) {
      const entry = data[i]
      const extra = entry[3]

      if (tag && !extra.tag.includes(tag)) {
        continue
      }

      if (!hasFilterText) {
        filteredData.push(entry)
        continue
      }

      const title = extra.normalizedTitle ?? entry[0].toLowerCase()
      let matched = false
      for (let j = 0; j < wordsLen; j++) {
        if (title.includes(words[j])) {
          matched = true
          break
        }
      }

      if (matched) {
        filteredData.push(entry)
      }
    }
    data = filteredData
  }
  return data
})

const sanitizeAiModel = (value: unknown): string =>
  typeof value === 'string' && ALLOWED_GEMINI_MODELS.has(value) ? value : DEFAULT_AI_MODEL

const validatedAiModelStorage = createValidatedStorage(sanitizeAiModel)

const sanitizeNullableString = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value : null

const validatedNullableStringStorage = createValidatedStorage(sanitizeNullableString)

export const aiKeyAtom = atomWithStorage<string | null>('key', null, validatedNullableStringStorage)
export const aiModelAtom = atomWithStorage<string>(
  'model',
  DEFAULT_AI_MODEL,
  validatedAiModelStorage,
)
export const gistTokenAtom = atomWithStorage<string | null>(
  'gistToken',
  null,
  validatedNullableStringStorage,
)
export const supplementFrequenciesAtom = atom((get) => {
  const noteValues = get(noteValuesAtom)
  const counts = new Map<string, number>()
  for (let i = 0; i < noteValues.length; i++) {
    const note = noteValues[i]
    if (note && note.supps) {
      for (let j = 0; j < note.supps.length; j++) {
        const supp = note.supps[j]
        counts.set(supp, (counts.get(supp) || 0) + 1)
      }
    }
  }
  return counts
})

export const uniqueSupplementsAtom = atom((get) => {
  const frequencies = get(supplementFrequenciesAtom)
  return Array.from(frequencies.keys()).sort((a, b) =>
    a.toLowerCase().localeCompare(b.toLowerCase()),
  )
})

const ALLOWED_AVERAGE_COUNTS = new Set(['', '3', '5', '10', '15'])
const sanitizeAverageCount = (value: unknown): string =>
  typeof value === 'string' && ALLOWED_AVERAGE_COUNTS.has(value) ? value : ''

const ALLOWED_SHOW_RECORDS = new Set([0, 3, 5, 10, 15])
const sanitizeShowRecords = (value: unknown): number =>
  typeof value === 'number' && ALLOWED_SHOW_RECORDS.has(value) ? value : 5

const sanitizeBoolean = (value: unknown): boolean => typeof value === 'boolean' && value

export const averageCountAtom = atomWithStorage<string>(
  'averageCount',
  '',
  createValidatedStorage(sanitizeAverageCount),
)
export const showRecordsAtom = atomWithStorage<number>(
  'showRecords',
  5,
  createValidatedStorage(sanitizeShowRecords),
)
export const showOrigColumnsAtom = atomWithStorage<boolean>(
  'showOrigColumns',
  false,
  createValidatedStorage(sanitizeBoolean),
)

export const exportTsvHandlerAtom = atom<{ fn: (() => void) | null }>({ fn: null })
export const abortAIHandlerAtom = atom<{ fn: (() => void) | null }>({ fn: null })
export const askErrorActiveAtom = atom(false)

export const nonInferredDataAtom = atom((get) => {
  const data = get(dataAtom)
  // Optimization: Replace Array.filter with a traditional for-loop to avoid closure creation and garbage collection overhead in derived Jotai atoms.
  const filteredData: typeof data = []
  for (let i = 0; i < data.length; i++) {
    if (!data[i][3]?.inferred) {
      filteredData.push(data[i])
    }
  }
  return filteredData
})
