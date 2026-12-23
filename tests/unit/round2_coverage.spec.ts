import { test, expect } from '@playwright/test'
import { createStore } from 'jotai'
import { generateLlmsTxt, generateLlmsTxtPair } from '../../src/processors/llmsTxt'
import inferData from '../../src/processors/enrich/inferData'
import applyRange, { range, strictRange } from '../../src/processors/post/range'
import applyTag, { tagKeys } from '../../src/processors/post/tag'
import { stripTagPrefix } from '../../src/utils/format'
import type { BioMarker, Entry } from '../../src/types/biomarker'

test('generateLlmsTxtPair matches separate generateLlmsTxt calls identically', () => {
  const dates = [
    '2024/01/01',
    '2024/02/01',
    '2024/03/01',
    '2024/04/01',
    '2024/05/01',
    '2024/06/01',
    '2024/07/01',
    '2024/08/01',
  ]
  const makeMarker = (name: string, vals: number[], tag: string, unit = 'mg/dL'): BioMarker => [
    name,
    vals,
    unit,
    {
      tag: [tag],
      optimality: vals.map(() => false),
      isNotOptimal: () => false,
      getSamples: () => [],
    },
  ]

  const biomarkers: BioMarker[] = [
    makeMarker('Glucose', [80, 82, 84, 86, 88, 90, 92, 94], '2-Metabolic'),
    makeMarker('Insulin', [4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5], '2-Metabolic', 'uIU/mL'),
    makeMarker('HDL', [65, 63, 61, 59, 57, 55, 53, 51], '4-Lipid'),
    makeMarker('Noise', [5, 7, 4, 8, 6, 5, 7, 4], 'b-Others'),
  ]

  const expectedConcise = generateLlmsTxt(biomarkers, dates, {
    includeFullHistory: false,
    fullHistoryPath: '/llms-full.txt',
  })
  const expectedFull = generateLlmsTxt(biomarkers, dates, {
    includeFullHistory: true,
  })

  const pair = generateLlmsTxtPair(biomarkers, dates, {
    fullHistoryPath: '/llms-full.txt',
  })

  expect(pair.llmsTxt).toBe(expectedConcise)
  expect(pair.llmsFullTxt).toBe(expectedFull)
  expect(pair.llmsTxt).toContain('## Significant Biomarker Correlations')
  expect(pair.llmsFullTxt).toContain('Earlier Values (newest first)')
})

test('inferData skips empty originValues allocation for non-TG/HDL biomarkers', () => {
  const mk = (name: string, values: (number | string)[], unit = ''): BioMarker => [
    name,
    values,
    unit,
    {
      tag: ['b-Others'],
      optimality: [],
      isNotOptimal: () => false,
      getSamples: () => [],
    },
  ]

  const result = inferData(
    [mk('LDL', [100, 110], 'mg/dL'), mk('HDL', [50, 55], 'mg/dL')],
    ['2024/01/01', '2024/06/01'],
  )
  const ldlHdl = result.find(([name]) => name === 'LDL / HDL')
  expect(ldlHdl).toBeDefined()
  expect(ldlHdl?.[1]).toEqual(['2.0', '2.0'])
  expect(ldlHdl?.[3].originValues).toBeUndefined()
  expect(ldlHdl?.[3].inferred).toBe(true)
})

test('range and tag post-processor invariants hold', () => {
  for (const [key, bounds] of Object.entries(range)) {
    expect(bounds.length, `range[${key}] tuple length`).toBe(2)
    expect(bounds[0], `range[${key}] min <= max`).toBeLessThanOrEqual(bounds[1])
  }
  for (const [key, bounds] of Object.entries(strictRange)) {
    expect(bounds.length, `strictRange[${key}] tuple length`).toBe(2)
    expect(bounds[0], `strictRange[${key}] min <= max`).toBeLessThanOrEqual(bounds[1])
  }
  for (const key of tagKeys) {
    expect(stripTagPrefix(key).length, `stripTagPrefix(${key})`).toBeGreaterThan(0)
  }

  const baseEntry: Entry = ['Glucose', [85, 130, 'bad'], 'mg/dL', { tag: [] }]
  const ranged = applyRange(baseEntry)
  expect(ranged[3].range).toBeDefined()
  expect(ranged[3].isNotOptimal?.(85)).toBe(false)
  expect(ranged[3].isNotOptimal?.(130)).toBe(true)

  const tagged = applyTag(['Glucose', [85], 'mg/dL', { tag: [] }])
  expect(tagged[3].tag.length).toBeGreaterThan(0)
  expect(tagged[3].tag.every((t) => tagKeys.includes(t))).toBe(true)
})

test('keystoneCentralityAtom produces valid centrality points over loaded dataset', async () => {
  const { getBioMarkersAtom, dataAtom } = await import('../../src/atom/dataAtom')
  const { keystoneCentralityAtom } = await import('../../src/atom/correlationAtom')
  const store = createStore()
  let unsub: (() => void) | undefined
  const ready = new Promise<void>((resolve) => {
    unsub = store.sub(dataAtom, () => {
      if (store.get(dataAtom).length > 0) resolve()
    })
  })
  try {
    await store.get(getBioMarkersAtom)
    await ready
    const points = store.get(keystoneCentralityAtom)
    expect(points.length).toBeGreaterThan(0)
    for (const pt of points) {
      expect(typeof pt.name).toBe('string')
      expect(Number.isFinite(pt.centrality)).toBe(true)
      expect(pt.centrality).toBeGreaterThanOrEqual(0)
      expect(pt.centrality).toBeLessThanOrEqual(1)
      expect(Number.isFinite(pt.oorFrequency)).toBe(true)
      expect(pt.oorFrequency).toBeGreaterThanOrEqual(0)
      expect(pt.oorFrequency).toBeLessThanOrEqual(100)
    }
  } finally {
    unsub?.()
  }
})
