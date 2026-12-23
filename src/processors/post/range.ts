import { getAssayMeta, getReferenceRangeForDate } from '../../config/assayEpochs'
import { converter } from '../pre/convertUnit'
import { parseFiniteNumber } from '../stats'
import type { Entry } from '../../types/biomarker'

const MAX_VALUE = 9999

export const range: Record<string, readonly [number, number]> = {
  Glucose: [3.9, 6.4],
  HbA1c: [4.2, 6.4],
  Uric: [202.3, 416.5],
  Magnesium: [0.66, 1.07],
  Ferritin: [30, 400],
  'CRP-hs': [0, 5],
  Insulin: [2.6, 24.9],
  Albumin: [35, 52],
  'IGF-1': [120, 160], //  116, 250 ["M: 116 ", " 250; F: 107 ", " 263 ng/ml"],
  Triglyceride: [0, 1.7],
  Cholesterol: [2.6, 5.2],
  HDL: [1.03, 2.07],
  LDL: [0, 3.4],
  'Vitamin D Total': [40, 70],
  T3: [1.3, 3.1],
  FT3: [3.1, 6.8],
  T4: [66, 181],
  FT4: [12, 22],
  Homocysteine: [5, 10],
  NLR: [1.2, 2],
  Testosterone: [8.64, 29],
  TSH: [0.27, 4.2],
  AST: [10, 30],
  ALT: [10, 26],
  'Bilirubin toàn phần': [8.6, 21],
  'Bilirubin trực tiếp': [0, 5],
  'Bilirubin gián tiếp': [0, 16],
  GGT: [12, 25],
  HBsAg: [0, 1.0],
  'HBsAb định lượng': [0, 10],
  'HCV Ab': [0, 1],
  ALP: [35, 105],
  Ure: [2.76, 8.07],
  Creatinin: [62, 106],
  eGFR: [90, MAX_VALUE],
  'eGFR-Cystatinc-c': [90, MAX_VALUE],
  'eGFR (Creatinin-Cystatin C máu)': [90, MAX_VALUE],
  BUN: [7, 20], // mg/dL
  RBC: [4.4, 4.9],
  Hb: [14, 16],
  HCT: [39, 45],
  MCV: [82, 92],
  MCH: [28, 32],
  MCHC: [32, 35],
  'RDW-CV': [11.5, 13],
  PLT: [150, 350],
  MPV: [4, 11],
  PCT: [0.1, 1],
  PDW: [10, 16.5],
  WBC: [3.5, 6], // 10.5
  '% Neutrophil': [43, 76],
  '% Lymphocyte': [17, 48],
  '% Monocyte': [4, 8],
  '% Eosinophil': [0, 7],
  '% Basophil': [0, 2.5],
  '% Lympho không điển hình': [0, 2.5],
  '% Các TB non lớn': [0, 3],
  'SL Neutrophil': [2, 6.9],
  'SL Lymphocyte': [0.6, 3.4],
  'SL Monocyte': [0, 0.9],
  'SL Eosinophil': [0, 0.7],
  'SL Basophil': [0, 0.2],
  'SL Lympho không điển hình': [0, 0.25],
  'SL TB non lớn': [0, 0.3],
  'RDW-SD': [35, 56],
  'SL tiểu cầu KT lớn': [8, 129],
  'Neutro / Lympho': [1.2, 2],
  'TG / HDL': [0, 1.1],
  'HOMA-IR': [0, 2],
  'HOMA-S(%S)': [75, 250],
  'HOMA-B(%B)': [80, 120],
  'HOMA1-IR': [0, 1],
  'HOMA2-IR': [0, 1],
  LDH: [140, 180],
  'Serum iron': [10.744, 23.2787],
  'Protein Total': [64, 83],
  Tranferrin: [25.2, 45.4],
  Đồng: [62, 140],
  Kẽm: [80, 120],
  Natri: [136, 145],
  Kali: [3.6, 5.0],
  Clo: [96, 106],
  Calcium: [2.15, 2.5],
  Cortisol: [140, 690],
  FSH: [1.5, 12.4],
  LH: [1.7, 8.6],
  VLDL: [5, 40],
  IgM: [22, 240],
  'DHEA.SO4': [0.889, 4.27],
  Weight: [65, 75],
  Ketone: [0.1, 0.3],
  SHBG: [15, 55],
  'Cystatin C': [0.7, 1.1],
  'P-LCR': [6, 41],
  TIBC: [45, 86],
  'LDL / HDL': [0, 2],
  'Total Choles / HDL': [0, 3.5],
  Estradiol: [10, 40],
  TSAT: [15, 50],
  'Lipoprotein - APO-B': [0, 90],
}

