import type { Entry } from '../../types/biomarker'
import { BIOMARKER_DISPLAY_NAME_ALIASES } from '../../config/biomarkerDisplay'

const nameMapper: Record<string, string> = {
  'Số lượng hồng cầu (RBC)': 'RBC',
  'Gamma GT': 'GGT',
  'Glucose máu': 'Glucose',
  'Alkaline Phosphatase': 'ALP',
  'HDL-Cholesterol': 'HDL',
  'LDL-Cholesterol': 'LDL',
  'Thể tích trung bình HC (MCV)': 'MCV',
  'Lượng huyết sắc tố (Hb)': 'Hb',
  'Thể tích khối hồng cầu (HCT)': 'HCT',
  'Lượng Hb trung bình HC (MCH)': 'MCH',
  'Nồng độ Hb trung bình HC (MCHC)': 'MCHC',
  'Độ phân bố HC (RDW-CV)': 'RDW-CV',
  'Thể tích khối tiểu cầu (PCT)': 'PCT',
  'Thể tích trung bình TC (MPV)': 'MPV',
  'Độ phân bố TC (PDW)': 'PDW',
  'Số lượng bạch cầu (WBC)': 'WBC',
  'Số lượng tiểu cầu (PLT)': 'PLT',
  'Độ phân bố HC (RDW-SD)': 'RDW-SD',
  'IGF-1 miễn dịch': 'IGF-1',
  'BUN (Blood Urea Nitrogen)': 'BUN',
  'Homocysteine total': 'Homocysteine',
  'Calci máu': 'Calcium',
  'Tỷ lệ % bạch cầu trung tính': '% Neutrophil',
  'Tỷ lệ % bạch cầu Lympho': '% Lymphocyte',
  'Tỷ lệ % bạch cầu Mono': '% Monocyte',
  'Tỷ lệ % bạch cầu ái toan': '% Eosinophil',
  'Tỷ lệ % bạch cầu ái kiềm': '% Basophil',
  'Sắt huyết thanh': 'Serum iron',
  'Số lượng bạch cầu trung tính': 'SL Neutrophil',
  'Số lượng bạch cầu Lympho': 'SL Lymphocyte',
  'Số lượng bạch cầu Mono': 'SL Monocyte',
  'Số lượng bạch cầu ái toan': 'SL Eosinophil',
  'Số lượng bạch cầu ái kiềm': 'SL Basophil',
  'Protein máu': 'Protein Total',
  'Albumin máu': 'Albumin',
  'Số lượng tiểu cầu có KT lớn': 'P-LCC',
  'Ure máu': 'Ure',
  'Creatinin máu': 'Creatinin',
  'Uric acid máu': 'Uric',
  'Natri máu': 'Natri',
  'Kali máu': 'Kali',
  'Clo máu': 'Clo',
  'Ketone/Máu': 'Ketone',
  'Định lượng Cortisol máu': 'Cortisol',
  'Khả năng gắn sắt toàn phần': 'TIBC',
  'Tỉ lệ tiểu cầu có KT lớn': 'P-LCR',
  'Tỷ lệ Prothrombin': 'Prothrombin',
  'Estradiol (E2)': 'Estradiol',
  'Hồng cầu mạng lưới': 'Reticulocyte',
  ...BIOMARKER_DISPLAY_NAME_ALIASES,
}

export function normalizeBiomarkerName(name: string): string {
  return Object.hasOwn(nameMapper, name) ? nameMapper[name] : name
}

export default ([name, values, unit, extra]: Entry): Entry => {
  return [normalizeBiomarkerName(name), values, unit, extra]
}
