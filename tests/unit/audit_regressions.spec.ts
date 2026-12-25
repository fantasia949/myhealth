import { test, expect } from '@playwright/test'
import merge from '../../src/processors/merge'
import convertUnit from '../../src/processors/pre/convertUnit'
import preProcess from '../../src/processors/pre'
import { processBiomarkers, processTime } from '../../src/processors'
import inferData from '../../src/processors/enrich/inferData'
import sampling from '../../src/processors/enrich/sampling'
import rangeProcess from '../../src/processors/post/range'
import { calculatePearson, calculateSpearman, parseFiniteNumber } from '../../src/processors/stats'
import { getPhenotypicAge, getPhenotypicAge2 } from '../../src/processors/enrich/phenoAge'
import { askBioMarkers } from '../../src/service/askAI'
import { createGist, getGistFiles } from '../../src/service/gist'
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
  let capturedBody: Record<string, unknown> = {}

  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input)
    capturedHeaders = (init?.headers as Record<string, string>) || {}
    const parsed = JSON.parse(String(init?.body || '{}'))
    capturedBody = parsed
    capturedPrompt = parsed.input || ''
    return new Response(
      JSON.stringify({
        steps: [{ type: 'model_output', content: [{ type: 'text', text: 'Mocked analysis' }] }],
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
      model: 'gemini-4-neon',
      filterTag: '2-Metabolic',
    })

    expect(reply).toBe('Mocked analysis')
    expect(capturedUrl).toBe('https://generativelanguage.googleapis.com/v1beta/interactions')
    expect(capturedBody.model).toBe('gemini-4-neon')
    expect(capturedBody.store).toBe(false)
    expect(capturedBody.tools).toEqual([{ type: 'google_search' }])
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

  const egfrCys = processed.find(([name]) => name === 'eGFR-Cystatin-C')!
  expect(egfrCys).toBeDefined()
  expect(egfrCys[2]).toBe('mL/phút/1.73m²')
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
  let unsub: (() => void) | undefined
  const ready = new Promise<void>((resolve) => {
    unsub = store.sub(dataAtom, () => {
      if (store.get(dataAtom).length > 0) resolve()
    })
  })
  try {
    await store.get(getBioMarkersAtom)
    await ready
    const fullCount = store.get(dataAtom).length
    expect(fullCount).toBeGreaterThan(0)
    store.set(filterTextAtom, '   ')
    expect(store.get(visibleDataAtom).length).toBe(0)
    store.set(filterTextAtom, '')
    expect(store.get(visibleDataAtom).length).toBe(fullCount)
  } finally {
    unsub?.()
  }
})

test('suppStack restores initial state on ~foo + ~-foo, strips inline ?, and sorts non-integer keys', () => {
  const result = processTime({
    '2025/10/01': { date: '2025/10/01', items: ['+base'], supps: [] },
    '2025/09/01': { date: '2025/09/01', items: ['~foo', '~-foo', 'bar?baz'], supps: [] },
    '2025/11/01': { date: '2025/11/01', items: [], supps: [] },
  })
  expect(result['2025/09/01'].supps).toEqual(['barbaz'])
  expect(result['2025/10/01'].supps).toEqual(['base'])
  expect(result['2025/11/01'].supps).toEqual(['base'])
})

test('inferData rejects whitespace strings and handles empty first entry', () => {
  const inferred = inferData([
    ['Empty', [], '', { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [] }],
    [
      'Triglyceride',
      ['   ', '100'] as unknown as number[],
      'mg/dL',
      { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [false, false] },
    ],
    [
      'Glucose',
      ['  ', '90'] as unknown as number[],
      'mg/dL',
      { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [false, false] },
    ],
    [
      'Insulin',
      ['5', '5'] as unknown as number[],
      'uU/mL',
      { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [false, false] },
    ],
  ])
  const vldl = inferred.find(([name]) => name === 'VLDL')
  const homa = inferred.find(([name]) => name === 'HOMA-IR')
  expect(vldl?.[1]).toEqual([null, '20'])
  expect(homa?.[1]).toEqual([null, '1.1'])
})

