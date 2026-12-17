import { test, expect } from '@playwright/test'
import {
  parseFiniteNumber,
  rankData,
  calculatePearson,
  calculateSpearman,
} from '../../src/processors/stats'
import inferData from '../../src/processors/enrich/inferData'
import { getPhenotypicAge2 } from '../../src/processors/enrich/phenoAge'
import sampling from '../../src/processors/enrich/sampling'
import { enrichTime } from '../../src/processors/enrich'
import { processBiomarkers } from '../../src/processors'
import preProcess from '../../src/processors/pre'
import { normalizeBiomarkerName } from '../../src/processors/pre/convertName'
import mergeEntries from '../../src/processors/merge'
import { generateLlmsTxt } from '../../src/processors/llmsTxt'
import { escapeHtml } from '../../src/utils/escapeHtml'
import type { BioMarker, Entry, RawEntry } from '../../src/types/biomarker'
import type { Notes } from '../../src/types/notes'

test('parseFiniteNumber rejects non-numeric strings, blanks, and non-finite numbers', () => {
  expect(parseFiniteNumber(0)).toBe(0)
  expect(parseFiniteNumber(42.5)).toBe(42.5)
  expect(parseFiniteNumber('12.3')).toBe(12.3)
  expect(parseFiniteNumber(' 7 ')).toBe(7)

  expect(Number.isNaN(parseFiniteNumber('<0.15'))).toBe(true)
  expect(Number.isNaN(parseFiniteNumber('< 2.00'))).toBe(true)
  expect(Number.isNaN(parseFiniteNumber(''))).toBe(true)
  expect(Number.isNaN(parseFiniteNumber('   '))).toBe(true)
  expect(Number.isNaN(parseFiniteNumber(null))).toBe(true)
  expect(Number.isNaN(parseFiniteNumber(undefined))).toBe(true)
  expect(Number.isNaN(parseFiniteNumber(NaN))).toBe(true)
  expect(Number.isNaN(parseFiniteNumber(Infinity))).toBe(true)
})

test('stats helpers handle n=0 ranking and n<=2 correlation safely', () => {
  expect(rankData([]).length).toBe(0)

  const smallPearson = calculatePearson([1, 2], [2, 4], {
    alpha: 0.05,
    alternative: 'two-sided',
  })
  expect(smallPearson.pcorr).toBe(0)
  expect(smallPearson.pValue).toBe(1)
  expect(smallPearson.rejected).toBe(false)

  const smallSpearman = calculateSpearman([1, 2], [2, 4], {
    alpha: 0.05,
    alternative: 'two-sided',
  })
  expect(smallSpearman.pcorr).toBe(0)
  expect(smallSpearman.pValue).toBe(1)
  expect(smallSpearman.rejected).toBe(false)

  const monotonic = calculateSpearman([10, 20, 30, 40], [1, 2, 3, 4], {
    alpha: 0.05,
    alternative: 'two-sided',
  })
  expect(monotonic.pcorr).toBe(1)
  expect(monotonic.pValue).toBe(0)
  expect(monotonic.rejected).toBe(true)
})

test('inferData preserves numeric 0 values instead of treating 0 as missing', () => {
  const makeEntry = (name: string, values: (number | null)[]): BioMarker => [
    name,
    values as number[],
    '',
    {
      tag: [],
      isNotOptimal: () => false,
      getSamples: () => [],
      optimality: values.map(() => false),
    },
  ]

  const input: BioMarker[] = [makeEntry('Glucose', [0, 100]), makeEntry('Insulin', [10, 10])]

  const result = inferData(input)
  const homa = result.find(([name]) => name === 'HOMA-IR')
  expect(homa).toBeDefined()
  expect(homa![1][0]).toBe('0.0')
  expect(homa![1][1]).toBe(((100 * 10) / 405).toFixed(1))
})

test('preProcess excludes biomarkers matched after name normalization', () => {
  const entries: Entry[] = [
    ['BUN (Blood Urea Nitrogen)', ['10'], 'mg/dL'],
    ['IGF-1 miễn dịch', ['150'], 'ng/ml'],
    ['Glucose máu', ['5.0'], 'mmol/L'],
  ]
  const processed = preProcess(entries)
  expect(processed.map(([name]) => name)).toEqual(['Glucose'])
})

test('sampling preserves 0 and skips non-numeric strings in moving averages', () => {
  const marker: BioMarker = [
    'CRP-hs',
    ['<0.15', 0, 2] as unknown as number[],
    'mg/L',
    {
      tag: [],
      isNotOptimal: () => false,
      getSamples: () => [],
      optimality: [false, false, false],
    },
  ]
  sampling([marker])
  // Average over window of 3 should include 0 and 2 -> (0 + 2) / 2 = 1.00, skipping '<0.15'
  expect(marker[3].getSamples(3, 1)).toEqual(['1.00'])
})

