import { parseFiniteNumber } from '../stats'

const parse = (val: number | string): number => parseFiniteNumber(val)

// https://www.longevityadvice.com/free-biological-age-calculator/
function computePhenoAgeXb(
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
): number {
  const alb = parse(albumin) * 10 // g/L
  const creat = parse(creatinine) * 88.401 // umol/L
  const gluc = parse(glucose) * 0.0555 // mmol/L
  const crpVal = parse(crp)
  if (!Number.isFinite(crpVal) || crpVal <= 0) {
    return NaN
  }
  const c_rp = Math.log(crpVal * 0.1)

  // RDW has the largest coefficient (highest theoretical impact), but observed correlation may be lower depending on data distribution and interaction with Age.
  return (
    -19.9067 +
    -0.0336 * alb +
    0.0095 * creat +
    0.1953 * gluc +
    0.0954 * c_rp +
    -0.012 * parse(lymphocytePercent) +
    0.0268 * parse(mcv) +
    0.3306 * parse(rdw) +
    0.00188 * parse(alkalinePhosphatase) +
    0.0554 * parse(whiteBloodCellCount) +
    0.0804 * parse(chronologicalAge)
  )
}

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
  const xb = computePhenoAgeXb(
    albumin,
    creatinine,
    glucose,
    crp,
    lymphocytePercent,
    mcv,
    rdw,
    alkalinePhosphatase,
    whiteBloodCellCount,
    chronologicalAge,
  )
  if (!Number.isFinite(xb)) return NaN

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
  const xb = computePhenoAgeXb(
    albumin,
    creatinine,
    glucose,
    cReactiveProtein,
    lymphocytePercent,
    meanCellVolume,
    redBloodCellDistributionWidth,
    alkalinePhosphatase,
    whiteBloodCellCount,
    ageInput,
  )
  if (!Number.isFinite(xb)) return NaN

  // Exact closed-form simplification avoiding M = 1 - exp(...) / ln(1 - M) precision loss
  const gamma = 0.0076927
  const t_months = 120
  const logCoeff = Math.log((0.00553 * (Math.exp(gamma * t_months) - 1)) / gamma)
  const ptypic_age = 141.50225 + (logCoeff + xb) / 0.09165

  // Empirical logistic rescaling for DNAm PhenoAge (non-monotonic only at extreme ages > 130)
  const dnam_phenoage = ptypic_age / (1 + 1.28047 * Math.exp(0.0344329 * (-182.344 + ptypic_age)))

  return Number.isFinite(dnam_phenoage) ? dnam_phenoage : NaN
}
