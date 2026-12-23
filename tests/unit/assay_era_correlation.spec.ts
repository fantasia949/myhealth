import { test, expect } from '@playwright/test'
import {
  CBC_CHANGE_DATE,
  CBC_EPOCH_V1_ID,
  CBC_EPOCH_V2_ID,
  getEpochForDate,
  getReferenceRangeForDate,
  isCbcEpochBiomarker,
  isIncompatibleRawScale,
} from '../../src/config/assayEpochs'
import {
  centerWithinEra,
  computePctRI,
  normalizeSeriesPctRI,
  standardizeRanksWithinEra,
} from '../../src/processors/normalization'
import {
  computeEraAwarePairCorrelation,
  computeEraAwarePairwiseMatrix,
} from '../../src/processors/eraCorrelation'
import applyRange from '../../src/processors/post/range'
import type { Entry } from '../../src/types/biomarker'

test.describe('CBC assay epoch mapping & effective-dated reference ranges', () => {
  const expectedRanges: Array<{
    name: string
    v1: readonly [number, number]
    v2: readonly [number, number]
    incompatible?: boolean
  }> = [
    { name: 'RDW-CV', v1: [10, 16.5], v2: [11.5, 14.5] },
    { name: 'RDW-SD', v1: [35, 56], v2: [39.9, 52.2] },
    { name: 'MCV', v1: [85, 95], v2: [80, 100] },
    { name: 'PLT', v1: [150, 450], v2: [150, 450] },
    { name: 'MPV', v1: [4, 11], v2: [7, 12] },
    { name: 'P-LCR', v1: [20, 58], v2: [19.7, 42.4] },
    { name: 'PDW', v1: [15.5, 18.9], v2: [9.8, 15.2], incompatible: true },
    { name: 'PCT', v1: [0.1, 1.0], v2: [0.19, 0.36] },
  ]

  test('maps 2025-11-20 to cbc_v1 and 2025-12-28 to cbc_v2 for all 8 verified biomarkers', () => {
    expect(CBC_CHANGE_DATE).toBe('2025-12-28')

    for (const item of expectedRanges) {
      expect(isCbcEpochBiomarker(item.name)).toBe(true)
      expect(getEpochForDate(item.name, '2025-11-20')).toBe(CBC_EPOCH_V1_ID)
      expect(getEpochForDate(item.name, '2025/12/27')).toBe(CBC_EPOCH_V1_ID)
      expect(getEpochForDate(item.name, '2025-12-28')).toBe(CBC_EPOCH_V2_ID)
      expect(getEpochForDate(item.name, '2026/11/18')).toBe(CBC_EPOCH_V2_ID)

      const r1 = getReferenceRangeForDate(item.name, '2025-11-20')
      const r2 = getReferenceRangeForDate(item.name, '2025-12-28')
      expect(r1).toMatchObject({
        epochId: CBC_EPOCH_V1_ID,
        min: item.v1[0],
        max: item.v1[1],
        verified: true,
      })
      expect(r2).toMatchObject({
        epochId: CBC_EPOCH_V2_ID,
        min: item.v2[0],
        max: item.v2[1],
        verified: true,
      })
      expect(isIncompatibleRawScale(item.name)).toBe(Boolean(item.incompatible))
    }

    // Unverified CBC markers keep epoch membership without verified flag
    expect(isCbcEpochBiomarker('RBC')).toBe(true)
    expect(getReferenceRangeForDate('RBC', '2025-12-28', [4.4, 4.9])?.verified).toBe(false)

    // Non-CBC markers remain unaffected
    expect(isCbcEpochBiomarker('Glucose')).toBe(false)
    expect(isCbcEpochBiomarker('CRP-hs')).toBe(false)
    expect(getEpochForDate('Glucose', '2025-12-28')).toBeUndefined()
  })

  test('applyRange evaluates optimality against each draw date era for verified CBC biomarkers', () => {
    const entry: Entry = ['PDW', ['16.5', '16.5'], '%', {}]
    const result = applyRange(entry, false, ['2025/11/20', '2025/12/28'])
    // 16.5 is inside cbc_v1 [15.5, 18.9] -> optimal (false),
    // but above cbc_v2 [9.8, 15.2] -> out of range (true)
    expect(result[3]?.optimality).toEqual([false, true])
    expect(result[3]?.range).toBe('9.8 - 15.2')
    expect(result[3]?.referenceRangeVerified).toBe(true)
    expect(result[3]?.incompatibleRawScale).toBe(true)
  })
})