test('inferData fills missing slots for existing biomarkers without overwriting lab values', () => {
  const makeEntry = (name: string, values: (number | null)[]): BioMarker => [
    name,
    values as number[],
    '',
    {
      tag: [],
      isNotOptimal: () => false,
      getSamples: () => [],
      optimality: values.map(() => false),
    },
  ]

  const input: BioMarker[] = [
    makeEntry('TIBC', [65, null]),
    makeEntry('TSAT', [30, 25]),
    makeEntry('Serum iron', [15, 10]),
  ]

  const result = inferData(input)
  const tibc = result.find(([name]) => name === 'TIBC')
  expect(tibc).toBeDefined()
  expect(tibc![1][0]).toBe(65)
  expect(tibc![1][1]).toBe(`${((10 / 25) * 100 * 0.1791).toFixed(2)}`)
})

test('stats handles opposite one-sided tests at r=±1 and mismatched array lengths', () => {
  const posLess = calculateSpearman([1, 2, 3, 4], [10, 20, 30, 40], {
    alpha: 0.05,
    alternative: 'less',
  })
  expect(posLess.pcorr).toBe(1)
  expect(posLess.pValue).toBe(1)
  expect(posLess.rejected).toBe(false)

  const negGreater = calculatePearson([1, 2, 3, 4], [40, 30, 20, 10], {
    alpha: 0.05,
    alternative: 'greater',
  })
  expect(negGreater.pcorr).toBe(-1)
  expect(negGreater.pValue).toBe(1)
  expect(negGreater.rejected).toBe(false)

  const mismatched = calculatePearson([1, 2, 3, 4], [2, 4, 6], {
    alpha: 0.05,
    alternative: 'two-sided',
  })
  expect(Number.isFinite(mismatched.pcorr)).toBe(true)
  expect(mismatched.pcorr).toBe(1)
})

test('mergeEntries combines canonical biomarker aliases and backfills missing units', () => {
  const inputs: RawEntry[] = [
    {
      entries: [
        ['Cortisol', '355.0', 'nmol/L'],
        ['HbA1c', '5.6', null],
      ],
      notes: [],
    },
    {
      entries: [
        ['Định lượng Cortisol máu', '395.5', 'nmol/L'],
        ['HbA1c', '5.4', '%'],
      ],
      notes: [],
    },
  ]

  const merged = mergeEntries(inputs)
  const cortisol = merged.filter(([name]) => name === 'Cortisol')
  expect(cortisol).toHaveLength(1)
  expect(cortisol[0][1]).toEqual(['355.0', '395.5'])

  const hba1c = merged.find(([name]) => name === 'HbA1c')
  expect(hba1c).toBeDefined()
  expect(hba1c![2]).toBe('%')
})

test('enrichTime handles ~- exclusions and strips trailing ? from transient tokens', () => {
  const notes: Notes = {
    '20250101': {
      date: '2025-01-01',
      items: ['fish-oil', '+incarin?', 'cold?'],
      supps: [],
    },
    '20250201': {
      date: '2025-02-01',
      items: ['~-fish-oil', '+creatine'],
      supps: [],
    },
  }

  const enriched = enrichTime(notes)
  expect(enriched['20250101'].supps).toEqual(['fish-oil', 'incarin', 'cold'])
  expect(enriched['20250201'].supps).toEqual(['creatine'])
})

test('getPhenotypicAge2 returns NaN without throwing and inferData maps invalid CRP-hs to null', () => {
  const age2 = getPhenotypicAge2(45, 0.9, 90, 0, 30, 90, 12.5, 65, 6, 35)
  expect(Number.isNaN(age2)).toBe(true)
  expect(Number.isFinite(getPhenotypicAge2(45, 0.9, 90, 1, 30, 90, 12.5, 65, 6, 35))).toBe(true)

  const makeEntry = (name: string, values: (number | null)[]): BioMarker => [
    name,
    values as number[],
    '',
    {
      tag: [],
      isNotOptimal: () => false,
      getSamples: () => [],
      optimality: values.map(() => false),
    },
  ]

  const result = inferData([
    makeEntry('Albumin', [45, 45]),
    makeEntry('Creatinin', [0.9, 0.9]),
    makeEntry('Glucose', [90, 90]),
    makeEntry('CRP-hs', [0, 1]),
    makeEntry('% Lymphocyte', [30, 30]),
    makeEntry('MCV', [90, 90]),
    makeEntry('RDW-CV', [12.5, 12.5]),
    makeEntry('ALP', [65, 65]),
    makeEntry('WBC', [6, 6]),
  ])

  const phenoAge2 = result.find(([name]) => name === 'PhenoAge2')
  expect(phenoAge2).toBeDefined()
  expect(phenoAge2![1][0]).toBeNull()
  expect(typeof phenoAge2![1][1]).toBe('string')
})

