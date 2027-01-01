import type { Entry } from '../../types/biomarker'

const tag: Record<string, string[]> = {
  '1-RBC': ['RBC', 'MCV', 'MCH', 'Hb', 'MCHC', 'HCT', 'RDW-CV', 'RDW-SD', 'Reticulocyte'],
  '2-Metabolic': [
    'Insulin',
    'Glucose',
    'HbA1c',
    'HOMA-IR',
    'HOMA1-IR',
    'HOMA2-IR',
    'HOMA-S(%S)',
    'HOMA-B(%B)',
    'Ketone',
    'Uric',
    'Weight',
    'Homocysteine',
  ],
  '3-Liver': [
    'GGT',
    'AST',
    'ALP',
    'ALT',
    'HCV Ab',
    'HBsAg',
    'HBsAb định lượng',
    'Bilirubin toàn phần',
    'Bilirubin trực tiếp',
    'Bilirubin gián tiếp',
    'Albumin',
    'Protein Total',
    'LDH',
  ],
  '4-Lipid': [
    'HDL',
    'LDL',
    'VLDL',
    'Cholesterol',
    'Triglyceride',
    'TG / HDL',
    'LDL / HDL',
    'Lipoprotein - APO-B',
    'Total Choles / HDL',
  ],
  '5-Hormone': [
    'T3',
    'TSH',
    'FT3',
    'FT4',
    'Vitamin D Total',
    'Testosterone',
    'Free Testosterone - cFT',
    'Cortisol',
    'DHEA.SO4',
    'SHBG',
    'LH',
    'FSH',
    'Estradiol',
  ],
  '6-Kidney': [
    'Ure',
    'Creatinin',
    'eGFR',
    'eGFR-Cystatin-C',
    'eGFR (Creatinin-Cystatin C máu)',
    'BUN',
    'Cystatin C',
  ],
  '7-Platelet': [
    'PLT',
    'MPV',
    'PCT',
    'PDW',
    '% Các TB non lớn',
    'SL TB non lớn',
    'SL tiểu cầu KT lớn',
    'Fibrinogen',
    'INR',
    'TG Quick',
    'Prothrombin',
    'P-LCR',
    'P-LCC',
  ],
  '8-WBC': [
    'WBC',
    '% Neutrophil',
    '% Lymphocyte',
    '% Monocyte',
    '% Eosinophil',
    '% Basophil',
    '% Lympho không điển hình',
    'SL Neutrophil',
    'SL Lymphocyte',
    'SL Monocyte',
    'SL Eosinophil',
    'SL Basophil',
    'SL Lympho không điển hình',
    'Neutro / Lympho',
    'CRP-hs',
    'NLR',
    'IgM',
    'IgG',
  ],
  '9-Mineral': [
    'Magnesium',
    'Calcium',
    'Calci Ion',
    'Ferritin',
    'Tranferrin',
    'Serum iron',
    'Natri',
    'Kali',
    'Clo',
    'Phosphat',
    'Đồng',
    'Kẽm',
    'TIBC',
    'TSAT',
  ],
  'a-PhenoAge': [
    'Albumin',
    'Glucose',
    'Creatinin',
    'MCV',
    'RDW-CV',
    'CRP-hs',
    '% Lymphocyte',
    'WBC',
    'ALP',
    'Pheno age',
    'PhenoAge1',
    'PhenoAge2',
    'Age',
  ],
}

// Optimization: Replace Object.entries().reduce() and nested .forEach() array spreading
// with a classic for-loop to avoid excessive intermediate array allocations and closure creation.
const taggedDic: Record<string, string[]> = {}
for (const [tagName, entries] of Object.entries(tag)) {
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]
    if (!taggedDic[entry]) {
      taggedDic[entry] = []
    }
    taggedDic[entry].push(tagName)
  }
}

export default ([name, values, unit, extra]: Entry): Entry => {
  if (extra) {
    extra.tag = Object.hasOwn(taggedDic, name) ? [...taggedDic[name]] : ['b-Others']
  }
  return [name, values, unit, extra]
}

export const tagKeys = [...Object.keys(tag), 'b-Others']

export const tagDescription: Record<string, string> = {
  '1-RBC': 'red blood cell info',
  '2-Metabolic': 'metabolic info',
  '3-Liver': 'liver info',
  '4-Lipid': 'lipid info',
  '5-Hormone': 'hormone info',
  '6-Kidney': 'kidney info',
  '7-Platelet': 'platelet info',
  '8-WBC': 'white blood cell info',
  '9-Mineral': 'mineral info',
  'a-PhenoAge': 'phenoage info',
  'b-Others': 'other biomarker info',
}
