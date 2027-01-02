import { test, expect } from '@playwright/test'
import { parseGistFilename } from '../../src/utils/gistFilename'
import {
  formatCoeff,
  formatPValue,
  parseRangeString,
  selectTopK,
  stripTagPrefix,
} from '../../src/utils/format'
import { getErrorMessage, isAbortError } from '../../src/utils/error'
import { createTimeoutController } from '../../src/utils/fetchTimeout'
import { createValidatedStorage } from '../../src/utils/validatedStorage'
import { fetchQuickNote, getGistFiles, saveQuickNote } from '../../src/service/gist'
import { deterministicKMeans } from '../../src/features/analysis/kMeans'
import {
  extractPairedFromParsed,
  extractPairedValues,
  filterCorrelationEligible,
  parseBiomarkerNumericSeries,
} from '../../src/processors/correlationHelpers'
import {
  buildSupplementChangeMap,
  formatSupplementChangesTooltip,
  groupSupplementChanges,
} from '../../src/config/echarts'
import type { BioMarker } from '../../src/types/biomarker'

const makeMarker = (
  name: string,
  values: (string | number | null | undefined)[],
  inferredIndices?: boolean[],
): BioMarker => [
  name,
  values,
  'mg/dL',
  {
    tag: ['2-Metabolic'],
    inferredIndices,
    isNotOptimal: () => false,
    getSamples: () => [],
    optimality: values.map(() => false),
  },
]

test.describe('parseGistFilename', () => {
  test('parses valid 8-digit YYYYMMDD filenames', () => {
    const parsed = parseGistFilename('biomarker_Glucose_HbA1c_20261118.md')
    expect(parsed).not.toBeNull()
    expect(parsed!.keys).toBe('Glucose, HbA1c')
    expect(parsed!.dateStr).toBe('2026-11-18')
    expect(Number.isFinite(parsed!.timestamp)).toBe(true)
  })

  test('parses valid 10-digit epoch seconds and 13-digit epoch ms filenames', () => {
    const sec = parseGistFilename('biomarker_Glucose_1700000000.md')
    expect(sec).not.toBeNull()
    expect(sec!.timestamp).toBe(1700000000 * 1000)

    const ms = parseGistFilename('Glucose_1700000000000.md')
    expect(ms).not.toBeNull()
    expect(ms!.timestamp).toBe(1700000000000)
    expect(ms!.keys).toBe('Glucose')
  })

  test('parses bare biomarker_<timestamp>.md filenames', () => {
    const parsed = parseGistFilename('biomarker_20261118.md')
    expect(parsed).not.toBeNull()
    expect(parsed!.keys).toBe('Biomarker Analysis')
    expect(parsed!.dateStr).toBe('2026-11-18')
  })

  test('rejects invalid calendar dates and unparseable filenames', () => {
    expect(parseGistFilename('biomarker_Glucose_20260230.md')).toBeNull()
    expect(parseGistFilename('biomarker_Glucose_20261301.md')).toBeNull()
    expect(parseGistFilename('notes.txt')).toBeNull()
    expect(parseGistFilename('biomarker_Glucose_1234.md')).toBeNull()
  })
})

test.describe('deterministicKMeans', () => {
  test('returns deterministic labels ordered by cluster mean X then Y', () => {
    const points: [number, number][] = [
      [100, 90],
      [98, 92],
      [10, 12],
      [12, 8],
      [50, 50],
      [52, 48],
    ]
    const first = deterministicKMeans(points, 3)
    const second = deterministicKMeans(points, 3)
    expect(first).toEqual(second)
    // Lowest X cluster (indices 2,3) -> 0, middle (4,5) -> 1, highest (0,1) -> 2
    expect(first).toEqual([2, 2, 0, 0, 1, 1])
  })

  test('clamps k and handles duplicate points without NaN or empty clusters', () => {
    const pts: [number, number][] = [
      [5, 5],
      [5, 5],
      [5, 5],
    ]
    expect(deterministicKMeans(pts, 5)).toEqual([0, 0, 0])
    expect(deterministicKMeans(pts, 0)).toEqual([0, 0, 0])
    expect(deterministicKMeans([[1, 2]], 3)).toEqual([0])

    const twoClusters: [number, number][] = [
      [0, 0],
      [0, 0],
      [100, 100],
    ]
    const res = deterministicKMeans(twoClusters, 3)
    expect(res).toEqual([0, 0, 1])
  })
})

