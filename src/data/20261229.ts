import type { RawEntry } from '../types/biomarker'
import { UpdateNote } from '../types/notes'
export default {
  entries: [
    [
        "Số lượng hồng cầu (RBC)",
        "4.93",
        "Tera/L"
    ],
    [
        "Lượng huyết sắc tố (Hb)",
        "14.9",
        "g/dL"
    ],
    [
        "Thể tích khối hồng cầu (HCT)",
        "43.8",
        "%"
    ],
    [
        "Thể tích trung bình HC (MCV)",
        "88.8",
        "fL"
    ],
    [
        "Lượng Hb trung bình HC (MCH)",
        "30.2",
        "pg"
    ],
    [
        "Nồng độ Hb trung bình HC (MCHC)",
        "34.0",
        "g/dL"
    ],
    [
        "Độ phân bố HC (RDW-CV)",
        "13.5",
        "%"
    ],
    [
        "Độ phân bố HC (RDW-SD)",
        "46.5",
        "fL"
    ],
    [
        "Số lượng tiểu cầu (PLT)",
        "107",
        "G/"
    ],
    [
        "Thể tích trung bình TC (MPV)",
        "12.5",
        "f"
    ],
    [
        "Thể tích khối tiểu cầu (PCT)",
        "0.134",
        ""
    ],
    [
        "Số lượng tiểu cầu có KT lớn",
        "44",
        "Giga/L"
    ],
    [
        "Tỉ lệ tiểu cầu có KT lớn",
        "41.5",
        "%"
    ],
    [
        "Độ phân bố TC (PDW)",
        "16.6",
        ""
    ],
    [
        "Số lượng bạch cầu (WBC)",
        "3.70",
        "G/L"
    ],
    [
        "Tỷ lệ % bạch cầu trung tính",
        "54.5",
        "%"
    ],
    [
        "Tỷ lệ % bạch cầu Lympho",
        "40.2",
        "%"
    ],
    [
        "Tỷ lệ % bạch cầu Mono",
        "5.2",
        "%"
    ],
    [
        "Tỷ lệ % bạch cầu ái toan",
        "0.0",
        ""
    ],
    [
        "Tỷ lệ % bạch cầu ái kiềm",
        "0.1",
        "%"
    ],
    [
        "Số lượng bạch cầu trung tính",
        "2.02",
        "G/L"
    ],
    [
        "Số lượng bạch cầu Lympho",
        "1.49",
        "G/L"
    ],
    [
        "Số lượng bạch cầu Mono",
        "0.19",
        "G/L"
    ],
    [
        "Số lượng bạch cầu ái toan",
        "0.00",
        "Giga/L"
    ],
    [
        "Số lượng bạch cầu ái kiềm",
        "0.00",
        "Giga/L"
    ],
    [
        "Hồng cầu mạng lưới",
        "2.1",
        "%"
    ],
    [
        "HbA1c",
        "5.25",
        "%"
    ],
    [
        "AST",
        "21.93",
        "U/L"
    ],
    [
        "ALT",
        "17.13",
        "U/L"
    ],
    [
        "Bilirubin toàn phần",
        "7.79",
        "µmol/L"
    ],
    [
        "Bilirubin trực tiếp",
        "3.05",
        "µmol/L"
    ],
    [
        "Bilirubin gián tiếp",
        "4.74",
        "µmol/L"
    ],
    [
        "Gamma GT",
        "16.20",
        "U/L"
    ],
    [
        "Protein máu",
        "66.7",
        "g/L"
    ],
    [
        "Albumin máu",
        "42.57",
        "g/L"
    ],
    [
        "Glucose máu",
        "4.72",
        "mmol/L"
    ],
    [
        "Cystatin C",
        "0.84",
        "mg/L"
    ],
    [
        "Uric acid máu",
        "289.81",
        "µmol/L"
    ],
    [
        "Triglyceride",
        "0.54",
        "mmol/L"
    ],
    [
        "Cholesterol",
        "4.46",
        "mmol/L"
    ],
    [
        "HDL-Cholesterol",
        "1.69",
        "mmol/L"
    ],
    [
        "LDL-Cholesterol",
        "2.53",
        "mmol/L"
    ],
    [
        "Sắt huyết thanh",
        "18.85",
        "µmol/L"
    ],
    [
        "Calci Ion",
        "1.12",
        "mmol/L"
    ],
    [
        "Alkaline Phosphatase",
        "46.63",
        "U/L"
    ],
    [
        "eGFR-Cystatinc-c",
        "107",
        "ml/phút/1.73m²"
    ],
    [
        "CRP-hs",
        "0.37",
        "mg/L"
    ],
    [
        "Ketone/Máu",
        "0.100",
        "mmol/L"
    ],
    [
        "TSAT",
        "34.97",
        "%"
    ],
    [
        "Lipoprotein - APO-B",
        "77.17",
        "mg/dL"
    ],
    [
        "Ferritin",
        "239.6",
        "ng/mL"
    ],
    [
        "Insulin",
        "6.72",
        "µU/mL"
    ],
    [
        "FT4",
        "18.50",
        "pmol/L"
    ],
    [
        "TSH",
        "2.86",
        "µU/mL"
    ],
    [
        "Testosterone",
        "19.59",
        "nmol/L"
    ],
    [
        "DHEA.SO4",
        "3.62",
        "µg/mL"
    ],

    ['Weight', 67.4],
    ['Sleep score', 86],
  ],
  notes: <UpdateNote[]>[
    '+cynomorium-songaricum',
    '+poria-cocos',
    '+lipoic-acid',
    '+blueberry',
    '+curcumin',
    '+oyster',
    '+gac-oil',
    '-HMB',
    '+calcium-citrate',
    '++magnesium',
    '++dhea', // sang + trua
    '+curcumin' // ko nano
  ],
  review: ['curcumin + calcium-citrate lower ferritin', 'gac-oil higher albumin?'],
  plan: [
    '+astaxanthin',
    '+boswellia',
    '+l-theanine',
    '-curcumin'
  ],
} satisfies RawEntry
