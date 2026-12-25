/**
 * Single source of truth for biomarker display names, canonical units,
 * unit symbol normalization, and converted numeric precision shared across
 * the processing pipeline, dashboard UI, `llms.txt`, and `llms-full.txt`.
 *
 * Raw measurement values (`rawValue`) are never mutated here.
 */

export const MICRO_SIGN = '\u00b5' // µ (U+00B5)
const GREEK_MU = /\u03bc/g // μ (U+03BC)

/**
 * Display-name spelling corrections applied during pre-processing so raw
 * snapshot files remain verbatim.
 */
export const BIOMARKER_DISPLAY_NAME_ALIASES: Readonly<Record<string, string>> = {
  'eGFR-Cystatinc-c': 'eGFR-Cystatin-C',
}

/**
 * Fallback canonical units used ONLY when a biomarker has no unit recorded
 * in the raw data snapshot.
 *
 * - `PDW` is intentionally excluded: raw lab reports use `%` from 2023-07-14
 *   onward and `null` in earlier draws, so missing values should not be
 *   assumed without checking original lab reports per era (`cbc_v1` / `cbc_v2`).
 * - `Sleep score` is intentionally excluded (unitless score, displayed as `-`).
 */
export const CANONICAL_BIOMARKER_UNITS: Readonly<Record<string, string>> = {
  Glucose: 'mg/dL',
  Uric: 'mg/dL',
  HbA1c: '%',
  HCT: '%',
  'RDW-CV': '%',
  PCT: '%',
  'P-LCR': '%',
  '% Neutrophil': '%',
  '% Lymphocyte': '%',
  '% Monocyte': '%',
  '% Eosinophil': '%',
  '% Basophil': '%',
  Weight: 'kg',
}

/**
 * Exact case-sensitive unit overrides so SI prefixes with distinct meanings
 * (e.g. `G/L` giga/L vs `g/L` gram/L) are never conflated.
 */
const UNIT_DISPLAY_OVERRIDES: Readonly<Record<string, string>> = {
  'mg/dl': 'mg/dL',
  'g/dl': 'g/dL',
  'ng/dl': 'ng/dL',
  'µg/dl': 'µg/dL',
  'ug/dl': 'µg/dL',
  'ug/dL': 'µg/dL',
  'ml/phút/1.73m²': 'mL/phút/1.73m²',
  'ml/phút/1.73m2': 'mL/phút/1.73m²',
  'mL/phút/1.73m2': 'mL/phút/1.73m²',
}

/**
 * Decimal precision used when values are unit-converted in `convertUnit.ts`.
 * Non-converted values preserve their original precision verbatim.
 */
export const CONVERTED_VALUE_DECIMALS = 2

/**
 * Normalizes whitespace, micro symbol (`μ` U+03BC -> `µ` U+00B5),
 * and canonical unit casing (e.g. `mg/dl` -> `mg/dL`, `ml/phút/1.73m²` -> `mL/phút/1.73m²`).
 */
export function normalizeUnitString(rawUnit: unknown): string {
  if (typeof rawUnit !== 'string') return ''
  const trimmed = rawUnit.trim().replace(GREEK_MU, MICRO_SIGN)
  if (!trimmed) return ''
  return Object.hasOwn(UNIT_DISPLAY_OVERRIDES, trimmed) ? UNIT_DISPLAY_OVERRIDES[trimmed] : trimmed
}

/**
 * Resolves the display unit for a biomarker, normalizing any provided unit
 * and falling back to `CANONICAL_BIOMARKER_UNITS` only when the unit is empty.
 */
export function resolveBiomarkerUnit(biomarkerName: string, rawUnit: unknown): string {
  const normalized = normalizeUnitString(rawUnit)
  if (normalized) return normalized
  return Object.hasOwn(CANONICAL_BIOMARKER_UNITS, biomarkerName)
    ? CANONICAL_BIOMARKER_UNITS[biomarkerName]
    : ''
}
