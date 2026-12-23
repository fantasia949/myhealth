export type CbcPanel = 'RBC' | 'Platelet' | 'WBC'

export const CBC_EPOCH_V1_ID = 'cbc_v1'
export const CBC_EPOCH_V2_ID = 'cbc_v2'
export const CBC_CHANGE_DATE = '2025-12-28'
export const CBC_CHANGE_DISPLAY_DATE = '2025/12/28'
export const CBC_CHANGE_LABEL = 'Đổi hệ máy CBC / Tham chiếu mới'
export const CBC_V1_EFFECTIVE_TO = '2025-12-27'

export interface AssayEpochDefinition {
  id: string
  label: string
  effectiveFrom?: string
  effectiveTo?: string
  panels: readonly CbcPanel[]
  description: string
}

export interface EffectiveReferenceRange {
  epochId: string
  min: number
  max: number
  effectiveFrom?: string
  effectiveTo?: string
  verified: boolean
}

export interface IncompatibleTransition {
  fromEpoch: string
  toEpoch: string
  reason: string
}

export interface BiomarkerAssayMeta {
  panel: CbcPanel
  epochs: readonly EffectiveReferenceRange[]
  referenceRangeVerified: boolean
  incompatibleRawScale?: boolean
  incompatibleTransitions?: readonly IncompatibleTransition[]
  note?: string
}

export const CBC_ASSAY_EPOCHS: readonly AssayEpochDefinition[] = [
  {
    id: CBC_EPOCH_V1_ID,
    label: 'CBC v1 (< 2025-12-28)',
    effectiveTo: CBC_V1_EFFECTIVE_TO,
    panels: ['RBC', 'Platelet', 'WBC'],
    description:
      'Legacy CBC analyzer regime through 2025-11-20 (integer MCV, 2-decimal % Neutrophil).',
  },
  {
    id: CBC_EPOCH_V2_ID,
    label: 'CBC v2 (>= 2025-12-28)',
    effectiveFrom: CBC_CHANGE_DATE,
    panels: ['RBC', 'Platelet', 'WBC'],
    description:
      'New CBC analyzer regime starting 2025-12-28 (1-decimal MCV and % Neutrophil, updated reference intervals).',
  },
] as const

function buildCbcEpochs(
  v1: readonly [number, number],
  v2: readonly [number, number],
  verified: boolean,
): readonly EffectiveReferenceRange[] {
  return [
    {
      epochId: CBC_EPOCH_V1_ID,
      min: v1[0],
      max: v1[1],
      effectiveTo: CBC_V1_EFFECTIVE_TO,
      verified,
    },
    {
      epochId: CBC_EPOCH_V2_ID,
      min: v2[0],
      max: v2[1],
      effectiveFrom: CBC_CHANGE_DATE,
      verified,
    },
  ]
}

/**
 * Verified CBC reference-range transitions confirmed from original lab reports.
 * Only these 8 biomarkers have `referenceRangeVerified: true`.
 */
export const VERIFIED_CBC_ASSAY_META: Record<string, BiomarkerAssayMeta> = {
  'RDW-CV': {
    panel: 'RBC',
    epochs: buildCbcEpochs([10, 16.5], [11.5, 14.5], true),
    referenceRangeVerified: true,
    note: 'Narrowed upper bound and changed RDW-CV/RDW-SD algorithm relationship.',
  },
  'RDW-SD': {
    panel: 'RBC',
    epochs: buildCbcEpochs([35, 56], [39.9, 52.2], true),
    referenceRangeVerified: true,
    note: 'Narrowed interval; baseline shifted from ~43.3 to ~45.4–46.8 fL.',
  },
  MCV: {
    panel: 'RBC',
    epochs: buildCbcEpochs([85, 95], [80, 100], true),
    referenceRangeVerified: true,
    note: 'Reference width doubled; format changed from integer to 1 decimal place.',
  },
  PLT: {
    panel: 'Platelet',
    epochs: buildCbcEpochs([150, 450], [150, 450], true),
    referenceRangeVerified: true,
    note: 'Reference interval unchanged across analyzer change.',
  },
  MPV: {
    panel: 'Platelet',
    epochs: buildCbcEpochs([4, 11], [7, 12], true),
    referenceRangeVerified: true,
    note: 'Entire reference interval shifted upward.',
  },
  'P-LCR': {
    panel: 'Platelet',
    epochs: buildCbcEpochs([20, 58], [19.7, 42.4], true),
    referenceRangeVerified: true,
    note: 'Upper bound dropped sharply.',
  },
  PDW: {
    panel: 'Platelet',
    epochs: buildCbcEpochs([15.5, 18.9], [9.8, 15.2], true),
    referenceRangeVerified: true,
    incompatibleRawScale: true,
    incompatibleTransitions: [
      {
        fromEpoch: CBC_EPOCH_V1_ID,
        toEpoch: CBC_EPOCH_V2_ID,
        reason:
          'Non-overlapping reference intervals indicate an incompatible raw scale/definition.',
      },
    ],
    note: 'Non-overlapping reference ranges (15.5–18.9 vs 9.8–15.2); raw pooled correlations are blocked.',
  },
  PCT: {
    panel: 'Platelet',
    epochs: buildCbcEpochs([0.1, 1.0], [0.19, 0.36], true),
    referenceRangeVerified: true,
    note: 'Reference interval narrowed more than 5x.',
  },
}

