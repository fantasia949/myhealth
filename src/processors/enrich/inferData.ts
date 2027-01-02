import { getPhenotypicAge, getPhenotypicAge2 } from './phenoAge'
import { getFreeTestosteroneVermeulen } from './vermeulen'
import { labels } from '../../data'
import { BioMarker } from '../../types/biomarker'
import { TG_HDL_MGDL_TO_MMOL } from '../pre/convertUnit'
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
    (a, b, c, d, e, f, g, h, i, age) => getPhenotypicAge(a, b, c, d, e, f, g, h, i, age).toFixed(1),
  ],
  [
    'PhenoAge2',
    ['Albumin', 'Creatinin', 'Glucose', 'CRP-hs', '% Lymphocyte', 'MCV', 'RDW-CV', 'ALP', 'WBC'],
    (a, b, c, d, e, f, g, h, i, age) =>
      getPhenotypicAge2(a, b, c, d, e, f, g, h, i, age).toFixed(1),
  ],
  ['VLDL', ['Triglyceride'], (triglyceride) => (triglyceride / 5).toFixed(0)],
  ['Age', [], (age) => age.toFixed(1)],
  [
    'TIBC',
    ['TIBC', 'TSAT', 'Serum iron'],
    (_v0, tsat, iron) => `${((iron / tsat) * 100 * 0.1791).toFixed(2)}`,
  ],
  [
    'Free Testosterone - cFT',
    ['Testosterone', 'SHBG', 'Albumin'],
    (t, shbg, alb) => getFreeTestosteroneVermeulen(t, shbg, alb).toFixed(1),
  ],
]

const getAge = (label?: string) => {
  if (!label) return NaN
  let year: number
  let month: number
  let day: number
  const shortMatch = /^(\d{2})(\d{2})(\d{2})$/.exec(label)
  const fullMatch = !shortMatch ? /^(\d{4})[/-](\d{2})[/-](\d{2})$/.exec(label) : null
  if (shortMatch) {
    year = 2000 + Number(shortMatch[1])
    month = Number(shortMatch[2])
    day = Number(shortMatch[3])
  } else if (fullMatch) {
    year = Number(fullMatch[1])
    month = Number(fullMatch[2])
    day = Number(fullMatch[3])
  } else {
    return NaN
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return NaN
  const check = new Date(Date.UTC(year, month - 1, day))
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return NaN
  }
  const yearNum = year + month / 12
  return Number.isFinite(yearNum) ? yearNum - (1987 + 11 / 12) : NaN
}