test.describe('correlationHelpers', () => {
  test('filterCorrelationEligible deduplicates names and excludes configured markers', () => {
    const data: BioMarker[] = [
      makeMarker('Glucose', [90, 95, 100, 92]),
      makeMarker('Glucose', [91, 96, 101, 93]),
      makeMarker('Age', [30, 31, 32, 33]),
      makeMarker('HbA1c', [5.1, 5.2, 5.0, 5.1]),
    ]
    const eligible = filterCorrelationEligible(data)
    expect(eligible.map((d) => d[0])).toEqual(['Glucose', 'HbA1c'])
  })

  test('parseBiomarkerNumericSeries and paired extraction skip inferred and non-finite entries', () => {
    const a = makeMarker('A', ['10', '20', 'bad', 40, 50], [false, true, false, false, false])
    const b = makeMarker('B', [1, 2, 3, 4, null], [false, false, false, false, false])

    const parsedA = parseBiomarkerNumericSeries(a)
    const parsedB = parseBiomarkerNumericSeries(b)
    expect(Array.from(parsedA.validMask)).toEqual([1, 0, 0, 1, 1])
    expect(parsedA.values[0]).toBe(10)
    expect(parsedA.values[3]).toBe(40)

    const x1 = new Float64Array(5)
    const y1 = new Float64Array(5)
    const n1 = extractPairedValues(a, b, x1, y1)
    expect(n1).toBe(2)
    expect(Array.from(x1.subarray(0, n1))).toEqual([10, 40])
    expect(Array.from(y1.subarray(0, n1))).toEqual([1, 4])

    const x2 = new Float64Array(5)
    const y2 = new Float64Array(5)
    const n2 = extractPairedFromParsed(parsedA, parsedB, x2, y2)
    expect(n2).toBe(2)
    expect(Array.from(x2.subarray(0, n2))).toEqual([10, 40])
    expect(Array.from(y2.subarray(0, n2))).toEqual([1, 4])

    const nRange = extractPairedValues(a, b, x1, y1, 1, 4)
    expect(nRange).toBe(1)
    expect(Array.from(x1.subarray(0, nRange))).toEqual([40])

    const nParsedRange = extractPairedFromParsed(parsedA, parsedB, x2, y2, 1, 4)
    expect(nParsedRange).toBe(1)
    expect(Array.from(x2.subarray(0, nParsedRange))).toEqual([40])
    expect(Array.from(y2.subarray(0, nParsedRange))).toEqual([4])

    const nParsedEarly = extractPairedFromParsed(parsedA, parsedB, x2, y2, 0, 2)
    expect(nParsedEarly).toBe(1)
    expect(Array.from(x2.subarray(0, nParsedEarly))).toEqual([10])

    const nParsedInverted = extractPairedFromParsed(parsedA, parsedB, x2, y2, 3, 1)
    expect(nParsedInverted).toBe(0)

    const nParsedClamped = extractPairedFromParsed(parsedA, parsedB, x2, y2, -5, 99)
    expect(nParsedClamped).toBe(2)
    expect(Array.from(x2.subarray(0, nParsedClamped))).toEqual([10, 40])
  })
})

