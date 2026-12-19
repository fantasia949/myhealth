import { test, expect } from '@playwright/test'
import merge from '../../src/processors/merge'
import convertUnit from '../../src/processors/pre/convertUnit'
import preProcess from '../../src/processors/pre'
import { processBiomarkers, processTime } from '../../src/processors'
import inferData from '../../src/processors/enrich/inferData'
import sampling from '../../src/processors/enrich/sampling'
import rangeProcess from '../../src/processors/post/range'
import { calculatePearson, calculateSpearman } from '../../src/processors/stats'
import { askBioMarkers } from '../../src/service/askAI'
import { askBiomarkerAnalysis } from '../../src/features/ai/askBiomarkerAnalysis'
import { createStore } from 'jotai'
import type { BioMarker, Entry } from '../../src/types/biomarker'
import type { Notes } from '../../src/types/notes'

test('convertUnit preserves unconverted precision, rejects partial numeric strings, and normalizes Greek mu units', () => {
  const [, crpValues, crpUnit, crpExtra] = convertUnit([
    'CRP-hs',
    ['0.766', '<0.15', '10abc'],
    'mg/L',
    undefined,
  ])
  expect(crpValues).toEqual(['0.766', '<0.15', '10abc'])
  expect(crpUnit).toBe('mg/L')
  expect(crpExtra?.hasOrigin).toBe(false)

  const [, creatValues, creatUnit, creatExtra] = convertUnit([
    'Creatinin',
    ['88.42'],
    'μmol/L',
    undefined,
  ])
  expect(creatValues).toEqual(['1.00'])
  expect(creatUnit).toBe('mg/dL')
  expect(creatExtra?.originUnit).toBe('µmol/L')
  expect(creatExtra?.originValues).toEqual(['88.42'])
})

test('merge + processBiomarkers handles heterogeneous units per index and aligns TG / HDL range scale', () => {
  const merged = merge([
    {
      entries: [
        ['Glucose', '5.0', 'mmol/L'],
        ['Triglyceride', '0.70', 'mmol/L'],
        ['HDL-Cholesterol', '1.74', 'mmol/L'],
      ],
    },
    {
      entries: [
        ['Glucose', '95', 'mg/dL'],
        ['Triglyceride', '0.61', 'mmol/L'],
        ['HDL-Cholesterol', '1.37', 'mmol/L'],
      ],
    },
  ])

  const processed = processBiomarkers(merged)
  const glucose = processed.find(([name]) => name === 'Glucose')!
  expect(glucose[1]).toEqual(['90.00', '95'])
  expect(glucose[2]).toBe('mg/dL')
  expect(glucose[3].originValues).toEqual(['5.00', null])

  const tgHdl = processed.find(([name]) => name === 'TG / HDL')!
  expect(tgHdl[1]).toEqual(['0.9', '1.0'])
  expect(tgHdl[3].originValues).toEqual(['0.4', '0.4'])
  expect(tgHdl[3].originUnit).toBe('mmol/L')
  expect(tgHdl[3].range).toBe('0.00 - 2.52')
  expect(tgHdl[3].optimality).toEqual([false, false])
})

test('calculatePearson returns pValue = 1 for zero-variance constant vectors under one-sided alternatives', () => {
  const xConst = new Float64Array([49.92, 49.92, 49.92, 49.92, 49.92])
  const yVarying = new Float64Array([10, 20, 30, 40, 50])

  const lessRes = calculatePearson(xConst, yVarying, { alpha: 0.05, alternative: 'less' })
  const greaterRes = calculatePearson(xConst, yVarying, { alpha: 0.05, alternative: 'greater' })

  expect(lessRes.pcorr).toBe(0)
  expect(lessRes.pValue).toBe(1)
  expect(lessRes.rejected).toBe(false)

  expect(greaterRes.pcorr).toBe(0)
  expect(greaterRes.pValue).toBe(1)
  expect(greaterRes.rejected).toBe(false)
})

