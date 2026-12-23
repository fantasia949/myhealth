import React from 'react'
import { CorrelationResult } from '../types'
import BipartiteCorrelationGraph from '../BipartiteCorrelationGraph'

interface GraphProps {
  biomarkerId: string
  correlations: CorrelationResult[]
  method?: 'spearman' | 'pearson'
}

const getBiomarkerNodeSize = (absRho: number) => 10 + Math.pow(absRho, 2) * 80
const getBiomarkerEdgeWidth = (absRho: number) => 1 + Math.pow(absRho, 2) * 8

const BiomarkerCorrelationGraph = React.memo(
  ({ biomarkerId, correlations, method = 'spearman' }: GraphProps) => (
    <BipartiteCorrelationGraph
      centerId={biomarkerId}
      centerPrefix="biomarker"
      targetPrefix="supplement"
      correlations={correlations}
      method={method}
      ariaLabel={`Supplement correlation graph for ${biomarkerId}`}
      wrapperClassName="w-full h-[500px] border border-gray-700 rounded bg-dark-bg/50 mt-4 overflow-hidden relative"
      repulsion={260}
      edgeLength={110}
      edgeOpacity={0.75}
      targetLabelColor="#a3a3a3"
      getNodeSize={getBiomarkerNodeSize}
      getEdgeWidth={getBiomarkerEdgeWidth}
    />
  ),
)

export default BiomarkerCorrelationGraph
