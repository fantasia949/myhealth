import { test, expect } from '@playwright/test'
import { getFreeTestosteroneVermeulen } from '../../src/processors/enrich/vermeulen'
import inferData from '../../src/processors/enrich/inferData'
import applyTag from '../../src/processors/post/tag'
import applyDescription from '../../src/processors/post/description'
import applyRange from '../../src/processors/post/range'
import type { BioMarker } from '../../src/types/biomarker'

const makeMarker = (
  name: string,
  values: (string | null | undefined)[],
  unit: string,
): BioMarker => [
  name,
  values,
  unit,
  {
    tag: [],
    isNotOptimal: () => false,
    getSamples: () => [],
    optimality: values.map(() => false),
  },
]

test.describe('Vermeulen Free Testosterone (cFT)', () => {
  test('computes cFT in pmol/L from SI molar inputs (nmol/L, nmol/L, g/L)', () => {
    // Reference values from real draw 20260703: T=15.42 nmol/L, SHBG=38.20 nmol/L, Albumin=36.66 g/L
    const cft = getFreeTestosteroneVermeulen(15.42, 38.2, 36.66, {
      testosteroneUnit: 'nmol/L',
      shbgUnit: 'nmol/L',
      albuminUnit: 'g/L',
    })
    expect(cft).toBeCloseTo(313.3, 1)
  })

  test('computes equivalent cFT from post-convertUnit inputs (ng/dL, nmol/L, g/dL)', () => {
    // 15.42 * 28.85 = 444.867 ng/dL, 36.66 / 10 = 3.666 g/dL
    const cftFromConverted = getFreeTestosteroneVermeulen(444.867, 38.2, 3.666, {
      testosteroneUnit: 'ng/dL',
      shbgUnit: 'nmol/L',
      albuminUnit: 'g/dL',
    })
    const cftFromSI = getFreeTestosteroneVermeulen(15.42, 38.2, 36.66, {
      testosteroneUnit: 'nmol/L',
      shbgUnit: 'nmol/L',
      albuminUnit: 'g/L',
    })
    expect(cftFromConverted).toBeCloseTo(cftFromSI, 2)
  })

  test('handles classic Vermeulen reference case (T=20 nmol/L, SHBG=30 nmol/L, Albumin=43 g/L)', () => {
    // Independently verified quadratic solution: FT = 0.4538 nmol/L = 453.8 pmol/L
    const cft = getFreeTestosteroneVermeulen(20, 30, 43, {
      testosteroneUnit: 'nmol/L',
      shbgUnit: 'nmol/L',
      albuminUnit: 'g/L',
    })
    expect(cft).toBeCloseTo(453.8, 1)
  })

  test('handles SHBG = 0 (all testosterone split between free and albumin-bound)', () => {
    // When SHBG = 0: FT = T / (1 + Ka * Alb)
    // T = 20 nmol/L, Alb = 43 g/L -> Ka * Alb = 36000 * 43 / 69000 = 22.4348
    // FT = 20000 / 23.4348 = 853.43 pmol/L
    const cft = getFreeTestosteroneVermeulen(20, 0, 43, {
      testosteroneUnit: 'nmol/L',
      shbgUnit: 'nmol/L',
      albuminUnit: 'g/L',
    })
    expect(cft).toBeCloseTo(853.4, 1)
  })

  test('returns NaN for invalid, negative, or non-finite inputs', () => {
    expect(Number.isNaN(getFreeTestosteroneVermeulen(-1, 30, 43))).toBe(true)
    expect(Number.isNaN(getFreeTestosteroneVermeulen(0, 30, 43))).toBe(true)
    expect(Number.isNaN(getFreeTestosteroneVermeulen(20, -5, 43))).toBe(true)
    expect(Number.isNaN(getFreeTestosteroneVermeulen(20, 30, 0))).toBe(true)
    expect(Number.isNaN(getFreeTestosteroneVermeulen(NaN, 30, 43))).toBe(true)
    expect(Number.isNaN(getFreeTestosteroneVermeulen('abc', 30, 43))).toBe(true)
  })

  test('integrates with inferData and post-processors (tag, description, range)', () => {
    const entries: BioMarker[] = [
      makeMarker('Testosterone', ['444.87', '500.00'], 'ng/dL'),
      makeMarker('SHBG', ['38.20', null], 'nmol/L'),
      makeMarker('Albumin', ['3.67', '4.20'], 'g/dL'),
    ]

    const enriched = inferData(entries, ['260703', '261118'])
    const cft = enriched.find(([name]) => name === 'Free Testosterone - cFT')

    expect(cft).toBeDefined()
    expect(cft![2]).toBe('pmol/L')
    expect(Number(cft![1][0])).toBeCloseTo(313.2, 1)
    expect(cft![1][1]).toBeNull()
    expect(cft![3].inferred).toBe(true)

    applyTag(cft!)
    applyDescription(cft!)
    applyRange(cft!)

    expect(cft![3].tag).toContain('5-Hormone')
    expect(cft![3].description).toContain('Vermeulen')
    expect(cft![3].range).toBe('170 - 690')
    expect(cft![3].isNotOptimal('305.0')).toBe(false)
    expect(cft![3].isNotOptimal('150.0')).toBe(true)
    expect(cft![3].isNotOptimal('750.0')).toBe(true)
  })
})