test('normalizeBiomarkerName is idempotent, maps Tỷ lệ Prothrombin, and preserves SL tiểu cầu KT lớn range', () => {
  const firstPass = normalizeBiomarkerName('Số lượng tiểu cầu có KT lớn')
  const secondPass = normalizeBiomarkerName(firstPass)
  expect(firstPass).toBe('SL tiểu cầu KT lớn')
  expect(secondPass).toBe('SL tiểu cầu KT lớn')

  const processed = processBiomarkers([
    ['Số lượng tiểu cầu có KT lớn', ['50'], '10^9/L'],
    ['Tỷ lệ Prothrombin', ['109'], '%'],
  ])
  const pLcc = processed.find(([name]) => name === 'SL tiểu cầu KT lớn')
  expect(pLcc).toBeDefined()
  expect(pLcc![3].range).toBe('8 - 129')

  const prothrombin = processed.find(([name]) => name === 'Prothrombin')
  expect(prothrombin).toBeDefined()
  expect(prothrombin![3].tag).toContain('7-Platelet')
})

test('enrichTime preserves pre-existing persistent supplement across transient ~token', () => {
  const notes: Notes = {
    '20230714': {
      date: '2023-07-14',
      items: ['+cardio'],
      supps: [],
    },
    '20250812': {
      date: '2025-08-12',
      items: ['~cardio'],
      supps: [],
    },
    '20250906': {
      date: '2025-09-06',
      items: ['+creatine'],
      supps: [],
    },
  }

  const enriched = enrichTime(notes)
  expect(enriched['20250812'].supps).toContain('cardio')
  expect(enriched['20250906'].supps).toContain('cardio')
})

test('inferData handles periods exceeding labels length and flags backfilled TIBC for llmsTxt exclusion', () => {
  const count = 40
  const glucoseVals = Array<number>(count).fill(100)
  const insulinVals = Array<number>(count).fill(10)
  const makeEntry = (name: string, values: (number | null)[]): BioMarker => [
    name,
    values as number[],
    '',
    {
      tag: [],
      isNotOptimal: () => false,
      getSamples: () => [],
      optimality: values.map(() => false),
    },
  ]

  const result = inferData([makeEntry('Glucose', glucoseVals), makeEntry('Insulin', insulinVals)])
  const homa = result.find(([name]) => name === 'HOMA-IR')
  expect(homa).toBeDefined()
  expect(homa![1][39]).toBe(((100 * 10) / 405).toFixed(1))

  const age = result.find(([name]) => name === 'Age')
  expect(age).toBeDefined()
  expect(age![1][39]).toBeNull()

  const tibcInput = [
    makeEntry('TIBC', [60, null]),
    makeEntry('TSAT', [30, 25]),
    makeEntry('Serum iron', [15, 10]),
  ]
  const tibcResult = inferData(tibcInput)
  const tibc = tibcResult.find(([name]) => name === 'TIBC')!
  expect(tibc[3].inferredIndices?.[1]).toBe(true)

  const llms = generateLlmsTxt(tibcResult, ['2025/01/01', '2025/02/01'])
  expect(llms).not.toContain('TIBC')
})

test('sampling, stats NaN guards, and escapeHtml behave safely', () => {
  const marker: BioMarker = [
    'Glucose',
    [90, 95, 100] as number[],
    'mg/dL',
    {
      tag: [],
      isNotOptimal: () => false,
      getSamples: () => [],
      optimality: [false, false, false],
    },
  ]
  sampling([marker])
  expect(marker[3].getSamples(Number.NaN)).toEqual([])
  expect(marker[3].getSamples(1, 2)).toEqual(['95', '100'])
  expect(marker[3].getSamples(1.9, 1)).toEqual(['100'])

  const ranks = rankData([10, Number.NaN, 20, 5])
  expect(ranks[0]).toBe(2)
  expect(Number.isNaN(ranks[1])).toBe(true)
  expect(ranks[2]).toBe(3)
  expect(ranks[3]).toBe(1)

  const pearsonWithNaN = calculatePearson([1, Number.NaN, 3, 4], [2, 4, 6, 8], {
    alpha: 0.05,
    alternative: 'two-sided',
  })
  expect(pearsonWithNaN.pcorr).toBe(0)

  expect(escapeHtml(`<img src="x" onerror='alert(1)'> &`)).toBe(
    '&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt; &amp;',
  )
})
