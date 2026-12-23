import React from 'react'
import { CorrelationResult } from '../types'
import BipartiteCorrelationGraph from '../BipartiteCorrelationGraph'

interface GraphProps {
  supplementName: string
  correlations: CorrelationResult[]
  method?: 'spearman' | 'pearson'
}

const getSupplementNodeSize = (absRho: number) => Math.max(15, absRho * 50)
const getSupplementEdgeWidth = (absRho: number) => Math.max(1, Math.pow(absRho, 2) * 10)

const SupplementCorrelationGraph = React.memo(
  ({ supplementName, correlations, method = 'spearman' }: GraphProps) => (
    <BipartiteCorrelationGraph
      centerId={supplementName}
      centerPrefix="supplement"
      targetPrefix="biomarker"
      correlations={correlations}
      method={method}
      ariaLabel={`Biomarker correlation graph for ${supplementName}`}
      wrapperClassName="w-full h-full"
      repulsion={200}
      edgeLength={100}
      edgeOpacity={0.8}
      targetLabelColor="#aaa"
      getNodeSize={getSupplementNodeSize}
      getEdgeWidth={getSupplementEdgeWidth}
    />
  ),
)

export default SupplementCorrelationGraph
