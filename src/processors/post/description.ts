import type { Entry } from '../../types/biomarker'

const description: Record<string, string> = {
  Glucose: 'Glucose blood',
  Uric: 'Uric acid blood',
  Albumin: 'Albumin blood',
  Calcium: 'Calcium blood',
  'Vitamin D Total': 'Vitamin D',
  'Bilirubin toàn phần': 'Bilirubin toàn phần',
  'Bilirubin trực tiếp': 'Bilirubin trực tiếp',
  'Bilirubin gián tiếp': 'Bilirubin gián tiếp',
  'HBsAb định lượng': 'HBsAb',
  'HCV Ab': 'HCV Ab',
  ALP: 'Alkaline Phosphatase',
  Ure: 'Ure blood',
  Creatinin: 'Creatinin blood',
  eGFR: 'Estimated GFR (Cockcroft-Gault CrCl: (140 - Age) * Weight / (72 * Creatinine))',
  BUN: 'Blood Urea Nitrogen',
  RBC: 'Số lượng hồng cầu',
  Hb: 'Hemoglobin',
  HCT: 'Hematocrit: Hb * 3',
  MCV: 'Mean Corpuscular Volume: (HCT / RBC) * 10',
  MCH: 'Mean Corpuscular Hemoglobin: (Hb / RBC) * 10',
  MCHC: 'Mean Corpuscular Hemoglobin Concentration: (Hb / HCT) * 100',
  'RDW-CV': 'Red Blood Cell Distribution: (RDW-SD / MCV) * 100 (approx.)',
  PLT: 'Số lượng tiểu cầu',
  MPV: 'Thể tích trung bình TC',
  PCT: 'Thể tích khối tiểu cầu',
  PDW: 'Độ phân bố TC',
  WBC: 'Số lượng bạch cầu',
  'RDW-SD': 'Độ phân bố HC',
  NLR: '% Neutrophil / % Lymphocyte',
  VLDL: 'Triglyceride / 5',
  LDL: 'Total Cholesterol - HDL - VLDL',
  'Free Testosterone - cFT': 'Vermeulen (1999) from Testosterone, SHBG, and Albumin',
}

// https://drjockers.com/functional-blood-analysis/

export default (entry: Entry): Entry => {
  const [name, _values, _unit, extra] = entry
  if (Object.hasOwn(description, name) && extra) {
    extra.description = description[name]
  }
  return entry
}
