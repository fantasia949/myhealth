import { test, expect } from '@playwright/test'
import { generateLlmsTxt } from '../../src/processors/llmsTxt'
import type { BioMarker } from '../../src/types/biomarker'

const noopSamples = () => []
const neverNotOptimal = () => false

function makeBiomarker(
  name: string,
  values: (string | number | null | undefined)[],
  unit: string,
  overrides: Partial<BioMarker[3]> = {},
): BioMarker {
  return [
    name,
    values as unknown as number[],
    unit,
    {
      tag: ['b-Others'],
      isNotOptimal: neverNotOptimal,
      getSamples: noopSamples,
      optimality: values.map(() => false),
      ...overrides,
    },
  ]
}

test('excludes inferred biomarkers and formats latest + previous values accurately', () => {
  const dates = ['2025/01/10', '2025/06/15', '2026/01/20', '2026/11/18']

  const biomarkers: BioMarker[] = [
    makeBiomarker('Glucose', ['85.00', '82.00', '81.90', '79.20'], 'mg/L', {
      tag: ['2-Metabolic', 'a-PhenoAge'],
      sortTag: '2-Metabolic',
      range: '70.20 - 115.20',
      hasOrigin: true,
      originUnit: 'mmol/L',
      originValues: ['4.72', '4.56', '4.55', '4.40'],
      optimality: [false, false, false, false],
    }),
    makeBiomarker('PLT', ['160.00', '145.00', '130.00', '123.00'], 'G/L', {
      tag: ['7-Platelet'],
      sortTag: '7-Platelet',
      range: '150 - 350',
      optimality: [false, true, true, true],
    }),
    makeBiomarker('PhenoAge1', ['30.1', '29.8', '29.5', '29.0'], '', {
      tag: ['a-PhenoAge'],
      sortTag: '',
      inferred: true,
    }),
    makeBiomarker('HOMA-IR', ['1.2', '1.1', '1.0', '0.9'], '', {
      tag: ['2-Metabolic'],
      sortTag: '2-Metabolic',
      inferred: true,
    }),
    // Duplicate biomarker name split across non-overlapping dates (like Cortisol)
    makeBiomarker('Cortisol', ['355.00', undefined, undefined, undefined], 'nmol/L', {
      tag: ['5-Hormone'],
      sortTag: '5-Hormone',
      range: '140 - 690',
      optimality: [false, false, false, false],
    }),
    makeBiomarker('Cortisol', [undefined, '316.00', '290.00', undefined], 'nmol/L', {
      tag: ['5-Hormone'],
      sortTag: '5-Hormone',
      range: '140 - 690',
      optimality: [false, false, false, false],
    }),
    // Empty biomarker with zero recorded values
    makeBiomarker('EmptyMarker', [undefined, null, '', undefined], ''),
  ]

  const concise = generateLlmsTxt(biomarkers, dates, {
    maxPreviousValues: 2,
    fullHistoryPath: '/llms-full.txt',
  })

  // Header & overview
  expect(concise).toContain('# MyHealth')
  expect(concise).toContain('**Latest blood draw date**: 2026-11-18')
  expect(concise).toContain('**Measured biomarkers**: 3 total (2 measured on 2026-11-18)')
  expect(concise).toContain('**Excluded inferred biomarkers (2)**: HOMA-IR, PhenoAge1')
  expect(concise).toContain('[Complete Biomarker History](/llms-full.txt)')

  // Out-of-range highlight includes PLT
  expect(concise).toContain('### From Latest Draw (2026-11-18)')
  expect(concise).toContain(
    '**PLT** (Platelet): 123.00 G/L — range: 150 - 350, prev: 130.00 G/L on 2026-01-20',
  )

  // Glucose row includes original unit value, delta, and truncated previous values
  expect(concise).toContain(
    '| Glucose | 79.20 (4.40 mmol/L) | 2026-11-18 | mg/L | 70.20 - 115.20 | Optimal | -2.70 (-3.3%) | 2026-01-20: 81.90, 2025-06-15: 82.00 (+1 older) |',
  )

  // Cortisol merged into a single row with all 3 dates
  const cortisolRows = concise.split('\n').filter((line) => line.startsWith('| Cortisol |'))
  expect(cortisolRows).toHaveLength(1)
  expect(cortisolRows[0]).toContain(
    '| Cortisol | 290.00 | 2026-01-20 | nmol/L | 140 - 690 | Optimal | -26.00 (-8.2%) | 2025-06-15: 316.00, 2025-01-10: 355.00 |',
  )

  // Inferred and empty biomarkers are absent from tables
  expect(concise).not.toContain('| PhenoAge1 |')
  expect(concise).not.toContain('| HOMA-IR |')
  expect(concise).not.toContain('EmptyMarker')

  // Full history mode shows all previous values without truncation or /llms-full.txt pointer
  const full = generateLlmsTxt(biomarkers, dates)
  expect(full).toContain('2026-01-20: 81.90, 2025-06-15: 82.00, 2025-01-10: 85.00 |')
  expect(full).not.toContain('older)')
  expect(full).not.toContain('/llms-full.txt')
})