test.describe('Normalization layer (%RI and within-era standardization)', () => {
  test('computePctRI handles in-range and out-of-range values accurately', () => {
    const pctPctRI = computePctRI(0.15, 0.19, 0.36)
    expect(pctPctRI).toBeCloseTo(-23.5294, 3)
    expect(Number(pctPctRI.toFixed(1))).toBe(-23.5)

    const rdwSdPctRI = computePctRI(45.9, 39.9, 52.2)
    expect(rdwSdPctRI).toBeCloseTo(48.7805, 3)
    expect(Number(rdwSdPctRI.toFixed(1))).toBe(48.8)

    expect(Number.isNaN(computePctRI(10, 10, 10))).toBe(true)
  })

  test('normalizeSeriesPctRI selects the era-specific reference interval per date', () => {
    const values = ['0.13', '0.15']
    const dates = ['2025-11-20', '2025-12-28']
    const normalized = normalizeSeriesPctRI('PCT', values, dates)
    // 0.13 in [0.1, 1.0] -> (0.03/0.9)*100 = 3.333%
    expect(normalized[0]!).toBeCloseTo(3.3333, 3)
    // 0.15 in [0.19, 0.36] -> (-0.04/0.17)*100 = -23.529%
    expect(normalized[1]!).toBeCloseTo(-23.5294, 3)
  })

  test('centerWithinEra and standardizeRanksWithinEra remove between-era mean shifts', () => {
    const values = [10, 11, 12, 13, 14, 15, 100, 110, 120, 130, 140, 150]
    const epochs = [
      'cbc_v1',
      'cbc_v1',
      'cbc_v1',
      'cbc_v1',
      'cbc_v1',
      'cbc_v1',
      'cbc_v2',
      'cbc_v2',
      'cbc_v2',
      'cbc_v2',
      'cbc_v2',
      'cbc_v2',
    ]

    const centered = centerWithinEra(values, epochs, 'mean')
    const meanV1 =
      (centered[0] + centered[1] + centered[2] + centered[3] + centered[4] + centered[5]) / 6
    const meanV2 =
      (centered[6] + centered[7] + centered[8] + centered[9] + centered[10] + centered[11]) / 6
    expect(meanV1).toBeCloseTo(0, 10)
    expect(meanV2).toBeCloseTo(0, 10)

    const rankZ = standardizeRanksWithinEra(values, epochs)
    // Both eras have identical monotonic order, so z-scores match across eras
    for (let i = 0; i < 6; i++) {
      expect(rankZ[i]).toBeCloseTo(rankZ[i + 6], 10)
    }
  })
})

test.describe('Era-aware correlation engine', () => {
  test('blocks raw pooled correlation for PDW (incompatibleRawScale: true) across CBC eras', () => {
    const dates = [
      '2025-01-01',
      '2025-02-01',
      '2025-03-01',
      '2025-04-01',
      '2025-05-01',
      '2025-06-01',
      '2025-12-28',
      '2026-01-29',
      '2026-03-05',
      '2026-04-11',
      '2026-06-02',
      '2026-07-03',
    ]
    const pdwVals = [18.1, 18.4, 18.2, 18.8, 18.5, 18.9, 16.5, 16.6, 16.7, 16.4, 16.8, 16.6]
    const otherVals = [11.2, 11.4, 11.3, 11.5, 11.4, 11.6, 13.4, 13.5, 13.6, 13.3, 13.7, 13.5]

    const result = computeEraAwarePairCorrelation('RDW-CV', otherVals, 'PDW', pdwVals, dates, {
      method: 'spearman',
      minSamples: 6,
    })

    expect(result).not.toBeNull()
    expect(result!.isMultiEra).toBe(true)
    expect(result!.rawScaleBlocked).toBe(true)
    expect(result!.rawPooled).toBeNull()
    expect(result!.adjusted).not.toBeNull()
    expect(result!.strata.length).toBe(2)
  })

  test('eliminates Simpson paradox step-shift confounding (r_adj ≈ 0)', () => {
    // Within each era (n=8), X and Y have exact zero Spearman rank correlation (sum d^2 = 84),
    // while both jump sharply upward at 2025-12-28 -> strong spurious raw pooled correlation.
    const dates8 = [
      '2024-01-01',
      '2024-02-01',
      '2024-03-01',
      '2024-04-01',
      '2024-05-01',
      '2024-06-01',
      '2024-07-01',
      '2024-08-01',
      '2025-12-28',
      '2026-01-29',
      '2026-03-05',
      '2026-04-11',
      '2026-06-02',
      '2026-07-03',
      '2026-08-29',
      '2026-11-18',
    ]
    const xExact = [1, 2, 3, 4, 5, 6, 7, 8, 101, 102, 103, 104, 105, 106, 107, 108]
    const yExact = [6, 2, 8, 1, 5, 3, 7, 4, 106, 102, 108, 101, 105, 103, 107, 104]

    const result = computeEraAwarePairCorrelation('RDW-CV', xExact, 'Weight', yExact, dates8, {
      method: 'spearman',
      minSamples: 6,
    })

    expect(result).not.toBeNull()
    expect(result!.rawPooled).not.toBeNull()
    expect(Math.abs(result!.rawPooled!.r)).toBeGreaterThan(0.7)
    expect(result!.adjusted).not.toBeNull()
    expect(Math.abs(result!.adjusted!.r)).toBeLessThan(0.05)
    expect(result!.confoundedByEraShift).toBe(true)
    expect(result!.timeTrendConfounded).toBe(false)
    expect(result!.strata.every((s) => s.timeTrendConfounded === false)).toBe(true)
    expect(result!.pooledTimeTrendConfounded).toBe(true)
  })

  test('computes Benjamini-Hochberg FDR q-values across pairwise matrix', () => {
    const dates = [
      '2025-01-01',
      '2025-02-01',
      '2025-03-01',
      '2025-04-01',
      '2025-05-01',
      '2025-06-01',
      '2025-07-01',
      '2025-08-01',
    ]
    const items = [
      { name: 'Glucose', values: [1, 2, 3, 4, 5, 6, 7, 8] },
      { name: 'Insulin', values: [2, 4, 6, 8, 10, 12, 14, 16] },
      { name: 'Noise', values: [6, 2, 8, 1, 5, 3, 7, 4] },
    ]

    const results = computeEraAwarePairwiseMatrix(items, dates, {
      method: 'spearman',
      minSamples: 6,
    })

    expect(results.length).toBe(3)
    for (const r of results) {
      expect(r.qValue).toBeGreaterThanOrEqual(r.adjusted.pValue)
      expect(r.qValue).toBeLessThanOrEqual(1)
    }
    const perfect = results.find((r) => r.a === 'Glucose' && r.b === 'Insulin')
    expect(perfect).toBeDefined()
    expect(perfect!.adjusted.r).toBeCloseTo(1, 10)
    expect(perfect!.qValue).toBe(0)
  })
})