/**
 * Remaining hematology CBC biomarkers affected by the 2025-12-28 analyzer switch
 * whose per-era lab reference intervals have NOT yet been verified from original reports.
 * Existing dashboard ranges from `src/processors/post/range.ts` are preserved with `verified: false`.
 */
const UNVERIFIED_CBC_BIOMARKER_PANELS: Record<string, CbcPanel> = {
  RBC: 'RBC',
  Hb: 'RBC',
  HCT: 'RBC',
  MCH: 'RBC',
  MCHC: 'RBC',
  'SL tiểu cầu KT lớn': 'Platelet',
  WBC: 'WBC',
  '% Neutrophil': 'WBC',
  '% Lymphocyte': 'WBC',
  '% Monocyte': 'WBC',
  '% Eosinophil': 'WBC',
  '% Basophil': 'WBC',
  '% Lympho không điển hình': 'WBC',
  '% Các TB non lớn': 'WBC',
  'SL Neutrophil': 'WBC',
  'SL Lymphocyte': 'WBC',
  'SL Monocyte': 'WBC',
  'SL Eosinophil': 'WBC',
  'SL Basophil': 'WBC',
  'SL Lympho không điển hình': 'WBC',
  'SL TB non lớn': 'WBC',
}

export const VERIFIED_CBC_BIOMARKER_NAMES: readonly string[] = Object.keys(VERIFIED_CBC_ASSAY_META)

export const UNVERIFIED_CBC_BIOMARKER_NAMES: readonly string[] = Object.keys(
  UNVERIFIED_CBC_BIOMARKER_PANELS,
)

export const ALL_CBC_EPOCH_BIOMARKER_NAMES: readonly string[] = [
  ...VERIFIED_CBC_BIOMARKER_NAMES,
  ...UNVERIFIED_CBC_BIOMARKER_NAMES,
]

/**
 * Normalizes supported date strings (`YYYY-MM-DD`, `YYYY/MM/DD`, `YYMMDD`) to ISO `YYYY-MM-DD`.
 */
export function normalizeIsoDate(dateStr: string): string {
  const trimmed = dateStr.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  if (/^\d{4}\/\d{2}\/\d{2}$/.test(trimmed)) return trimmed.replaceAll('/', '-')
  if (/^\d{6}$/.test(trimmed)) {
    return `20${trimmed.slice(0, 2)}-${trimmed.slice(2, 4)}-${trimmed.slice(4, 6)}`
  }
  return trimmed
}

export function isCbcEpochBiomarker(biomarkerName: string): boolean {
  return (
    Object.hasOwn(VERIFIED_CBC_ASSAY_META, biomarkerName) ||
    Object.hasOwn(UNVERIFIED_CBC_BIOMARKER_PANELS, biomarkerName)
  )
}

export function hasAssayEpochs(biomarkerName: string): boolean {
  return isCbcEpochBiomarker(biomarkerName)
}

export function getAssayMeta(
  biomarkerName: string,
  fallbackRange?: readonly [number, number],
): BiomarkerAssayMeta | undefined {
  if (Object.hasOwn(VERIFIED_CBC_ASSAY_META, biomarkerName)) {
    return VERIFIED_CBC_ASSAY_META[biomarkerName]
  }
  if (Object.hasOwn(UNVERIFIED_CBC_BIOMARKER_PANELS, biomarkerName)) {
    const panel = UNVERIFIED_CBC_BIOMARKER_PANELS[biomarkerName]
    const epochs: readonly EffectiveReferenceRange[] = fallbackRange
      ? buildCbcEpochs(fallbackRange, fallbackRange, false)
      : []
    return {
      panel,
      epochs,
      referenceRangeVerified: false,
    }
  }
  return undefined
}

export function isIncompatibleRawScale(biomarkerName: string): boolean {
  return (
    Object.hasOwn(VERIFIED_CBC_ASSAY_META, biomarkerName) &&
    Boolean(VERIFIED_CBC_ASSAY_META[biomarkerName].incompatibleRawScale)
  )
}

export function getEpochForDate(biomarkerName: string, date: string): string | undefined {
  if (!isCbcEpochBiomarker(biomarkerName)) return undefined
  const iso = normalizeIsoDate(date)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined
  return iso >= CBC_CHANGE_DATE ? CBC_EPOCH_V2_ID : CBC_EPOCH_V1_ID
}

export function getReferenceRangeForDate(
  biomarkerName: string,
  date: string,
  fallbackRange?: readonly [number, number],
): EffectiveReferenceRange | undefined {
  const meta = getAssayMeta(biomarkerName, fallbackRange)
  if (!meta || meta.epochs.length === 0) return undefined
  const iso = normalizeIsoDate(date)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined

  for (let i = 0; i < meta.epochs.length; i++) {
    const epoch = meta.epochs[i]
    const afterStart = !epoch.effectiveFrom || iso >= epoch.effectiveFrom
    const beforeEnd = !epoch.effectiveTo || iso <= epoch.effectiveTo
    if (afterStart && beforeEnd) {
      return epoch
    }
  }
  return undefined
}