export default (entries: BioMarker[], dates: string[] = labels): BioMarker[] => {
  if (entries.length === 0) return entries

  let periods = 0
  for (let i = 0; i < entries.length; i++) {
    if (entries[i][1].length > periods) periods = entries[i][1].length
  }
  if (periods === 0) return entries

  // Optimization: Pre-compute a lookup map of entry values to avoid O(N) Array.find()
  // calls inside the nested periods loop. This reduces complexity from O(R*P*F*N) to O(N + R*P*F).
  const entryMap = new Map<string, BioMarker[1]>()
  const entryExtraMap = new Map<string, BioMarker[3]>()
  const entryUnitMap = new Map<string, string>()
  for (let i = 0; i < entries.length; i++) {
    entryMap.set(entries[i][0], entries[i][1])
    entryExtraMap.set(entries[i][0], entries[i][3])
    entryUnitMap.set(entries[i][0], entries[i][2])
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
    const rawTgHdlRatios = name === 'TG / HDL' ? Array<number | null>(periods).fill(null) : null
    if (hasMissingField) {
      for (let i = 0; i < periods; i++) {
        values[i] = null
      }
    } else {
      const needsAge = name === 'Age' || name === 'PhenoAge1' || name === 'PhenoAge2'
      for (let i = 0; i < periods; i++) {
        let missing = false
        const fieldValues = Array<number>(numFields)
        for (let j = 0; j < numFields; j++) {
          const v = fieldArrays[j]![i]
          if (fields[j] === name) {
            fieldValues[j] = v as number
            continue
          }
          const parsed =
            fields[j] === 'CRP-hs' && typeof v === 'string'
              ? parseFiniteNumber(v.trim().replace(/^<=?/, ''))
              : parseFiniteNumber(v)
          if (!Number.isFinite(parsed)) {
            missing = true
            break
          }
          fieldValues[j] = parsed
        }

        if (missing) {
          values[i] = null
        } else {
          try {
            if (rawTgHdlRatios && fieldValues[1] !== 0) {
              rawTgHdlRatios[i] = fieldValues[0] / fieldValues[1]
            }
            const computed =
              name === 'Free Testosterone - cFT'
                ? getFreeTestosteroneVermeulen(fieldValues[0], fieldValues[1], fieldValues[2], {
                    testosteroneUnit: entryUnitMap.get('Testosterone'),
                    shbgUnit: entryUnitMap.get('SHBG'),
                    albuminUnit: entryUnitMap.get('Albumin'),
                  }).toFixed(1)
                : needsAge
                  ? func(...fieldValues, getAge(dates[i]))
                  : func(...fieldValues)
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
      const tgUnit = (entryUnitMap.get('Triglyceride') ?? '').toLowerCase()
      const hdlUnit = (entryUnitMap.get('HDL') ?? '').toLowerCase()
      const inputsAreMgDl = tgUnit === 'mg/dl' && hdlUnit === 'mg/dl'
      const originValues = Array<string | number | null>(periods).fill(null)
      let hasOrig = false
      for (let i = 0; i < periods; i++) {
        if (values[i] === null) continue
        const tgNum = parseFiniteNumber(tgOrig?.[i])
        const hdlNum = parseFiniteNumber(hdlOrig?.[i])
        if (Number.isFinite(tgNum) && Number.isFinite(hdlNum) && hdlNum !== 0) {
          const ratio = tgNum / hdlNum
          if (Number.isFinite(ratio)) {
            originValues[i] = ratio.toFixed(1)
            hasOrig = true
          }
        } else if (inputsAreMgDl) {
          const mgRatio = rawTgHdlRatios?.[i] ?? parseFiniteNumber(values[i])
          if (Number.isFinite(mgRatio)) {
            const convertedRatio = mgRatio * TG_HDL_MGDL_TO_MMOL
            if (Number.isFinite(convertedRatio)) {
              originValues[i] = convertedRatio.toFixed(1)
              hasOrig = true
            }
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

    extra.inferred = true
    if (entryMap.has(name)) {
      const arr = entryMap.get(name)
      const existingExtra = entryExtraMap.get(name)
      if (arr) {
        if (arr.length < periods) {
          const oldLen = arr.length
          arr.length = periods
          arr.fill(undefined, oldLen, periods)
        }
        if (existingExtra?.originValues && existingExtra.originValues.length < periods) {
          const oldOrigLen = existingExtra.originValues.length
          existingExtra.originValues.length = periods
          existingExtra.originValues.fill(null, oldOrigLen, periods)
        }
        for (let i = 0; i < periods; i++) {
          const isBlank =
            arr[i] === null ||
            arr[i] === undefined ||
            (typeof arr[i] === 'string' && String(arr[i]).trim() === '')
          if (values[i] !== null && isBlank) {
            arr[i] = values[i]
            if (existingExtra) {
              if (!existingExtra.inferredIndices) {
                existingExtra.inferredIndices = Array<boolean>(periods).fill(false)
              }
              existingExtra.inferredIndices[i] = true
            }
          }
        }
      }
    } else {
      const unit =
        name === 'VLDL'
          ? 'mg/dL'
          : name === 'TIBC'
            ? 'µmol/L'
            : name === 'Free Testosterone - cFT'
              ? 'pmol/L'
              : ''
      data.push([name, values, unit, extra as BioMarker[3]])
    }
  }

  return [...entries, ...data]
}