test('askBiomarkerAnalysis resolves latest recorded values, excludes Pheno age, includes prompt rules, and trims key', async () => {
  const makeMarker = (
    name: string,
    values: (string | number | null | undefined)[],
    unit: string,
    inferredIndices?: boolean[],
  ): BioMarker => [
    name,
    values,
    unit,
    {
      tag: ['2-Metabolic'],
      inferredIndices,
      isNotOptimal: () => false,
      getSamples: () => [],
      optimality: values.map(() => false),
    },
  ]

  const primary = makeMarker('Vitamin D Total', ['40', '45', '50', '55', undefined], 'ng/ml')
  const correlated = makeMarker('Ferritin', ['100', '110', '120', '130', undefined], 'ng/mL')
  const phenoAge = makeMarker('Pheno age', ['30', '31', '32', '33', '34'], 'yrs')
  const fullData = [primary, correlated, phenoAge]

  let capturedUrl = ''
  let capturedHeaders: Record<string, string> = {}
  let capturedPrompt = ''

  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input)
    capturedHeaders = (init?.headers as Record<string, string>) || {}
    const parsed = JSON.parse(String(init?.body || '{}'))
    capturedPrompt = parsed.contents?.[0]?.parts?.[0]?.text || ''
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'Mocked analysis' }] } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )
  }) as typeof fetch

  try {
    const reply = await askBiomarkerAnalysis({
      selected: ['Vitamin D Total'],
      fullData,
      nonInferredData: fullData,
      apiKey: '  test-api-key  ',
      model: 'gemini-3.1-pro-preview',
      filterTag: '2-Metabolic',
    })

    expect(reply).toBe('Mocked analysis')
    expect(capturedUrl).toContain('gemini-3.1-pro-preview')
    expect(capturedHeaders['x-goog-api-key']).toBe('test-api-key')
    expect(capturedPrompt).toContain('### RULES OF ENGAGEMENT ###')
    expect(capturedPrompt).not.toContain('In month ago:')
    expect(capturedPrompt).not.toContain('Vitamin D Total N/A')
    expect(capturedPrompt).toContain('Vitamin D Total 55 ng/ml')
    expect(capturedPrompt).toContain('- Ferritin: 130 ng/mL')
    expect(capturedPrompt).not.toContain('Pheno age')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('processTime restores ~- excluded supplements after single draw unless permanently removed', () => {
  const notes: Notes = {
    '20250101': { date: '2025-01-01', items: ['+fish-oil', '+creatine'], supps: [] },
    '20250201': { date: '2025-02-01', items: ['~-fish-oil'], supps: [] },
    '20250301': { date: '2025-03-01', items: ['+magnesium'], supps: [] },
    '20250401': { date: '2025-04-01', items: ['~-fish-oil', '-fish-oil'], supps: [] },
    '20250501': { date: '2025-05-01', items: ['+zinc'], supps: [] },
  }

  const processed = processTime(notes)
  expect(processed['20250201'].supps).toEqual(['creatine'])
  expect([...processed['20250301'].supps].sort()).toEqual(['creatine', 'fish-oil', 'magnesium'])
  expect(processed['20250401'].supps).toEqual(['creatine', 'magnesium'])
  expect(processed['20250501'].supps).toEqual(['creatine', 'magnesium', 'zinc'])
})

test('inferData avoids null-as-zero TG/HDL origins and sets VLDL/TIBC units', () => {
  const makeEntry = (
    name: string,
    values: (string | number | null)[],
    extra: Partial<BioMarker[3]> = {},
  ): BioMarker => [
    name,
    values as number[],
    'mg/dL',
    {
      tag: [],
      isNotOptimal: () => false,
      getSamples: () => [],
      optimality: values.map(() => false),
      ...extra,
    },
  ]

  const result = inferData([
    makeEntry('Triglyceride', [88.5, 100], {
      originValues: [null, '1.13'],
      originUnit: 'mmol/L',
    }),
    makeEntry('HDL', [50, 50], {
      originValues: ['1.30', '1.30'],
      originUnit: 'mmol/L',
    }),
    makeEntry('TSAT', [30]),
    makeEntry('Serum iron', [80]),
  ])

  const tgHdl = result.find(([name]) => name === 'TG / HDL')!
  expect(tgHdl[3].originValues?.[0]).not.toBe('0.0')
  expect(tgHdl[3].originValues?.[1]).toBe('0.9')

  const vldl = result.find(([name]) => name === 'VLDL')!
  expect(vldl[2]).toBe('mg/dL')

  const tibc = result.find(([name]) => name === 'TIBC')!
  expect(tibc[2]).toBe('µmol/L')
})

test('stats NaN guards, sampling count <= 0, preProcess immutability, range open-max, and model validation work safely', async () => {
  const nanLess = calculateSpearman([1, Number.NaN, 3, 4], [2, 4, 6, 8], {
    alpha: 0.05,
    alternative: 'less',
  })
  expect(nanLess.pcorr).toBe(0)
  expect(nanLess.pValue).toBe(1)

  const infGreater = calculatePearson([1, Number.POSITIVE_INFINITY, 3, 4], [2, 4, 6, 8], {
    alpha: 0.05,
    alternative: 'greater',
  })
  expect(infGreater.pcorr).toBe(0)
  expect(infGreater.pValue).toBe(1)

  const sampleMarker: BioMarker = [
    'CRP-hs',
    ['1.0', '3.0', '2.0', '4.0'] as unknown as number[],
    'mg/L',
    {
      tag: [],
      isNotOptimal: () => false,
      getSamples: () => [],
      optimality: [false, false, false, false],
    },
  ]
  sampling([sampleMarker])
  expect(sampleMarker[3].getSamples(2, 0)).toEqual(['2.00', '3.00'])
  expect(sampleMarker[3].getSamples(2, -1)).toEqual(['2.00', '3.00'])

  const rawInput: Entry[] = [
    ['Sắt huyết thanh', ['18.0'], 'µmol/L'],
    ['eGFR-Cystatinc-c', ['105.0'], 'ml/phút/1.73m²'],
  ]
  const rawCopy = structuredClone(rawInput)
  preProcess(rawInput)
  expect(rawInput).toEqual(rawCopy)

  const processed = processBiomarkers(rawInput)
  const iron = processed.find(([name]) => name === 'Serum iron')!
  expect(iron[2]).toBe('µg/dL')

  const egfrCys = processed.find(([name]) => name === 'eGFR-Cystatinc-c')!
  expect(egfrCys[3].range).toBe('>=90')

  await expect(
    askBioMarkers(['Glucose: 90'], 'test-key', '../bad-model', null, []),
  ).rejects.toThrow('Unsupported Gemini model')
})

test('two-pass Pearson avoids catastrophic cancellation, sampling handles huge num, and gist service guards non-JSON and non-HTTPS URLs', async () => {
  const largeBaseX = new Float64Array([1e9 + 1, 1e9 + 2, 1e9 + 3, 1e9 + 4, 1e9 + 5])
  const largeBaseY = new Float64Array([140.3 + 1, 140.3 + 2, 140.3 + 3, 140.3 + 4, 140.3 + 5])
  const centeredRes = calculatePearson(largeBaseX, largeBaseY, {
    alpha: 0.05,
    alternative: 'two-sided',
  })
  expect(centeredRes.pcorr).toBeCloseTo(1, 10)

  const constB = new Float64Array([140.3, 140.3, 140.3, 140.3, 140.3])
  const constA = new Float64Array([49.92, 49.92, 49.92, 49.92, 49.92])
  const zeroVarRes = calculatePearson(constA, constB, { alpha: 0.05, alternative: 'less' })
  expect(zeroVarRes.pcorr).toBe(0)
  expect(zeroVarRes.pValue).toBe(1)

  const smallMarker: BioMarker = [
    'Glucose',
    ['90', '92'] as unknown as number[],
    'mg/dL',
    {
      tag: [],
      isNotOptimal: () => false,
      getSamples: () => [],
      optimality: [false, false],
    },
  ]
  sampling([smallMarker])
  expect(smallMarker[3].getSamples(9999, 10)).toEqual(['91.00'])

  const { createGist, getGistFiles, fetchQuickNote } = await import('../../src/service/gist')
  const originalFetch = globalThis.fetch
  try {
    globalThis.fetch = (async () =>
      new Response('not-json', {
        status: 200,
        headers: { 'Content-Type': 'text/plain' },
      })) as typeof fetch

    await expect(getGistFiles('tok')).rejects.toThrow('Invalid JSON response from GitHub')
    await expect(fetchQuickNote('tok')).rejects.toThrow('Invalid JSON response from GitHub')

    globalThis.fetch = (async () =>
      ({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => {
          throw new DOMException('The operation was aborted.', 'AbortError')
        },
      }) as unknown as Response) as typeof fetch

    await expect(getGistFiles('tok')).rejects.toMatchObject({ name: 'AbortError' })

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ html_url: 'javascript:alert(1)' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch

    await expect(createGist('body', 'tok', 'Glucose')).rejects.toThrow(
      'Invalid URL returned by GitHub',
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('stats preserves small non-zero p-values, range converts without originUnit, convertUnit preserves empty per-index unit, and inferData keeps TG/HDL hasOrigin consistent', async () => {
  const n = 31
  const xHigh = new Float64Array(n)
  const yHigh = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    xHigh[i] = i + 1
    yHigh[i] = i * 2 + (i % 2 === 0 ? 0.5 : -0.5)
  }
  const twoSidedExtreme = calculatePearson(xHigh, yHigh, {
    alpha: 0.01,
    alternative: 'two-sided',
  })
  const greaterExtreme = calculatePearson(xHigh, yHigh, {
    alpha: 0.01,
    alternative: 'greater',
  })
  expect(twoSidedExtreme.pcorr).toBeGreaterThan(0.95)
  expect(Number.isFinite(twoSidedExtreme.pValue)).toBe(true)
  expect(twoSidedExtreme.pValue).toBeGreaterThan(0)
  expect(twoSidedExtreme.pValue).toBeLessThan(1e-12)
  expect(Number.isFinite(greaterExtreme.pValue)).toBe(true)
  expect(greaterExtreme.pValue).toBeGreaterThan(0)
  expect(greaterExtreme.pValue).toBeCloseTo(twoSidedExtreme.pValue / 2, 20)

  const glucoseRangeEntry = rangeProcess([
    'Glucose',
    [85],
    'mg/dL',
    {
      tag: [],
      isNotOptimal: () => false,
      getSamples: () => [],
      optimality: [false],
    },
  ])
  expect(glucoseRangeEntry[3]?.range).toBe('70.20 - 115.20')
  expect(glucoseRangeEntry[3]?.isNotOptimal(85)).toBe(false)
  expect(glucoseRangeEntry[3]?.isNotOptimal(130)).toBe(true)

  const [, hetValues, hetUnit] = convertUnit([
    'Glucose',
    ['5.0', '90'],
    'mmol/L',
    { units: ['mmol/L', ''] },
  ])
  expect(hetUnit).toBe('mg/dL')
  expect(hetValues).toEqual(['90.00', '90'])

  const tgMarker: BioMarker = [
    'Triglyceride',
    ['88.5'] as unknown as number[],
    'mg/dL',
    { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [false] },
  ]
  const hdlMarker: BioMarker = [
    'HDL',
    ['50'] as unknown as number[],
    'mg/dL',
    { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [false] },
  ]
  const inferred = inferData([tgMarker, hdlMarker])
  const tgHdl = inferred.find(([name]) => name === 'TG / HDL')
  expect(tgHdl).toBeDefined()
  expect(tgHdl?.[3].hasOrigin).toBe(true)
  expect(tgHdl?.[3].originUnit).toBe('mmol/L')
  expect(tgHdl?.[3].originValues).toEqual(['0.8'])

  const { getBioMarkersAtom, dataAtom, filterTextAtom, visibleDataAtom } =
    await import('../../src/atom/dataAtom')
  const store = createStore()
  const unsub = store.sub(dataAtom, () => {})
  try {
    await store.get(getBioMarkersAtom)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const fullCount = store.get(dataAtom).length
    expect(fullCount).toBeGreaterThan(0)
    store.set(filterTextAtom, '   ')
    expect(store.get(visibleDataAtom).length).toBe(0)
    store.set(filterTextAtom, '')
    expect(store.get(visibleDataAtom).length).toBe(fullCount)
  } finally {
    unsub()
  }
})
