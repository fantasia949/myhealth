import { atom } from 'jotai'
import { atomWithStorage, createJSONStorage, unwrap } from 'jotai/utils'
import { loadData } from '../data'
import { processBiomarkers, processTime } from '../processors'
import { parseFiniteNumber, rankData } from '../processors/stats'
import { ALLOWED_GEMINI_MODELS } from '../service/askAI'
import { BioMarker } from '../types/biomarker'
import type { Notes } from '../types/notes'

const sourceAtom = atom(() => loadData())

export const getBioMarkersAtom = atom((get) =>
  get(sourceAtom).then(([data]) => processBiomarkers(data)),
)

const asyncNotesAtom = atom((get) => get(sourceAtom).then(([, notes]) => processTime(notes)))

export const notesAtom = unwrap(asyncNotesAtom, () => ({}) as Notes)

export const noteValuesAtom = atom((get) => Object.values(get(notesAtom)))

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
    const len = rawValues.length

    let validCount = 0
    for (let j = 0; j < len; j++) {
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

      const title = extra.normalizedTitle!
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

const DEFAULT_AI_MODEL = 'gemini-4-hydrogen'

const sanitizeAiModel = (value: unknown): string =>
  typeof value === 'string' && ALLOWED_GEMINI_MODELS.has(value) ? value : DEFAULT_AI_MODEL

const baseAiModelStorage = createJSONStorage<string>()
const validatedAiModelStorage = {
  ...baseAiModelStorage,
  getItem: (key: string, initialValue: string) =>
    sanitizeAiModel(baseAiModelStorage.getItem(key, initialValue)),
  setItem: (key: string, newValue: string) =>
    baseAiModelStorage.setItem(key, sanitizeAiModel(newValue)),
  ...(baseAiModelStorage.subscribe
    ? {
        subscribe: (key: string, callback: (value: string) => void, initialValue: string) =>
          baseAiModelStorage.subscribe!(key, (val) => callback(sanitizeAiModel(val)), initialValue),
      }
    : {}),
}

export const aiKeyAtom = atomWithStorage<string | null>('key', null)
export const aiModelAtom = atomWithStorage<string>(
  'model',
  DEFAULT_AI_MODEL,
  validatedAiModelStorage,
)
export const gistTokenAtom = atomWithStorage<string | null>('gistToken', null)
export const averageCountAtom = atom('')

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
