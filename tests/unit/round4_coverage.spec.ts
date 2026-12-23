import { test, expect } from '@playwright/test'
import { calculateSpearman, calculateSpearmanValue } from '../../src/processors/stats'
import { escapeTsvCell } from '../../src/utils/escapeTsv'
import { formatCoeff } from '../../src/utils/format'
import convertUnit from '../../src/processors/pre/convertUnit'
import sampling from '../../src/processors/enrich/sampling'
import inferData from '../../src/processors/enrich/inferData'
import { deterministicKMeans } from '../../src/features/analysis/kMeans'
import { createGist } from '../../src/service/gist'
import type { BioMarker } from '../../src/types/biomarker'

test('calculateSpearman slices mismatched lengths before ranking', () => {
  const x = [10, 20, 20, 40, 10, 10, 10]
  const y = [1, 2, 3, 4]
  const opts = { alpha: 0.05, alternative: 'two-sided' as const }

  const mismatchRes = calculateSpearman(x, y, opts)
  const prefixRes = calculateSpearman(x.slice(0, 4), y, opts)
  expect(mismatchRes.pcorr).toBeCloseTo(prefixRes.pcorr, 12)
  expect(mismatchRes.pValue).toBeCloseTo(prefixRes.pValue, 12)
  expect(calculateSpearmanValue(x, y)).toBeCloseTo(prefixRes.pcorr, 12)
})

test('escapeTsvCell preserves plain signed numbers while neutralizing formulas', () => {
  expect(escapeTsvCell('-0.5')).toBe('-0.5')
  expect(escapeTsvCell('+1.2')).toBe('+1.2')
  expect(escapeTsvCell('  -3.14e-2  ')).toBe('  -3.14e-2  ')
  expect(escapeTsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)")
  expect(escapeTsvCell('-cmd')).toBe("'-cmd")
  expect(escapeTsvCell('+1+1')).toBe("'+1+1")
  expect(escapeTsvCell('@mention')).toBe("'@mention")
})

test('formatCoeff normalizes negative zero to positive zero', () => {
  expect(formatCoeff(-0.0001, 3)).toBe('0.000')
  expect(formatCoeff(-0.0001, 3, { signed: true })).toBe('0.000')
  expect(formatCoeff(0.0001, 3, { signed: true })).toBe('0.000')
})

test('convertUnit treats whitespace-only strings as empty', () => {
  const [, values] = convertUnit(['Glucose', ['   ', '5.0'], 'mmol/L', undefined])
  expect(values[0]).toBeUndefined()
  expect(values[1]).toBe('90.00')
})

test('sampling windowSize=1 handles sparse holes and maxCount', () => {
  const sparse = ['10', '20']
  sparse[3] = '40'
  const entry: BioMarker = [
    'Test',
    sparse,
    'mg/dL',
    { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [] },
  ]
  sampling([entry])
  expect(entry[3].getSamples(1, 0)).toEqual(['10', '20', '-', '40'])
  expect(entry[3].getSamples(1, 2)).toEqual(['-', '40'])
})

test('inferData pads short existing arrays without sparse holes', () => {
  const shortExisting: BioMarker = [
    'TIBC',
    ['50'],
    'µmol/L',
    { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [] },
  ]
  const result = inferData(
    [
      [
        'Serum iron',
        ['15', '16', '17'],
        'µg/dL',
        { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [] },
      ],
      [
        'Tranferrin',
        ['25', '25', '25'],
        'µmol/L',
        { tag: [], isNotOptimal: () => false, getSamples: () => [], optimality: [] },
      ],
      shortExisting,
    ],
    ['2025/01/01', '2025/02/01', '2025/03/01'],
  )
  const tibc = result.find(([n]) => n === 'TIBC')!
  expect(tibc[1].length).toBe(3)
  expect(0 in tibc[1]).toBe(true)
  expect(1 in tibc[1]).toBe(true)
  expect(2 in tibc[1]).toBe(true)
})

test('deterministicKMeans handles extreme finite coordinates without Infinity overflow', () => {
  const labels = deterministicKMeans(
    [
      [1e200, 0],
      [1.01e200, 0],
      [5e200, 0],
      [5.01e200, 0],
    ],
    2,
  )
  expect(labels).toEqual([0, 0, 1, 1])
})

test('createGist transliterates Vietnamese diacritics instead of collapsing to underscores', async () => {
  const originalFetch = globalThis.fetch
  let capturedBody: { files: Record<string, { content: string }> } | null = null
  try {
    globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body))
      return new Response(JSON.stringify({ html_url: 'https://gist.github.com/test/789' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    await createGist('body', 'tok', 'Đồng, Kẽm')
    const [filename] = Object.keys(capturedBody!.files)
    expect(filename).toMatch(/^biomarker_Dong_Kem_\d+\.md$/)
  } finally {
    globalThis.fetch = originalFetch
  }
})
