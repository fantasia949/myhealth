import type { Entry } from '../../types/biomarker'
import {
  CONVERTED_VALUE_DECIMALS,
  normalizeUnitString,
  resolveBiomarkerUnit,
} from '../../config/biomarkerDisplay'
import { parseFiniteNumber } from '../stats'

export const TG_HDL_MGDL_TO_MMOL = 0.0113 * 38.610039

export const converter: Record<string, (value: number) => number> = {
  Glucose: (value) => value * 18,
  Triglyceride: (value) => value / 0.0113,
  Testosterone: (value) => value * 28.85,
  'Serum iron': (value) => value * 5.587,
  Cholesterol: (value) => value * 38.610039,
  HDL: (value) => value * 38.610039,
  LDL: (value) => value * 38.610039,
  'TG / HDL': (value) => value / TG_HDL_MGDL_TO_MMOL,
  Uric: (value) => value / 59.48,
  Creatinin: (value) => value / 88.42,
  Albumin: (value) => value / 10,
}

const valueMapper = (
  val: string | undefined,
  rawUnit: string,
  name: string,
): [string | undefined, string | undefined, (string | undefined)?, string?] => {
  if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
    return [undefined, undefined, undefined, undefined]
  }

  let unit = normalizeUnitString(rawUnit)
  const unitLower = unit.toLowerCase()
  let value = parseFiniteNumber(String(val))
  if (Number.isNaN(value)) {
    return [val, unit, undefined, undefined]
  }

  let originValue: number | undefined = undefined
  let originUnit: string | undefined = undefined

  if (unitLower === 'mmol/l' && name === 'Glucose') {
    originValue = value
    value = converter[name](value)
    originUnit = unit
    unit = 'mg/dL'
  }

  if (unitLower === 'mmol/l' && name === 'Triglyceride') {
    originValue = value
    value = converter[name](value)
    originUnit = unit
    unit = 'mg/dL'
  }

  if (unitLower === 'nmol/l' && name === 'Testosterone') {
    originValue = value
    value = converter[name](value)
    originUnit = unit
    unit = 'ng/dL'
  }

  if ((unitLower === 'µmol/l' || unitLower === 'umol/l') && name === 'Serum iron') {
    originValue = value
    value = converter[name](value)
    originUnit = unit
    unit = 'µg/dL'
  }

  if ((unitLower === 'µmol/l' || unitLower === 'umol/l') && name === 'Uric') {
    originValue = value
    value = converter[name](value)
    originUnit = unit
    unit = 'mg/dL'
  }

  if (unitLower === 'mmol/l' && (name === 'Cholesterol' || name === 'HDL' || name === 'LDL')) {
    originValue = value
    value = converter[name](value)
    originUnit = unit
    unit = 'mg/dL'
  }

  if ((unitLower === 'µmol/l' || unitLower === 'umol/l') && name === 'Creatinin') {
    originValue = value
    value = converter[name](value)
    originUnit = unit
    unit = 'mg/dL'
  }

  if (unitLower === 'g/l' && name === 'Albumin') {
    originValue = value
    value = converter[name](value)
    originUnit = unit
    unit = 'g/dL'
  }

  // Only format values that were actually unit-converted; preserve original precision otherwise
  const resultValue =
    originValue !== undefined ? value.toFixed(CONVERTED_VALUE_DECIMALS) : String(val)

  return [
    resultValue,
    unit,
    originValue !== undefined ? originValue.toFixed(CONVERTED_VALUE_DECIMALS) : undefined,
    originUnit,
  ]
}

export default ([name, values, unit, extra]: Entry): Entry => {
  const len = values.length
  // Optimization: Pre-allocate target arrays and use a single for-loop
  // instead of chaining Array.map(), Array.filter(), and Array.some()
  // to eliminate redundant iteration, reduce closure creation, and avoid
  // heavy garbage collection overhead on intermediate array allocations.
  const newValues = Array<string>(len)
  const originValues = Array<string | number | null>(len)
  const perIndexUnits = Array.isArray(extra?.units) ? extra.units : undefined

  let newUnit: string | undefined = undefined
  let originUnit: string | undefined = undefined
  let hasOrigin = false

  for (let i = 0; i < len; i++) {
    const entryUnit = perIndexUnits ? (perIndexUnits[i] ?? '') : unit
    const [mappedVal, mappedUnit, mappedOriginVal, mappedOriginUnit] = valueMapper(
      values[i],
      entryUnit,
      name,
    )
    newValues[i] = mappedVal as string

    if (mappedOriginUnit && mappedUnit) {
      newUnit = mappedUnit
    } else if (newUnit === undefined && mappedUnit) {
      newUnit = mappedUnit
    }

    if (mappedOriginVal !== undefined) {
      hasOrigin = true
      originValues[i] = mappedOriginVal
    } else {
      originValues[i] = null
    }

    if (originUnit === undefined && mappedOriginUnit) {
      originUnit = mappedOriginUnit
    }
  }

  const newExtra = extra || {}
  newExtra.hasOrigin = hasOrigin
  newExtra.originValues = originValues
  newExtra.originUnit = originUnit

  return [name, newValues, resolveBiomarkerUnit(name, newUnit || unit), newExtra]
}