test.describe('format and error helpers', () => {
  test('formatPValue, formatCoeff, and stripTagPrefix format edge cases cleanly', () => {
    expect(formatPValue(0.00001)).toBe('< 0.0001')
    expect(formatPValue(0.04231)).toBe('0.0423')
    expect(formatPValue(0.005, 2)).toBe('< 0.01')
    expect(formatPValue(NaN)).toBe('N/A')
    expect(formatPValue(null)).toBe('N/A')

    expect(formatCoeff(0.8123, 3, { signed: true })).toBe('+0.812')
    expect(formatCoeff(-0.5, 2, { signed: true })).toBe('-0.50')
    expect(formatCoeff(0, 3, { signed: true })).toBe('0.000')
    expect(formatCoeff(undefined)).toBe('N/A')

    expect(stripTagPrefix('2-Metabolic')).toBe('Metabolic')
    expect(stripTagPrefix('Inflammation')).toBe('Inflammation')
  })

  test('getErrorMessage and isAbortError handle Error instances and DOMException-like objects', () => {
    expect(getErrorMessage(new Error('Boom'), 'fallback')).toBe('Boom')
    expect(getErrorMessage({ message: 'Obj err' }, 'fallback')).toBe('Obj err')
    expect(getErrorMessage('', 'fallback')).toBe('fallback')
    expect(getErrorMessage(null, 'fallback')).toBe('fallback')

    const abortErr = new Error('aborted')
    abortErr.name = 'AbortError'
    expect(isAbortError(abortErr)).toBe(true)
    expect(isAbortError({ name: 'AbortError' })).toBe(true)
    expect(isAbortError(new Error('other'))).toBe(false)
    expect(isAbortError(null)).toBe(false)
  })

  test('formatPValue rejects negative p-values and parseRangeString / selectTopK handle edges', () => {
    expect(formatPValue(-0.01)).toBe('N/A')
    expect(formatPValue(0)).toBe('< 0.0001')

    expect(parseRangeString('10 - 20')).toEqual({ min: 10, max: 20 })
    expect(parseRangeString('>= 5.5')).toEqual({ min: 5.5, max: undefined })
    expect(parseRangeString('<=100')).toEqual({ min: undefined, max: 100 })
    expect(parseRangeString('> 0')).toEqual({ min: 0, max: undefined })
    expect(parseRangeString('< 1.5')).toEqual({ min: undefined, max: 1.5 })
    expect(parseRangeString(undefined)).toEqual({ min: undefined, max: undefined })
    expect(parseRangeString('invalid')).toEqual({ min: undefined, max: undefined })

    const items = [
      { id: 'a', score: 0.2 },
      { id: 'b', score: -0.9 },
      { id: 'c', score: Number.NaN },
      { id: 'd', score: 0.5 },
      { id: 'e', score: 0.7 },
    ]
    expect(selectTopK(items, 2, (x) => Math.abs(x.score)).map((x) => x.id)).toEqual(['b', 'e'])
    expect(selectTopK(items, 0, (x) => Math.abs(x.score))).toEqual([])
    expect(selectTopK([], 3, (x: { score: number }) => x.score)).toEqual([])
  })
})

test.describe('deterministicKMeans edge cases', () => {
  test('handles empty array, NaN k, and empty-cluster re-seeding cleanly', () => {
    expect(deterministicKMeans([], 3)).toEqual([])
    expect(
      deterministicKMeans(
        [
          [1, 2],
          [3, 4],
        ],
        Number.NaN,
      ),
    ).toEqual([0, 0])
    const res = deterministicKMeans(
      [
        [0, 0],
        [0.1, 0],
        [10, 10],
        [10, 10],
        [100, 100],
      ],
      3,
    )
    expect(new Set(res).size).toBe(3)
    expect(res).toEqual([0, 0, 1, 1, 2])
  })
})

