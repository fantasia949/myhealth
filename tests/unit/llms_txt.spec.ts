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

test('outputs only latest and previous draw columns with requested exclusions', () => {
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
    makeBiomarker('Lipoprotein - APO-B', ['100.00', '76.49', undefined, '69.03'], 'mg/dl', {
      tag: ['4-Lipid'],
      sortTag: '4-Lipid',
      range: '0 - 90',
    }),
    // Non-inferred Pheno age present on latest draw must still be excluded
    makeBiomarker('Pheno age', ['22.0', '21.5', '21.0', '20.5'], '', {
      tag: ['a-PhenoAge'],
      sortTag: '',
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
    // Duplicate biomarker name split across non-overlapping dates AND present on latest draw
    makeBiomarker('Ferritin', ['210.00', undefined, undefined, undefined], 'ng/mL', {
      tag: ['9-Mineral'],
      sortTag: '9-Mineral',
      range: '30 - 400',
    }),
    makeBiomarker('Ferritin', [undefined, '230.00', '276.20', '253.90'], 'ng/mL', {
      tag: ['9-Mineral'],
      sortTag: '9-Mineral',
      range: '30 - 400',
    }),
    // Biomarker NOT measured in the latest draw must be excluded
    makeBiomarker('Cortisol', ['355.00', '316.00', '290.00', undefined], 'nmol/L', {
      tag: ['5-Hormone'],
      sortTag: '5-Hormone',
      range: '140 - 690',
    }),
    // Empty biomarker with zero recorded values
    makeBiomarker('EmptyMarker', [undefined, null, '', undefined], ''),
  ]

  const concise = generateLlmsTxt(biomarkers, dates, {
    includeFullHistory: false,
    fullHistoryPath: '/llms-full.txt',
  })

  // Header & trimmed overview
  expect(concise).toContain('# MyHealth')
  expect(concise).toContain('**Latest blood draw date**: 2026-11-18')
  expect(concise).toContain('**Previous blood draw date**: 2026-01-20')
  expect(concise).toContain('[Complete Biomarker History](/llms-full.txt)')

  // Excluded overview bullets, sections, and columns
  expect(concise).not.toContain('Tracking range')
  expect(concise).not.toContain('Measured biomarkers')
  expect(concise).not.toContain('Excluded inferred biomarkers')
  expect(concise).not.toContain('Latest Out-of-Range Highlights')
  expect(concise).not.toContain('Blood Draw Dates')
  expect(concise).not.toContain('### PhenoAge')
  expect(concise).not.toContain('Reference Range')
  expect(concise).not.toContain('Status')
  expect(concise).not.toContain('Change vs Prev')
  expect(concise).not.toContain('Previous Values (newest first)')

  // Compact 4-column table header
  expect(concise).toContain('| Biomarker | Latest (2026-11-18) | Previous (2026-01-20) | Unit |')

  // Glucose row includes latest and previous draw values with original unit
  expect(concise).toContain('| Glucose | 79.20 (4.40 mmol/L) | 81.90 (4.55 mmol/L) | mg/L |')

  // APO-B wasn't tested on 2026-01-20 so its earlier date is shown in brackets; mg/dl normalizes to mg/dL
  expect(concise).toContain('| Lipoprotein - APO-B | 69.03 | 76.49 [2025-06-15] | mg/dL |')

  // Duplicate Ferritin merged into a single row
  const ferritinRows = concise.split('\n').filter((line) => line.startsWith('| Ferritin |'))
  expect(ferritinRows).toHaveLength(1)
  expect(ferritinRows[0]).toBe('| Ferritin | 253.90 | 276.20 | ng/mL |')

  // Excluded biomarkers are absent
  expect(concise).not.toContain('Pheno age')
  expect(concise).not.toContain('PhenoAge1')
  expect(concise).not.toContain('HOMA-IR')
  expect(concise).not.toContain('Cortisol')
  expect(concise).not.toContain('EmptyMarker')

  // Full history mode appends Earlier Values column
  const full = generateLlmsTxt(biomarkers, dates, { includeFullHistory: true })
  expect(full).toContain(
    '| Biomarker | Latest (2026-11-18) | Previous (2026-01-20) | Unit | Earlier Values (newest first) |',
  )
  expect(full).toContain(
    '| Glucose | 79.20 (4.40 mmol/L) | 81.90 (4.55 mmol/L) | mg/L | 2025-06-15: 82.00, 2025-01-10: 85.00 |',
  )
  expect(full).toContain(
    '| Ferritin | 253.90 | 276.20 | ng/mL | 2025-06-15: 230.00, 2025-01-10: 210.00 |',
  )
  expect(full).not.toContain('/llms-full.txt')
})

test('includes statistically significant pairwise Spearman correlations with p-values', () => {
  const dates = [
    '2025/01/01',
    '2025/02/01',
    '2025/03/01',
    '2025/04/01',
    '2025/05/01',
    '2025/06/01',
    '2025/07/01',
    '2025/08/01',
  ]

  const biomarkers: BioMarker[] = [
    makeBiomarker('MarkerA', ['1', '2', '3', '4', '5', '6', '7', '8'], 'mg/dL', {
      tag: ['2-Metabolic'],
      sortTag: '2-Metabolic',
    }),
    // Perfectly monotonic positive with MarkerA
    makeBiomarker('MarkerB', ['10', '20', '30', '40', '50', '60', '70', '80'], 'U/L', {
      tag: ['3-Liver'],
      sortTag: '3-Liver',
    }),
    // Strongly negative with MarkerA
    makeBiomarker('MarkerC', ['80', '72', '58', '50', '42', '31', '19', '10'], 'g/L', {
      tag: ['1-RBC'],
      sortTag: '1-RBC',
    }),
    // Weakly / non-monotonically related
    makeBiomarker('MarkerNoise', ['5', '1', '8', '2', '7', '3', '6', '4'], 'g/L', {
      tag: ['8-WBC'],
      sortTag: '8-WBC',
    }),
    // Trivial percentage vs absolute count pairs of the same biomarker
    makeBiomarker('% Eosinophil', ['1', '2', '3', '4', '5', '6', '7', '8'], '%', {
      tag: ['8-WBC'],
      sortTag: '8-WBC',
    }),
    makeBiomarker(
      'SL Eosinophil',
      ['0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.7', '0.8'],
      'G/L',
      {
        tag: ['8-WBC'],
        sortTag: '8-WBC',
      },
    ),
    makeBiomarker('RDW-CV', ['12.0', '12.2', '12.4', '12.6', '12.8', '13.0', '13.2', '13.4'], '%', {
      tag: ['1-RBC'],
      sortTag: '1-RBC',
    }),
    makeBiomarker('RDW-SD', ['40', '41', '42', '43', '44', '45', '46', '47'], 'fL', {
      tag: ['1-RBC'],
      sortTag: '1-RBC',
    }),
  ]

  const output = generateLlmsTxt(biomarkers, dates)

  expect(output).toContain('## Significant Biomarker Correlations')
  expect(output).toContain('| Biomarker A | Biomarker B | Spearman r | p-value | n |')
  expect(output).toContain('| MarkerA | MarkerB | +1.000 | <1e-16 | 8 |')
  expect(output).toContain('| MarkerA | MarkerC | -1.000 | <1e-16 | 8 |')
  expect(output).not.toContain('| MarkerA | MarkerNoise |')
  expect(output).not.toContain('| % Eosinophil | SL Eosinophil |')
  expect(output).not.toContain('| RDW-CV | RDW-SD |')
})

test('bounds measurement loop when values exceed dates length without emitting undefined', () => {
  const dates = ['2025/01/01', '2025/02/01']
  const biomarkers: BioMarker[] = [
    makeBiomarker('Glucose', ['90', '95', '99', '105'], 'mg/dL', {
      tag: ['2-Metabolic'],
      sortTag: '2-Metabolic',
      range: '70 - 99',
    }),
  ]

  const summary = generateLlmsTxt(biomarkers, dates)
  expect(summary).toContain('Glucose')
  expect(summary).not.toContain('undefined')
  expect(summary).not.toContain('105')
})

test('llms-full.txt includes Assay / Reference Range Changes table and BH-FDR q-value column', () => {
  const dates = [
    '2025/01/01',
    '2025/02/01',
    '2025/03/01',
    '2025/04/01',
    '2025/05/01',
    '2025/06/01',
    '2025/12/28',
    '2026/01/29',
  ]
  const biomarkers: BioMarker[] = [
    makeBiomarker('RDW-CV', ['11.2', '11.4', '11.3', '11.5', '11.4', '11.6', '13.6', '13.4'], '%', {
      tag: ['1-RBC'],
      sortTag: '1-RBC',
    }),
    makeBiomarker('Glucose', ['4.1', '4.2', '4.3', '4.4', '4.5', '4.6', '4.7', '4.8'], 'mmol/L', {
      tag: ['2-Metabolic'],
      sortTag: '2-Metabolic',
    }),
    makeBiomarker('Insulin', ['4.0', '4.5', '5.0', '5.5', '6.0', '6.5', '7.0', '7.5'], 'µU/mL', {
      tag: ['2-Metabolic'],
      sortTag: '2-Metabolic',
    }),
  ]

  const full = generateLlmsTxt(biomarkers, dates, { includeFullHistory: true })
  expect(full).toContain('## Assay / Reference Range Changes')
  expect(full).toContain('2025-12-28')
  expect(full).toContain('| PDW | Platelet | 15.5 – 18.9 | 9.8 – 15.2 |')
  expect(full).toContain('`incompatibleRawScale: true`')
  expect(full).toContain(
    '| Biomarker A | Biomarker B | r | p-value | q-value (FDR) | n | Method / Era | Flags |',
  )
})

test('applies single-source-of-truth unit fallbacks, micro normalization, eGFR casing, and fallback dates', () => {
  const dates = ['2026/01/29', '2026/08/29', '2026/11/18']
  const biomarkers: BioMarker[] = [
    makeBiomarker('Weight', [67.8, 66.9, 67.4], '', {
      tag: ['2-Metabolic'],
      sortTag: '2-Metabolic',
    }),
    makeBiomarker('ALP', ['49.92', undefined, '44.59'], 'U/L', {
      tag: ['3-Liver'],
      sortTag: '3-Liver',
    }),
    makeBiomarker('eGFR-Cystatin-C', ['107.0', '113.0', '97.0'], 'ml/phút/1.73m²', {
      tag: ['6-Kidney'],
      sortTag: '6-Kidney',
    }),
    makeBiomarker('eGFR', ['78.0', '105.0', '99.0'], 'ml/phút/1.73m2', {
      tag: ['6-Kidney'],
      sortTag: '6-Kidney',
    }),
    makeBiomarker('Serum iron', ['90.12', '113.70', '102.91'], '\u03bcg/dL', {
      tag: ['9-Mineral'],
      sortTag: '9-Mineral',
      hasOrigin: true,
      originUnit: '\u03bcmol/L',
      originValues: ['16.13', '20.35', '18.42'],
    }),
    makeBiomarker('PDW', ['16.6', '16.8', '16.8'], '', {
      tag: ['7-Platelet'],
      sortTag: '7-Platelet',
    }),
    makeBiomarker('PLT', ['126', '130', '123'], 'G/L', {
      tag: ['7-Platelet'],
      sortTag: '7-Platelet',
    }),
    makeBiomarker('Protein Total', ['68.8', '66.4', '63.5'], 'g/L', {
      tag: ['3-Liver'],
      sortTag: '3-Liver',
    }),
    makeBiomarker('Sleep score', [85, 85, 90], '', {
      tag: ['b-Others'],
      sortTag: 'b-Others',
    }),
  ]

  const concise = generateLlmsTxt(biomarkers, dates)
  expect(concise).toContain('| Weight | 67.4 | 66.9 | kg |')
  expect(concise).toContain('| ALP | 44.59 | 49.92 [2026-01-29] | U/L |')
  expect(concise).toContain('| eGFR-Cystatin-C | 97.0 | 113.0 | mL/phút/1.73m² |')
  expect(concise).toContain('| eGFR | 99.0 | 105.0 | mL/phút/1.73m² |')
  expect(concise).toContain(
    '| Serum iron | 102.91 (18.42 \u00b5mol/L) | 113.70 (20.35 \u00b5mol/L) | \u00b5g/dL |',
  )
  expect(concise).not.toContain('\u03bc')
  expect(concise).toContain('| PDW | 16.8 | 16.8 | - |')
  expect(concise).toContain('| PLT | 123 | 130 | G/L |')
  expect(concise).toContain('| Protein Total | 63.5 | 66.4 | g/L |')
  expect(concise).toContain('| Sleep score | 90 | 85 | - |')
})