export const strictRange: Record<string, readonly [number, number]> = {
  Glucose: [3.9, 4.7], // 70 - 85
  Uric: [210, 330], // 3.5 - 5.5
  Natri: [137, 142],
  Kali: [4.0, 4.5],
  'CRP-hs': [0, 1],
  SHBG: [20, 40],
  Estradiol: [20, 30],
  'Lipoprotein - APO-B': [0, 80],
  //   Calcium: [9.0, 9.8]
  // Creatinine: 0.7–1.1
  // BUN: 8–16
  // BUN/Creatinine Ratio: 10:1–15:1
  // Bilirubin: 0.3–1.0 mg/dL
  // Triglycerides: <90 mg/dL
  // HDL-C: ≥50 mg/dL
  // Testosterone: 500–900 ng/dL (
}

const CONVERTED_DISPLAY_UNITS: Record<string, string> = {
  Albumin: 'g/dL',
  Testosterone: 'ng/dL',
  'Serum iron': 'µg/dL',
  Glucose: 'mg/dL',
  Triglyceride: 'mg/dL',
  Cholesterol: 'mg/dL',
  HDL: 'mg/dL',
  LDL: 'mg/dL',
  Uric: 'mg/dL',
  Creatinin: 'mg/dL',
}

export default (entry: Entry, strict?: boolean, dates?: readonly string[]): Entry => {
  const [name, values, unit, extra] = entry
  const appliedRange = strict ? { ...range, ...strictRange } : range

  const fallbackRange = Object.hasOwn(appliedRange, name) ? appliedRange[name] : undefined
  const assayMeta = getAssayMeta(name, fallbackRange)
  const latestEpoch =
    assayMeta && assayMeta.referenceRangeVerified && assayMeta.epochs.length > 0
      ? assayMeta.epochs[assayMeta.epochs.length - 1]
      : undefined
  const baseRange: readonly [number, number] | undefined = latestEpoch
    ? [latestEpoch.min, latestEpoch.max]
    : fallbackRange

  if (assayMeta && extra) {
    extra.assayEpochs = assayMeta.epochs
    extra.referenceRangeVerified = assayMeta.referenceRangeVerified
    if (assayMeta.incompatibleRawScale) {
      extra.incompatibleRawScale = true
    }
    if (assayMeta.note) {
      extra.assayNote = assayMeta.note
    }
  }

  if (baseRange && extra) {
    const convert = Object.hasOwn(converter, name) ? converter[name] : undefined
    const hasOpenMax = baseRange[0] === MAX_VALUE || baseRange[1] === MAX_VALUE

    let min = baseRange[0]
    let max = baseRange[1]

    const normalizedUnit =
      typeof unit === 'string'
        ? unit
            .trim()
            .replace(/\u03bc/g, '\u00b5')
            .toLowerCase()
        : ''
    const displayUnit = Object.hasOwn(CONVERTED_DISPLAY_UNITS, name)
      ? CONVERTED_DISPLAY_UNITS[name].toLowerCase()
      : ''
    const shouldConvertRange =
      !!convert &&
      (Boolean(extra.originUnit) || (normalizedUnit !== '' && displayUnit === normalizedUnit))

    let rangeValues: readonly (number | string)[] = baseRange
    if (shouldConvertRange) {
      if (min !== MAX_VALUE) min = +convert(min).toFixed(2)
      if (max !== MAX_VALUE) max = +convert(max).toFixed(2)

      rangeValues = [
        baseRange[0] !== MAX_VALUE ? convert(baseRange[0]).toFixed(2) : '-',
        baseRange[1] !== MAX_VALUE ? convert(baseRange[1]).toFixed(2) : '-',
      ]
    }

    if (hasOpenMax) {
      extra.range = '>=' + rangeValues[0]
    } else {
      extra.range = rangeValues.join(' - ')
    }

    extra.isNotOptimal = (val: string | number | undefined) => {
      if (val === undefined || val === null) return false
      const value = parseFiniteNumber(val)
      return Number.isFinite(value) && (value < min || (!hasOpenMax && value > max))
    }

    // Optimization: pre-calculate optimality using a classic loop to avoid map overhead.
    // For verified effective-dated biomarkers, evaluate each draw against its era's range.
    const len = values.length
    const optimality = Array<boolean>(len)
    const useDateAlignedEpochs = Boolean(
      assayMeta?.referenceRangeVerified && dates && dates.length > 0 && !shouldConvertRange,
    )
    for (let i = 0; i < len; i++) {
      if (useDateAlignedEpochs && dates && i < dates.length) {
        const epochRange = getReferenceRangeForDate(name, dates[i], fallbackRange)
        if (epochRange) {
          const val = values[i]
          if (val === undefined || val === null) {
            optimality[i] = false
          } else {
            const num = parseFiniteNumber(val)
            optimality[i] = Number.isFinite(num) && (num < epochRange.min || num > epochRange.max)
          }
          continue
        }
      }
      optimality[i] = extra.isNotOptimal(values[i])
    }
    extra.optimality = optimality
  } else if (extra) {
    extra.isNotOptimal = () => false
    const len = values.length
    const optimality = Array<boolean>(len)
    for (let i = 0; i < len; i++) {
      optimality[i] = false
    }
    extra.optimality = optimality
  }
  return entry
}