test('range allows open-ended >= values above MAX_VALUE and rejects partial numeric strings', () => {
  const res = rangeProcess([
    'eGFR',
    ['89', '90', '10000', 'Infinity', '100abc'] as unknown as string[],
    'mL/min',
    {},
  ])
  expect(res[3].range).toBe('>=90')
  expect(res[3].optimality).toEqual([true, false, false, false, false])
})

test('calculatePearson avoids overflow on large magnitudes', () => {
  const res = calculatePearson([1e78, 2e78, 3e78, 4e78], [1e78, 2e78, 3e78, 4e78], {
    alpha: 0.05,
    alternative: 'two-sided',
  })
  expect(res.pcorr).toBeCloseTo(1, 10)
  expect(res.pValue).toBeLessThan(1e-6)
})

test('gist service truncates long filenames, ignores malformed entries, and preserves truncated flag', async () => {
  const originalFetch = globalThis.fetch
  let capturedBody: any = null
  try {
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        capturedBody = JSON.parse(String(init.body))
        return new Response(JSON.stringify({ html_url: 'https://gist.github.com/test/123' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response(
        JSON.stringify({
          files: {
            bad: null,
            noName: { content: 'oops' },
            ok: { filename: 'biomarker_A_1700000000000.md', content: 'hello', truncated: true },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }

    await createGist('body', 'tok', 'A'.repeat(300))
    const keys = Object.keys(capturedBody.files)
    expect(keys.length).toBe(1)
    expect(keys[0].length).toBeLessThan(160)

    const files = await getGistFiles('tok')
    expect(files).toEqual([
      { filename: 'biomarker_A_1700000000000.md', content: 'hello', truncated: true },
    ])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('askBiomarkerAnalysis uses neutral Previous recorded draw label for heterogeneous prior dates', async () => {
  const originalFetch = globalThis.fetch
  let capturedPrompt = ''
  try {
    globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body))
      capturedPrompt = parsed.input
      return new Response(
        JSON.stringify({
          steps: [{ type: 'model_output', content: [{ type: 'text', text: 'ok' }] }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }

    const markers: BioMarker[] = [
      [
        'MarkerA',
        [1, null, 2],
        'mg/dL',
        {
          tag: [],
          isNotOptimal: () => false,
          getSamples: () => [],
          optimality: [false, false, false],
        },
      ],
      [
        'MarkerB',
        [null, 3, 4],
        'mg/dL',
        {
          tag: [],
          isNotOptimal: () => false,
          getSamples: () => [],
          optimality: [false, false, false],
        },
      ],
    ]
    await askBiomarkerAnalysis({
      selected: ['MarkerA', 'MarkerB'],
      fullData: markers,
      nonInferredData: markers,
      apiKey: 'test-key',
      model: 'gemini-4-neon',
      filterTag: null,
    })
    expect(capturedPrompt).toContain('- Previous recorded draw:')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('calculatePearson scales extreme magnitudes and parseFiniteNumber rejects non-decimal literals', () => {
  const opts = { alpha: 0.05, alternative: 'two-sided' as const }

  const huge = calculatePearson([1e155, 2e155, 3e155, 4e155], [1e155, 2e155, 3e155, 4e155], opts)
  expect(huge.pcorr).toBeCloseTo(1, 10)
  expect(Number.isFinite(huge.pValue)).toBe(true)

  const tiny = calculatePearson(
    [1e-200, 2e-200, 3e-200, 4e-200],
    [1e-200, 2e-200, 3e-200, 4e-200],
    opts,
  )
  expect(tiny.pcorr).toBeCloseTo(1, 10)
  expect(Number.isFinite(tiny.pValue)).toBe(true)

  const mixed = calculatePearson([1e160, 2e160, 3e160, 4e160], [1e-10, 2e-10, 3e-10, 4e-10], opts)
  expect(mixed.pcorr).toBeCloseTo(1, 10)
  expect(Number.isFinite(mixed.pValue)).toBe(true)

  expect(Number.isNaN(parseFiniteNumber('0x10'))).toBe(true)
  expect(Number.isNaN(parseFiniteNumber('0b10'))).toBe(true)
  expect(Number.isNaN(parseFiniteNumber('0o10'))).toBe(true)
  expect(parseFiniteNumber('  -12.5e-2 ')).toBeCloseTo(-0.125, 12)
  expect(parseFiniteNumber('.5')).toBe(0.5)
})

test('suppStack handles -~ transient exclusion and sampling returns [] for windowSize <= 0', () => {
  const result = processTime({
    '20250101': { date: '2025-01-01', items: ['+foo', '+bar'], supps: [] },
    '20250201': { date: '2025-02-01', items: ['-~foo'], supps: [] },
    '20250301': { date: '2025-03-01', items: [], supps: [] },
  })
  expect(result['20250201'].supps).toEqual(['bar'])
  expect([...result['20250301'].supps].sort()).toEqual(['bar', 'foo'])

  const marker: BioMarker = [
    'Glucose',
    [90, 95, 100],
    'mg/dL',
    { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [false, false, false] },
  ]
  sampling([marker])
  expect(marker[3].getSamples(0, 5)).toEqual([])
  expect(marker[3].getSamples(-2, 5)).toEqual([])
  expect(marker[3].getSamples(0.5, 5)).toEqual([])
})

test('phenoAge avoids cancellation on extreme inputs and aligns getPhenotypicAge2 coefficients', () => {
  const baseline = getPhenotypicAge(4.5, 0.9, 90, 0.5, 30, 90, 12.5, 65, 6.0, 35)
  const baseline2 = getPhenotypicAge2(4.5, 0.9, 90, 0.5, 30, 90, 12.5, 65, 6.0, 35)
  expect(Number.isFinite(baseline)).toBe(true)
  expect(Number.isFinite(baseline2)).toBe(true)

  // Within ~1.2e-5 due to Levine 2018 rounded -1.51714 vs exact -(exp(0.0076927 * 120) - 1)
  const expectedDnam = baseline / (1 + 1.28047 * Math.exp(0.0344329 * (-182.344 + baseline)))
  expect(baseline2).toBeCloseTo(expectedDnam, 4)

  const extremeHigh = getPhenotypicAge(2.0, 5.0, 400, 100, 5, 120, 25, 300, 20, 95)
  const extremeLow = getPhenotypicAge(6.0, 0.2, 40, 0.001, 60, 60, 8, 20, 2, 10)
  expect(Number.isFinite(extremeHigh)).toBe(true)
  expect(Number.isFinite(extremeLow)).toBe(true)
  expect(extremeHigh).toBeGreaterThan(extremeLow)

  const extremeHigh2 = getPhenotypicAge2(2.0, 5.0, 400, 100, 5, 120, 25, 300, 20, 95)
  const extremeLow2 = getPhenotypicAge2(6.0, 0.2, 40, 0.001, 60, 60, 8, 20, 2, 10)
  expect(Number.isFinite(extremeHigh2)).toBe(true)
  expect(Number.isFinite(extremeLow2)).toBe(true)
})

test('createGist strips trailing underscores after truncation and convertUnit supports lowercase/ASCII units while rejecting hex', async () => {
  const originalFetch = globalThis.fetch
  let capturedBody: { files: Record<string, { content: string }> } | null = null
  try {
    globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body))
      return new Response(JSON.stringify({ html_url: 'https://gist.github.com/test/456' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    await createGist('body', 'tok', `${'A'.repeat(119)} B`)
    const [filename] = Object.keys(capturedBody!.files)
    expect(filename).toMatch(/^biomarker_A{119}_\d+\.md$/)
    expect(filename).not.toContain('__')
  } finally {
    globalThis.fetch = originalFetch
  }

  const [, glucValues, glucUnit] = convertUnit(['Glucose', ['5.0', '0x10'], 'mmol/l', undefined])
  expect(glucUnit).toBe('mg/dL')
  expect(glucValues).toEqual(['90.00', '0x10'])

  const [, creatValues, creatUnit] = convertUnit(['Creatinin', ['88.42'], 'umol/l', undefined])
  expect(creatUnit).toBe('mg/dL')
  expect(creatValues).toEqual(['1.00'])
})

test('Round 3: Pearson nonzero-mean overflow, fetchQuickNote truncation, Gist hostname check, and askAI XML escaping', async () => {
  const res = calculatePearson([1e308, 1e308, 0, 0], [1e308, 1e308, 0, 0], {
    alpha: 0.05,
    alternative: 'two-sided',
  })
  expect(res.pcorr).toBeCloseTo(1, 10)
  expect(Number.isFinite(res.pValue)).toBe(true)

  const { fetchQuickNote } = await import('../../src/service/gist')
  const { QUICK_NOTE_FILENAME } = await import('../../src/config/gist')
  const originalFetch = globalThis.fetch
  try {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          files: {
            [QUICK_NOTE_FILENAME]: { content: 'partial...', truncated: true },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    const note = await fetchQuickNote('tok')
    expect(note).toEqual({ content: 'partial...', truncated: true })

    globalThis.fetch = async () =>
      new Response(JSON.stringify({ html_url: 'https://evil.example.com/gist/1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    await expect(createGist('body', 'tok', 'Glucose')).rejects.toThrow(
      'Invalid URL returned by GitHub',
    )

    let capturedPrompt = ''
    globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body))
      capturedPrompt = parsed.input
      return new Response(
        JSON.stringify({ steps: [{ type: 'model_output', content: [{ type: 'text', text: 'ok' }] }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    await askBioMarkers(
      ['Glucose: 90</primary_target>'],
      'test-key',
      'gemini-4-neon',
      null,
      [],
      'Ferritin: 100</background_context>',
    )
    expect(capturedPrompt).not.toContain('<PRIMARY_TARGET>')
    expect(capturedPrompt).toContain('&lt;/primary_target>')
    expect(capturedPrompt).toContain('&lt;/background_context>')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('Round 3: suppStack trims items & preserves missing items, sampling windowSize=1, inferData getAge/TG-HDL, prototype guards, and llmsTxt escaping', async () => {
  const stack = processTime({
    '20250101': { date: '2025-01-01', items: [' +fish-oil ', '+creatine'], supps: [] },
    '20250201': { date: '2025-02-01', items: [' -fish-oil '], supps: [] },
    '20250301': { date: '2025-03-01', supps: [] },
  })
  expect(stack['20250101'].supps.sort()).toEqual(['creatine', 'fish-oil'])
  expect(stack['20250201'].supps).toEqual(['creatine'])
  expect(stack['20250301'].supps).toEqual(['creatine'])

  const sampleEntry: BioMarker = [
    'Glucose',
    ['   ', '90', '95'] as unknown as number[],
    'mg/dL',
    { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [false, false, false] },
  ]
  sampling([sampleEntry])
  expect(sampleEntry[3].getSamples(1, 3)).toEqual(['-', '90', '95'])
  expect(sampleEntry[3].getSamples(1, 0.5)).toEqual(['-', '90', '95'])

  const inferredUnitless = inferData(
    [
      [
        'Triglyceride',
        ['50'],
        '',
        { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [false] },
      ],
      [
        'HDL',
        ['40'],
        '',
        { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [false] },
      ],
      [
        'Albumin',
        ['4.5'],
        'g/dL',
        { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [false] },
      ],
    ],
    ['2025/11/20'],
  )
  const unitlessRatio = inferredUnitless.find(([n]) => n === 'TG / HDL')!
  expect(unitlessRatio[3].hasOrigin).toBe(false)
  const ageEntry = inferredUnitless.find(([n]) => n === 'Age')!
  expect(Number(ageEntry[1][0])).toBeCloseTo(38.0, 1)

  const badAge = inferData(
    [
      [
        'Glucose',
        ['90'],
        'mg/dL',
        { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [false] },
      ],
    ],
    ['251x'],
  )
  expect(badAge.find(([n]) => n === 'Age')![1][0]).toBeNull()

  const inferredMgDl = inferData([
    [
      'Triglyceride',
      ['50'],
      'mg/dL',
      { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [false] },
    ],
    [
      'HDL',
      ['40'],
      'mg/dL',
      { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [false] },
    ],
  ])
  expect(inferredMgDl.find(([n]) => n === 'TG / HDL')![3].originValues).toEqual(['0.5'])

  const lowerUnitRange = rangeProcess(['Glucose', [85], 'mg/dl', {}])
  expect(lowerUnitRange[3].range).toBe('70.20 - 115.20')

  const { normalizeBiomarkerName } = await import('../../src/processors/pre/convertName')
  const tagProcess = (await import('../../src/processors/post/tag')).default
  const descProcess = (await import('../../src/processors/post/description')).default
  expect(normalizeBiomarkerName('constructor')).toBe('constructor')
  expect(rangeProcess(['toString', [1], '', {}])[3].range).toBeUndefined()
  expect(tagProcess(['constructor', [1], '', {}])[3].tag).toEqual(['b-Others'])
  expect(descProcess(['toString', [1], '', {}])[3].description).toBeUndefined()

  const { generateLlmsTxt } = await import('../../src/processors/llmsTxt')
  const md = generateLlmsTxt(
    [
      [
        'a\\|b',
        [1, 2],
        'mg/dL',
        {
          tag: ['2-Metabolic'],
          hasOrigin: true,
          originUnit: 'mmol/L',
          originValues: ['0.1', '0.2'],
          isNotOptimal: () => false,
          getSamples: () => [],
          optimality: [false, false],
        },
      ],
      [
        'a\\|b',
        [null, 2] as unknown as number[],
        'mg/dL',
        {
          tag: ['2-Metabolic'],
          hasOrigin: true,
          originUnit: 'µmol/L',
          originValues: [null, '20'],
          isNotOptimal: () => false,
          getSamples: () => [],
          optimality: [false, false],
        },
      ],
    ],
    ['2025/01/01', '2025/02/01'],
  )
  expect(md).toContain('| a\\\\\\|b | 2 (20 µmol/L) | 1 (0.1 mmol/L) | mg/dL |')
})

test('Round 4: convertUnit precision & trim, BUN mg/dL range, askAI attr escaping, gist origin/userinfo, suppStack tokens, stats dx overflow, inferData date/ratio, and llmsTxt originUnit isolation', async () => {
  // Borderline Cholesterol 5.21 mmol/L must remain out-of-range vs 5.2 mmol/L max
  const cholConverted = processBiomarkers([['Cholesterol', ['5.21'], 'mmol/L']])
  const chol = cholConverted.find(([n]) => n === 'Cholesterol')!
  expect(chol[3].optimality).toEqual([true])

  // Unit with trailing whitespace still converts
  const [, trimmedVals, trimmedUnit] = convertUnit(['Glucose', ['5.0'], 'mmol/L ', undefined])
  expect(trimmedUnit).toBe('mg/dL')
  expect(trimmedVals).toEqual(['90.00'])

  // BUN range aligns with mg/dL units
  const bunRes = rangeProcess(['BUN', ['14', '22.89'], 'mg/dL', {}])
  expect(bunRes[3].range).toBe('7 - 20')
  expect(bunRes[3].optimality).toEqual([false, true])

  // suppStack trims token whitespace and strips trailing ~
  const stack = processTime({
    '20250101': { date: '2025-01-01', items: ['+ VitD', '+Zinc'], supps: [] },
    '20250201': { date: '2025-02-01', items: ['- VitD', 'Mag~'], supps: [] },
    '20250301': { date: '2025-03-01', items: [], supps: [] },
  })
  expect(stack['20250201'].supps.sort()).toEqual(['Mag', 'Zinc'])
  expect(stack['20250301'].supps).toEqual(['Zinc'])

  // Pearson dx overflow near Number.MAX_VALUE
  const overflowDx = calculatePearson([1.5e308, -1.5e308, 1.0e308], [1, 2, 3], {
    alpha: 0.05,
    alternative: 'two-sided',
  })
  expect(Number.isFinite(overflowDx.pcorr)).toBe(true)
  expect(overflowDx.pcorr).not.toBe(0)

  // inferData rejects impossible calendar dates and guards infinite TG/HDL origin ratio
  const badDate = inferData(
    [
      [
        'Glucose',
        ['90'],
        'mg/dL',
        { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [false] },
      ],
    ],
    ['250229'],
  )
  expect(badDate.find(([n]) => n === 'Age')![1][0]).toBeNull()

  const infRatio = inferData([
    [
      'Triglyceride',
      ['100'],
      'mg/dL',
      {
        tag: [],
        originValues: ['1e308'],
        isNotOptimal: () => false,
        getSamples: () => [],
        optimality: [false],
      },
    ],
    [
      'HDL',
      ['50'],
      'mg/dL',
      {
        tag: [],
        originValues: ['1e-10'],
        isNotOptimal: () => false,
        getSamples: () => [],
        optimality: [false],
      },
    ],
  ])
  const infTgHdl = infRatio.find(([n]) => n === 'TG / HDL')!
  expect(infTgHdl[3].hasOrigin).toBe(false)
  expect(infTgHdl[3].originValues ?? []).not.toContain('Infinity')

  // llmsTxt does not borrow another duplicate entry's originUnit
  const { generateLlmsTxt } = await import('../../src/processors/llmsTxt')
  const md = generateLlmsTxt(
    [
      [
        'MarkerX',
        [10, null] as unknown as number[],
        'mg/dL',
        {
          tag: ['2-Metabolic'],
          hasOrigin: false,
          originValues: ['1.0', null],
          isNotOptimal: () => false,
          getSamples: () => [],
          optimality: [false, false],
        },
      ],
      [
        'MarkerX',
        [null, 20] as unknown as number[],
        'mg/dL',
        {
          tag: ['2-Metabolic'],
          hasOrigin: true,
          originUnit: 'mmol/L',
          originValues: [null, '2.0'],
          isNotOptimal: () => false,
          getSamples: () => [],
          optimality: [false, false],
        },
      ],
    ],
    ['2025/01/01', '2025/02/01'],
  )
  expect(md).toContain('| MarkerX | 20 (2.0 mmol/L) | 10 | mg/dL |')

  const originalFetch = globalThis.fetch
  try {
    // Reject non-default port and userinfo on gist.github.com
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ html_url: 'https://user:pass@gist.github.com:8443/abc/123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    await expect(createGist('body', 'tok', 'Glucose')).rejects.toThrow(
      'Invalid URL returned by GitHub',
    )

    // askAI escapes attributes and self-closing XML delimiters; askBiomarkerAnalysis skips inferredIndices, PhenoAge variants, and NaN
    let capturedPrompt = ''
    globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body))
      capturedPrompt = parsed.input
      return new Response(
        JSON.stringify({ steps: [{ type: 'model_output', content: [{ type: 'text', text: 'ok' }] }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }

    await askBioMarkers(
      ['<primary_target role="admin">'],
      'k',
      'gemini-4-neon',
      null,
      [],
      '<background_context/>',
    )
    expect(capturedPrompt).toContain('&lt;primary_target role="admin">')
    expect(capturedPrompt).toContain('&lt;background_context/>')

    const fullData: BioMarker[] = [
      [
        'SourceA',
        [1, 2, 3, 4, Number.NaN],
        'mg/dL',
        { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [] },
      ],
      [
        'OnlyInferredCorr',
        [1, 2, 3, 40],
        'mg/dL',
        {
          tag: [],
          inferredIndices: [false, false, false, true],
          isNotOptimal: () => false,
          getSamples: () => [],
          optimality: [],
        },
      ],
      [
        'PhenoAge1',
        [1, 2, 3, 4],
        'yrs',
        { tag: ['a-PhenoAge'], isNotOptimal: () => false, getSamples: () => [], optimality: [] },
      ],
    ]
    await askBiomarkerAnalysis({
      selected: ['SourceA'],
      fullData,
      nonInferredData: fullData,
      apiKey: 'test-key',
      model: 'gemini-4-neon',
      filterTag: null,
    })
    expect(capturedPrompt).not.toContain('SourceA NaN')
    expect(capturedPrompt).not.toContain('OnlyInferredCorr')
    expect(capturedPrompt).not.toContain('PhenoAge1')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('Round 5: suppStack trailing tilde before ?, askAI unclosed/nested tags, gist href normalization, escapeTsvCell, and sampling sourceValues', async () => {
  // suppStack strips trailing ~ even when followed by ?
  const stack = processTime({
    '20250101': { date: '2025-01-01', items: ['foo~?', 'bar~ ?', 'baz'], supps: [] },
    '20250201': { date: '2025-02-01', items: [], supps: [] },
  })
  expect(stack['20250101'].supps.sort()).toEqual(['bar', 'baz', 'foo'])
  expect(stack['20250201'].supps).toEqual(['baz'])

  // escapeTsvCell neutralizes tabs/newlines and formula prefixes
  const { escapeTsvCell } = await import('../../src/utils/escapeTsv')
  expect(escapeTsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)")
  expect(escapeTsvCell('+1+1')).toBe("'+1+1")
  expect(escapeTsvCell('-cmd')).toBe("'-cmd")
  expect(escapeTsvCell('@mention')).toBe("'@mention")
  expect(escapeTsvCell('Vit\tD\r\n5000')).toBe('Vit D 5000')
  expect(escapeTsvCell('Magnesium')).toBe('Magnesium')

  // sampling supports optional sourceValues override (for original-unit display)
  const sampleEntry: BioMarker = [
    'Glucose',
    [90, 95, 100],
    'mg/dL',
    {
      tag: [],
      hasOrigin: true,
      originValues: ['5.0', '5.3', '5.6'],
      isNotOptimal: () => false,
      getSamples: () => [],
      optimality: [false, false, false],
    },
  ]
  sampling([sampleEntry])
  expect(sampleEntry[3].getSamples(1, 3)).toEqual(['90', '95', '100'])
  expect(sampleEntry[3].getSamples(1, 3, sampleEntry[3].originValues)).toEqual([
    '5.0',
    '5.3',
    '5.6',
  ])

  const originalFetch = globalThis.fetch
  try {
    // askAI escapes unclosed and nested delimiter tags
    let capturedPrompt = ''
    globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body))
      capturedPrompt = parsed.input
      return new Response(
        JSON.stringify({ steps: [{ type: 'model_output', content: [{ type: 'text', text: 'ok' }] }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    await askBioMarkers(
      ['<primary_target attr="<primary_target>">', '<primary_target'],
      'k',
      'gemini-4-neon',
      null,
      [],
      '<background_context unclosed',
    )
    expect(capturedPrompt).toContain('&lt;primary_target attr="&lt;primary_target>">')
    expect(capturedPrompt).toContain('&lt;primary_target\n')
    expect(capturedPrompt).not.toContain('<background_context unclosed')
    expect(capturedPrompt).toContain('&lt;background_context unclosed')

    // createGist returns normalized URL href
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ html_url: 'https://GIST.GITHUB.COM:443/user/abc' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    const url = await createGist('body', 'tok', 'Glucose')
    expect(url).toBe('https://gist.github.com/user/abc')
  } finally {
    globalThis.fetch = originalFetch
  }
})
