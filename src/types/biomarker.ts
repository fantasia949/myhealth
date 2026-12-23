import type { EffectiveReferenceRange } from '../config/assayEpochs'

type RawSubEntry = [
  name: string,
  value: string | number,
  unit?: string | null,
  extra?: Record<string, unknown>,
]

export type RawEntry = {
  entries: Array<RawSubEntry>
  notes?: Array<string>
  review?: Array<string>
  plan?: Array<string>
  target?: Array<string>
  time?: string
}

export interface BioMarkerExtra {
  tag: string[]
  inferred?: boolean
  inferredIndices?: boolean[]
  units?: string[]
  originValues?: (string | number | null)[]
  hasOrigin?: boolean
  range?: string
  description?: string
  isNotOptimal: (value: string | number | undefined) => boolean
  getSamples: (
    num: number,
    count?: number,
    sourceValues?: (string | number | null | undefined)[],
  ) => string[]
  originUnit?: string
  normalizedTitle?: string
  sortTag?: string
  processedTags?: { tag: string; displayTag: string; sortKey: string }[]
  optimality: boolean[]
  assayEpochs?: readonly EffectiveReferenceRange[]
  referenceRangeVerified?: boolean
  incompatibleRawScale?: boolean
  assayNote?: string
}

export type Entry = [
  name: string,
  values: Array<string>,
  unit: string,
  extra?: Partial<BioMarkerExtra> & Record<string, unknown>,
]

export type BioMarker = [string, (number | string | null | undefined)[], string, BioMarkerExtra]
