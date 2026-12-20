import { parseFiniteNumber } from '../stats'

const parse = (val: number | string): number => parseFiniteNumber(val)

// https://www.longevityadvice.com/free-biological-age-calculator/
export function getPhenotypicAge(
  albumin: number | string,
  creatinine: number | string,
  glucose: number | string,
  crp: number | string,
  lymphocytePercent: number | string,
  mcv: number | string,
  rdw: number | string,
  alkalinePhosphatase: number | string,
  whiteBloodCellCount: number | string,
  chronologicalAge: number | string,
) {
  const alb = parse(albumin) * 10
  // g/L
  const creat = parse(creatinine) * 88.401
  // umol/L
  const gluc = parse(glucose) * 0.0555
  // mmol/L
  const crpVal = parse(crp)
  if (!Number.isFinite(crpVal) || crpVal <= 0) {
    return NaN
  }
  const c_rp = Math.log(crpVal * 0.1)
  // Constants
  const b0 = -19.9067
  const bAlbumin = -0.0336
  const bCreatinine = 0.0095
  const bGlucose = 0.1953
  const bCrp = 0.0954
  const bLymphocytePercent = -0.012
  const bMcv = 0.0268
  // RDW has the largest coefficient (highest theoretical impact), but observed correlation may be lower depending on data distribution and interaction with Age.
  const bRdw = 0.3306
  const bAlkalinePhosphatase = 0.00188
  const bWhiteBloodCellCount = 0.0554
  const bChronologicalAge = 0.0804

  const lymph = parse(lymphocytePercent)
  const mean_cv = parse(mcv)
  const r_dw = parse(rdw)
  const alp = parse(alkalinePhosphatase)
  const wbc = parse(whiteBloodCellCount)
  const age = parse(chronologicalAge)

  // XB calculation
  const xb =
    b0 +
    bAlbumin * alb +
    bCreatinine * creat +
    bGlucose * gluc +
    bCrp * c_rp +
    bLymphocytePercent * lymph +
    bMcv * mean_cv +
    bRdw * r_dw +
    bAlkalinePhosphatase * alp +
    bWhiteBloodCellCount * wbc +
    bChronologicalAge * age

  // Exact simplification of alpha + ln(beta * ln(1 - M)) / 0.09165 where
  // ln(1 - M) = (gamma * exp(xb)) / lambda avoids catastrophic cancellation / NaN for extreme xb.
  const gamma = -1.51714
  const lambda = 0.0076927
  const alpha = 141.50225
  const beta = -0.00553
  const logCoeff = Math.log((beta * gamma) / lambda)
  const phenoAge = alpha + (logCoeff + xb) / 0.09165

  return Number.isFinite(phenoAge) ? phenoAge : NaN
}

export function getPhenotypicAge2(
  albumin: number | string,
  creatinine: number | string,
  glucose: number | string,
  cReactiveProtein: number | string,
  lymphocytePercent: number | string,
  meanCellVolume: number | string,
  redBloodCellDistributionWidth: number | string,
  alkalinePhosphatase: number | string,
  whiteBloodCellCount: number | string,
  ageInput: number | string,
) {
  // Convert biomarker inputs
  const albumin_g_L = parse(albumin) * 10
  const creatinine_umol_L = parse(creatinine) * 88.401
  const glucose_mmol_L = parse(glucose) * 0.0555
  const crpVal = parse(cReactiveProtein)

  if (!Number.isFinite(crpVal) || crpVal <= 0) {
    return NaN
  }
  const crp_ln = Math.log(crpVal * 0.1)

  const b0 = -19.9067

  const lymph = parse(lymphocytePercent)
  const mean_cv = parse(meanCellVolume)
  const r_dw = parse(redBloodCellDistributionWidth)
  const alp = parse(alkalinePhosphatase)
  const wbc = parse(whiteBloodCellCount)
  const age = parse(ageInput)

  // Calculate weighted terms
  const term_albumin = albumin_g_L * -0.0336
  const term_creatinine = creatinine_umol_L * 0.0095
  const term_glucose = glucose_mmol_L * 0.1953
  const term_crp = crp_ln * 0.0954
  const term_lymphocyte = lymph * -0.012
  const term_mean_cell_volume = mean_cv * 0.0268
  const term_red_cell_dist_width = r_dw * 0.3306
  const term_alkaline_phosphatase = alp * 0.00188
  const term_white_blood_cell_count = wbc * 0.0554
  const term_age = age * 0.0804

  // Calculate the linear combination (LinComb)
  const xb =
    term_albumin +
    term_creatinine +
    term_glucose +
    term_crp +
    term_lymphocyte +
    term_mean_cell_volume +
    term_red_cell_dist_width +
    term_alkaline_phosphatase +
    term_white_blood_cell_count +
    term_age +
    b0

  // Exact closed-form simplification avoiding M = 1 - exp(...) / ln(1 - M) precision loss
  const gamma = 0.0076927
  const t_months = 120
  const logCoeff = Math.log((0.00553 * (Math.exp(gamma * t_months) - 1)) / gamma)
  const ptypic_age = 141.50225 + (logCoeff + xb) / 0.09165

  // Empirical logistic rescaling for DNAm PhenoAge (non-monotonic only at extreme ages > 130)
  const dnam_phenoage = ptypic_age / (1 + 1.28047 * Math.exp(0.0344329 * (-182.344 + ptypic_age)))

  return Number.isFinite(dnam_phenoage) ? dnam_phenoage : NaN
}