test.describe('createTimeoutController and validatedStorage', () => {
  test('createTimeoutController aborts on timeout, mirrors caller abort, and cleans up', async () => {
    const timed = createTimeoutController(undefined, 15)
    expect(timed.isTimedOut()).toBe(false)
    await new Promise<void>((resolve) => {
      timed.signal.addEventListener('abort', () => resolve(), { once: true })
    })
    expect(timed.signal.aborted).toBe(true)
    expect(timed.isTimedOut()).toBe(true)
    timed.cleanup()

    const caller = new AbortController()
    const linked = createTimeoutController(caller.signal, 1000)
    expect(linked.signal.aborted).toBe(false)
    caller.abort()
    expect(linked.signal.aborted).toBe(true)
    expect(linked.isTimedOut()).toBe(false)
    linked.cleanup()
  })

  test('createValidatedStorage sanitizes invalid values and falls back on corrupted JSON', () => {
    const map = new Map<string, string>()
    const originalWindow = (globalThis as { window?: unknown }).window
    const mockStorage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v)
      },
      removeItem: (k: string) => {
        map.delete(k)
      },
      clear: () => map.clear(),
    }
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { localStorage: mockStorage },
    })
    try {
      const storage = createValidatedStorage<'a' | 'b'>((v) => (v === 'a' || v === 'b' ? v : 'a'))
      map.set('k', JSON.stringify('invalid'))
      expect(storage.getItem('k', 'a')).toBe('a')
      map.set('k', '{broken')
      expect(storage.getItem('k', 'b')).toBe('b')
      storage.setItem('k', 'b')
      expect(storage.getItem('k', 'a')).toBe('b')
    } finally {
      if (originalWindow === undefined) {
        delete (globalThis as { window?: unknown }).window
      } else {
        Object.defineProperty(globalThis, 'window', {
          configurable: true,
          value: originalWindow,
        })
      }
    }
  })
})

test.describe('gist service guards', () => {
  test('rejects JSON array payloads and saves quick notes with PATCH', async () => {
    const originalFetch = globalThis.fetch
    const calls: Array<{ method: string; url: string }> = []
    try {
      globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
        calls.push({ method: init?.method ?? 'GET', url: String(url) })
        if (init?.method === 'PATCH') {
          return new Response(JSON.stringify({ id: 'ok' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        }
        return new Response(JSON.stringify(['not', 'an', 'object']), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }) as typeof fetch

      await expect(getGistFiles('tok')).rejects.toThrow()
      await expect(fetchQuickNote('tok')).rejects.toThrow()
      await expect(saveQuickNote('hello world', 'tok')).resolves.toBeUndefined()
      expect(calls.some((c) => c.method === 'PATCH')).toBe(true)
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})

test.describe('supplement tooltip helpers', () => {
  test('groups changes by prefix and escapes supplement change HTML cleanly', () => {
    const groups = groupSupplementChanges(
      '++magnesium, +creatine, --digest-enzyme, -ginkgo, ~cardio, ~-coffee, <script>',
    )
    expect(groups.map((g) => [g.label, g.items])).toEqual([
      ['Added', ['creatine']],
      ['Increased', ['magnesium']],
      ['Removed', ['ginkgo']],
      ['Decreased', ['digest-enzyme']],
      ['Added before test', ['cardio', '-coffee']],
      ['Other', ['<script>']],
    ])

    const map = buildSupplementChangeMap([
      { xAxis: '2025/10/15', name: '+creatine, -ginkgo, ++vitamin-c' },
      { xAxis: '2025/10/15', name: '--zinc, ~cardio, <script>' },
      { xAxis: '', name: 'ignored' },
    ])
    expect(map.get('2025/10/15')).toBe('+creatine, -ginkgo, ++vitamin-c, --zinc, ~cardio, <script>')
    expect(map.has('')).toBe(false)

    const html = formatSupplementChangesTooltip('2025/10/15', map)
    expect(html).toContain('Supplement changes')
    expect(html).toContain('Added:')
    expect(html).toContain('creatine')
    expect(html).toContain('Increased:')
    expect(html).toContain('vitamin-c')
    expect(html).toContain('Removed:')
    expect(html).toContain('ginkgo')
    expect(html).toContain('Decreased:')
    expect(html).toContain('zinc')
    expect(html).toContain('Added before test:')
    expect(html).toContain('cardio')
    expect(html).toContain('Other:')
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toContain('<script>')
    expect(formatSupplementChangesTooltip('2025/01/01', map)).toBe('')
  })
})
