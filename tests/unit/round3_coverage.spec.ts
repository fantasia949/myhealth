import { test, expect } from '@playwright/test'
import { escapeTsvCell } from '../../src/utils/escapeTsv'
import { formatPValue, parseRangeString } from '../../src/utils/format'
import { createTimeoutController } from '../../src/utils/fetchTimeout'
import { parseGistFilename } from '../../src/utils/gistFilename'
import { calculateSpearman, calculateSpearmanValue } from '../../src/processors/stats'
import { deterministicKMeans } from '../../src/features/analysis/kMeans'
import enrichTime from '../../src/processors/enrich/suppStack'

test('escapeTsvCell neutralizes leading tabs/newlines/spaces before formula characters', () => {
  expect(escapeTsvCell('\t=SUM(A1:A2)')).toBe("' =SUM(A1:A2)")
  expect(escapeTsvCell('\r\n+CMD')).toBe("' +CMD")
  expect(escapeTsvCell('  -1+2')).toBe("'  -1+2")
  expect(escapeTsvCell('@foo')).toBe("'@foo")
  expect(escapeTsvCell('Glucose')).toBe('Glucose')
})

test('formatPValue rejects values > 1 and invalid digits safely', () => {
  expect(formatPValue(1.5)).toBe('N/A')
  expect(formatPValue(-0.01)).toBe('N/A')
  expect(formatPValue(NaN)).toBe('N/A')
  expect(formatPValue(0.00001, 4)).toBe('< 0.0001')
  expect(formatPValue(0.025, 4)).toBe('0.0250')
})

test('parseRangeString trims, requires finite numbers, and rejects trailing junk', () => {
  expect(parseRangeString('  >= 5  ')).toEqual({ min: 5, max: undefined })
  expect(parseRangeString('10 - 20')).toEqual({ min: 10, max: 20 })
  expect(parseRangeString('10 - 20 mg/dL')).toEqual({ min: 10, max: undefined })
  expect(parseRangeString('<=100abc')).toEqual({ min: undefined, max: undefined })
  expect(parseRangeString('>=1e309')).toEqual({ min: undefined, max: undefined })
})

test('createTimeoutController short-circuits pre-aborted signals without timing out', () => {
  const preAborted = new AbortController()
  preAborted.abort()
  const timeout = createTimeoutController(preAborted.signal, 5)
  expect(timeout.signal.aborted).toBe(true)
  expect(timeout.isTimedOut()).toBe(false)
  timeout.cleanup()
})

test('parseGistFilename uses UTC midnight for 8-digit dates', () => {
  const parsed = parseGistFilename('biomarker_Glucose_20251201.md')
  expect(parsed).not.toBeNull()
  expect(parsed!.timestamp).toBe(Date.UTC(2025, 11, 1))
})

test('calculateSpearmanValue matches calculateSpearman pcorr', () => {
  const x = [10, 20, 15, 40, 50, 35]
  const y = [1, 3, 2, 5, 6, 4]
  const expected = calculateSpearman(x, y, { alpha: 0.05, alternative: 'two-sided' }).pcorr
  expect(calculateSpearmanValue(x, y)).toBeCloseTo(expected, 12)
})

test('deterministicKMeans handles non-finite coordinates without NaN', () => {
  expect(
    deterministicKMeans(
      [
        [1, 2],
        [NaN, 3],
        [4, Infinity],
      ],
      2,
    ),
  ).toEqual([0, 0, 0])
})

test('suppStack strips interior tildes consistently', () => {
  const result = enrichTime({
    '2025/01/01': { date: '2025/01/01', items: ['mag~nesium'], supps: [] },
    '2025/02/01': { date: '2025/02/01', items: [], supps: [] },
  })
  expect(result['2025/01/01'].supps).toEqual(['magnesium'])
  expect(result['2025/02/01'].supps).toEqual([])
})
