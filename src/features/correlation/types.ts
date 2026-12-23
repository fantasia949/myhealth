export interface CorrelationProps {
  target: string | null
  onClose: () => void
}

export interface BiomarkerCorrelationProps {
  biomarkerId: string | null
  onClose: () => void
}

export interface SupplementCorrelationProps {
  supplementName: string | null
  onClose: () => void
}

export interface CorrelationResult {
  name: string
  rho: number
  pValue: number
  /** Benjamini-Hochberg adjusted p-value; only set when FDR correction is active. */
  qValue?: number
  count: number
}
