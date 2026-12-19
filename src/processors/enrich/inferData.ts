import { getPhenotypicAge, getPhenotypicAge2 } from './phenoAge'
import { labels } from '../../data'
import { BioMarker } from '../../types/biomarker'
import { parseFiniteNumber } from '../stats'

type Recipe = [string, string[], (...args: number[]) => string, Partial<BioMarker[3]>?]

const recipes: Recipe[] = [
  [
    'Neutro / Lympho',
    ['SL Neutrophil', 'SL Lymphocyte'],
    (value1, value2) => (value1 / value2).toFixed(1),
  ],
  ['TG / HDL', ['Triglyceride', 'HDL'], (value1, value2) => (value1 / value2).toFixed(1)],
  ['Total Choles / HDL', ['Cholesterol', 'HDL'], (value1, value2) => (value1 / value2).toFixed(1)],
  ['LDL / HDL', ['LDL', 'HDL'], (value1, value2) => (value1 / value2).toFixed(1)],
  ['HOMA-IR', ['Glucose', 'Insulin'], (value1, value2) => ((+value1 * +value2) / 405).toFixed(1)],
  ['NLR', ['% Neutrophil', '% Lymphocyte'], (value1, value2) => (value1 / value2).toFixed(1)],
  [
    'PhenoAge1',
    ['Albumin', 'Creatinin', 'Glucose', 'CRP-hs', '% Lymphocyte', 'MCV', 'RDW-CV', 'ALP', 'WBC'],
    (a, b, c, d, e, f, g, h, i, age) =>
      getPhenotypicAge(a, b, c, String(d).replace('<', ''), e, f, g, h, i, age).toFixed(1),
  ],
  [
    'PhenoAge2',
    ['Albumin', 'Creatinin', 'Glucose', 'CRP-hs', '% Lymphocyte', 'MCV', 'RDW-CV', 'ALP', 'WBC'],
    (a, b, c, d, e, f, g, h, i, age) =>
      getPhenotypicAge2(a, b, c, String(d).replace('<', ''), e, f, g, h, i, age).toFixed(1),
  ],
  ['VLDL', ['Triglyceride'], (triglyceride) => (triglyceride / 5).toFixed(0)],
  ['Age', [], (age) => age.toFixed(1)],
  [
    'TIBC',
    ['TIBC', 'TSAT', 'Serum iron'],
    (_v0, tsat, iron) => `${((iron / tsat) * 100 * 0.1791).toFixed(2)}`,
  ],
]

const getAge = (label?: string) => {
  if (!label || label.length < 4) return NaN
  const year = '20' + label.slice(0, 2)
  const month = label.slice(2, 4)
  const yearNum = +year + parseInt(month, 10) / 12
  return Number.isFinite(yearNum) ? yearNum - (1987 + 11 / 12) : NaN
}

export default (entries: BioMarker[]): BioMarker[] => {
  if (entries.length === 0 || entries[0][1].length === 0) return entries

  let periods = 0
  for (let i = 0; i < entries.length; i++) {
    if (entries[i][1].length > periods) periods = entries[i][1].length
  }

  // Optimization: Pre-compute a lookup map of entry values to avoid O(N) Array.find()
  // calls inside the nested periods loop. This reduces complexity from O(R*P*F*N) to O(N + R*P*F).
  const entryMap = new Map<string, BioMarker[1]>()
  const entryExtraMap = new Map<string, BioMarker[3]>()
  for (let i = 0; i < entries.length; i++) {
    entryMap.set(entries[i][0], entries[i][1])
    entryExtraMap.set(entries[i][0], entries[i][3])
  }

  // Optimization: Replace array.map with a traditional for loop to avoid closure creation
  // and multiple array allocations per recipe.
  const data: BioMarker[] = []
  for (let r = 0; r < recipes.length; r++) {
    const [name, fields, func, recipeExtra] = recipes[r]
    const extra: Partial<BioMarker[3]> = { ...recipeExtra }
    // Look up required field arrays once per recipe
    const numFields = fields.length
    const fieldArrays = Array<BioMarker[1] | undefined>(numFields)
    let hasMissingField = false
    for (let f = 0; f < numFields; f++) {
      const pName = fields[f]
      const arr = entryMap.get(pName)
      fieldArrays[f] = arr
      if (arr === undefined) {
        if (pName === name) {
          fieldArrays[f] = []
        } else {
          hasMissingField = true
        }
      }
    }

    // Optimization: Avoid chaining Array.from({ length }).map() and inner array.map().some()
    // inside hot loops to reduce multiple array allocations and closure overheads per period.
    const values = Array<string | null>(periods)
    if (hasMissingField) {
      for (let i = 0; i < periods; i++) {
        values[i] = null
      }
    } else {
      for (let i = 0; i < periods; i++) {
        let missing = false
        const fieldValues = Array<number>(numFields)
        for (let j = 0; j < numFields; j++) {
          const v = fieldArrays[j]![i]
          if ((v === null || v === undefined || v === '') && fields[j] !== name) {
            missing = true
            break
          }
          fieldValues[j] = v as number
        }

        if (missing) {
          values[i] = null
        } else {
          try {
            const computed = func(...fieldValues, getAge(labels[i]))
            values[i] = Number.isFinite(Number(computed)) ? computed : null
          } catch {
            values[i] = null
          }
        }
      }
    }

    if (name === 'TG / HDL') {
      const tgOrig = entryExtraMap.get('Triglyceride')?.originValues
      const hdlOrig = entryExtraMap.get('HDL')?.originValues
      const originValues = Array<string | number | null>(periods).fill(null)
      let hasOrig = false
      for (let i = 0; i < periods; i++) {
        if (values[i] === null) continue
        const tgNum = parseFiniteNumber(tgOrig?.[i])
        const hdlNum = parseFiniteNumber(hdlOrig?.[i])
        if (Number.isFinite(tgNum) && Number.isFinite(hdlNum) && hdlNum !== 0) {
          originValues[i] = (tgNum / hdlNum).toFixed(1)
          hasOrig = true
        } else {
          const mgRatio = parseFiniteNumber(values[i])
          if (Number.isFinite(mgRatio)) {
            originValues[i] = (mgRatio * 0.0113 * 38.610039).toFixed(1)
            hasOrig = true
          }
        }
      }
      if (hasOrig) {
        extra.originValues = originValues
        extra.originUnit = 'mmol/L'
        extra.hasOrigin = true
      } else {
        extra.hasOrigin = false
      }
    }

    if (!extra.originValues) {
      extra.originValues = Array<string | number | null>(periods)
    }
    extra.inferred = true
    if (entryMap.has(name)) {
      const arr = entryMap.get(name)
      const existingExtra = entryExtraMap.get(name)
      if (arr) {
        for (let i = 0; i < periods; i++) {
          if (values[i] !== null && (arr[i] === null || arr[i] === undefined || arr[i] === '')) {
            arr[i] = values[i] as any
            if (existingExtra) {
              existingExtra.inferredIndices ??= []
              existingExtra.inferredIndices[i] = true
            }
          }
        }
      }
    } else {
      const unit = name === 'VLDL' ? 'mg/dL' : name === 'TIBC' ? 'µmol/L' : ''
      data.push([name, values as any, unit, extra as any])
    }
  }

  return [...entries, ...data]
}
