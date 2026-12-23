import { test, expect } from '@playwright/test'
import { adjustPValuesBH, applyPAdjustment } from '../../src/processors/stats'

test('adjustPValuesBH matches the reference Benjamini-Hochberg example', () => {
  // Reference (R: p.adjust(p, "BH")) for p = c(0.01, 0.04, 0.03, 0.005)
  const q = adjustPValuesBH([0.01, 0.04, 0.03, 0.005])
  const expected = [0.02, 0.04, 0.04, 0.02]
  expect(q.length).toBe(4)
  for (let i = 0; i < expected.length; i++) {
    expect(q[i]).toBeCloseTo(expected[i], 12)
  }
})

test('adjustPValuesBH enforces monotonicity, caps at 1 and preserves input order', () => {
  const p = [0.9, 0.001, 0.5, 0.02, 0.02]
  const q = adjustPValuesBH(p)
  // sorted p: .001 .02 .02 .5 .9 -> raw q: .005 .05 .033.. .625 .9 -> monotone: .005 .0333 .0333 .625 .9
  expect(q[1]).toBeCloseTo(0.005, 12)
  expect(q[3]).toBeCloseTo(0.1 / 3, 12)
  expect(q[4]).toBeCloseTo(0.1 / 3, 12)
  expect(q[2]).toBeCloseTo(0.625, 12)
  expect(q[0]).toBeCloseTo(0.9, 12)
  for (let i = 0; i < q.length; i++) {
    expect(q[i]).toBeGreaterThanOrEqual(p[i])
    expect(q[i]).toBeLessThanOrEqual(1)
  }
  expect(adjustPValuesBH([0.9, 0.95])[1]).toBeLessThanOrEqual(1)
})

test('adjustPValuesBH ignores non-finite values when counting tests and keeps them as NaN', () => {
  const q = adjustPValuesBH([0.01, Number.NaN, 0.04])
  // m = 2 finite tests: q(0.04)=0.04, q(0.01)=min(0.01*2/1, 0.04)=0.02
  expect(q[0]).toBeCloseTo(0.02, 12)
  expect(Number.isNaN(q[1])).toBe(true)
  expect(q[2]).toBeCloseTo(0.04, 12)
  expect(adjustPValuesBH([]).length).toBe(0)
})

test('applyPAdjustment returns raw p-values for "none" and BH q-values for "fdr"', () => {
  const p = [0.01, 0.04, 0.03, 0.005]
  expect(Array.from(applyPAdjustment(p, 'none'))).toEqual(p)
  expect(Array.from(applyPAdjustment(p, 'fdr'))).toEqual(Array.from(adjustPValuesBH(p)))
})
