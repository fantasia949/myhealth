import { parseFiniteNumber } from '../stats'

/**
 * Vermeulen (1999) equilibrium binding constants and albumin molar mass.
 * Ref: Vermeulen A, Verdonck L, Kaufman JM. J Clin Endocrinol Metab. 1999;84(10):3666-3672.
 */
const KT_SHBG_L_PER_MOL = 1e9
const KA_ALBUMIN_L_PER_MOL = 3.6e4
const ALBUMIN_MOLAR_MASS_G_PER_MOL = 69000

/** Matches converter.Testosterone in src/processors/pre/convertUnit.ts (nmol/L -> ng/dL). */
const TESTOSTERONE_NMOL_TO_NG_DL = 28.85

export interface VermeulenUnits {
  testosteroneUnit?: string
  shbgUnit?: string
  albuminUnit?: string
}

/**
 * Calculates Free Testosterone (cFT) in pmol/L using the Vermeulen (1999) mass-action formula.
 *
 * Defaults to post-`convertUnit` units used in `inferData.ts`:
 * - Testosterone: `ng/dL` (also supports `nmol/L`)
 * - SHBG: `nmol/L`
 * - Albumin: `g/dL` (also supports `g/L`)
 */
export function getFreeTestosteroneVermeulen(
  testosterone: number | string,
  shbg: number | string,
  albumin: number | string,
  units: VermeulenUnits = {},
): number {
  const rawT = parseFiniteNumber(testosterone)
  const rawShbg = parseFiniteNumber(shbg)
  const rawAlb = parseFiniteNumber(albumin)

  if (!Number.isFinite(rawT) || !Number.isFinite(rawShbg) || !Number.isFinite(rawAlb)) {
    return NaN
  }
  if (rawT <= 0 || rawShbg < 0 || rawAlb <= 0) {
    return NaN
  }

  const tUnit = (units.testosteroneUnit ?? 'ng/dL').trim().toLowerCase()
  const shbgUnit = (units.shbgUnit ?? 'nmol/L').trim().toLowerCase()
  const albUnit = (units.albuminUnit ?? 'g/dL').trim().toLowerCase()

  const tNmolPerL =
    tUnit === 'nmol/l' ? rawT : tUnit === 'ng/dl' ? rawT / TESTOSTERONE_NMOL_TO_NG_DL : NaN
  const shbgNmolPerL = shbgUnit === 'nmol/l' ? rawShbg : NaN
  const albGPerL = albUnit === 'g/l' ? rawAlb : albUnit === 'g/dl' ? rawAlb * 10 : NaN

  if (!Number.isFinite(tNmolPerL) || !Number.isFinite(shbgNmolPerL) || !Number.isFinite(albGPerL)) {
    return NaN
  }

  const tMolPerL = tNmolPerL * 1e-9
  const shbgMolPerL = shbgNmolPerL * 1e-9
  const albMolPerL = albGPerL / ALBUMIN_MOLAR_MASS_G_PER_MOL

  const nFactor = 1 + KA_ALBUMIN_L_PER_MOL * albMolPerL
  const a = KT_SHBG_L_PER_MOL * nFactor
  const b = nFactor + KT_SHBG_L_PER_MOL * (shbgMolPerL - tMolPerL)
  const c = -tMolPerL

  const discriminant = b * b - 4 * a * c
  if (discriminant < 0) return NaN

  const ftMolPerL = (-b + Math.sqrt(discriminant)) / (2 * a)
  return Number.isFinite(ftMolPerL) && ftMolPerL >= 0 ? ftMolPerL * 1e12 : NaN
}
