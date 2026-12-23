import { memo, useMemo } from 'react'
import { useAtomValue } from 'jotai'
import { rankedDataMapAtom } from '../../atom/dataAtom'
import EChart from './EChart'
import type {
  GridComponentOption,
  XAXisComponentOption,
  YAXisComponentOption,
  ScatterSeriesOption,
  TooltipComponentOption,
} from 'echarts'
import type { CallbackDataParams } from 'echarts/types/dist/shared'
import { CHART_PALETTE } from '../../config/chartPalette'
import { DARK_TOOLTIP_STYLE } from '../../config/echarts'
import { formattedLabels } from '../../data'
import { escapeHtml } from '../../utils/escapeHtml'

interface RankScatterMatrixProps {
  keys: string[]
}

export default memo(({ keys }: RankScatterMatrixProps) => {
  const rankedDataMap = useAtomValue(rankedDataMapAtom)

  const options = useMemo(() => {
    const numVars = keys.length
    if (numVars < 2 || numVars > 5) return null

    const datasetSource: (string | number)[][] = []
    const headerRow: (string | number)[] = ['Date']
    for (let i = 0; i < numVars; i++) {
      headerRow.push(keys[i])
    }
    datasetSource.push(headerRow)

    const rankArrays = []
    let maxLen = 0
    for (let i = 0; i < numVars; i++) {
      const arr = rankedDataMap.get(keys[i])
      rankArrays.push(arr)
      if (arr && arr.length > maxLen) {
        maxLen = arr.length
      }
    }

    if (maxLen === 0) return null

    const varMin = Array<number>(numVars).fill(Infinity)
    const varMax = Array<number>(numVars).fill(-Infinity)

    for (let i = 0; i < maxLen; i++) {
      let validInRow = 0
      const row: (string | number)[] = [formattedLabels[i] || `Point ${i}`]
      for (let j = 0; j < numVars; j++) {
        const arr = rankArrays[j]
        const val = arr ? arr[i] : NaN
        if (Number.isNaN(val) || val === null || val === undefined) {
          row.push('-')
        } else {
          validInRow++
          if (val < varMin[j]) varMin[j] = val
          if (val > varMax[j]) varMax[j] = val
          row.push(val)
        }
      }
      if (validInRow >= 2) {
        datasetSource.push(row)
      }
    }

    if (datasetSource.length <= 1) return null // Only header

    const grids: GridComponentOption[] = []
    const xAxes: XAXisComponentOption[] = []
    const yAxes: YAXisComponentOption[] = []
    const series: ScatterSeriesOption[] = []

    // Reserve outer padding so bottom X-axis and left Y-axis labels/names are not clipped on small viewports
    const marginLeft = 16
    const marginRight = 4
    const marginTop = 4
    const marginBottom = 16
    const gap = numVars > 3 ? 4 : 7
    const availWidth = 100 - marginLeft - marginRight
    const availHeight = 100 - marginTop - marginBottom
    const cellWidth = (availWidth - gap * (numVars - 1)) / numVars
    const cellHeight = (availHeight - gap * (numVars - 1)) / numVars

    for (let i = 0; i < numVars; i++) {
      for (let j = 0; j < numVars; j++) {
        const gridIndex = i * numVars + j

        // Calculate grid position using percentage
        grids.push({
          left: `${marginLeft + j * (cellWidth + gap)}%`,
          top: `${marginTop + i * (cellHeight + gap)}%`,
          width: `${cellWidth}%`,
          height: `${cellHeight}%`,
        })

        const isDiagonal = i === j
        const showXLabel = i === numVars - 1
        const showYLabel = j === 0
        const xMin = varMin[j] !== Infinity ? Math.max(0, Math.floor(varMin[j])) : 1
        const xMax = varMax[j] !== -Infinity ? Math.ceil(varMax[j]) : 1
        const yMin = varMin[i] !== Infinity ? Math.max(0, Math.floor(varMin[i])) : 1
        const yMax = varMax[i] !== -Infinity ? Math.ceil(varMax[i]) : 1

        const nameWidth = numVars <= 2 ? 140 : numVars === 3 ? 100 : 72

        xAxes.push({
          gridIndex: gridIndex,
          type: 'value',
          scale: true,
          min: xMin === xMax ? xMin - 0.5 : xMin,
          max: xMin === xMax ? xMax + 0.5 : xMax,
          name: showXLabel ? keys[j] : '',
          nameLocation: 'middle',
          nameGap: 28,
          nameTextStyle: { fontSize: 10, width: nameWidth, overflow: 'truncate' },
          splitLine: { show: false },
          axisLabel: { show: showXLabel && !isDiagonal, hideOverlap: true, fontSize: 10 },
          axisTick: { show: showXLabel && !isDiagonal },
          axisLine: { show: true, lineStyle: { color: '#666' } },
        })

        yAxes.push({
          gridIndex: gridIndex,
          type: 'value',
          scale: true,
          min: yMin === yMax ? yMin - 0.5 : yMin,
          max: yMin === yMax ? yMax + 0.5 : yMax,
          name: showYLabel ? keys[i] : '',
          nameLocation: 'middle',
          nameGap: 28,
          nameTextStyle: { fontSize: 10, width: nameWidth, overflow: 'truncate' },
          splitLine: { show: false },
          axisLabel: { show: showYLabel && !isDiagonal, hideOverlap: true, fontSize: 10 },
          axisTick: { show: showYLabel && !isDiagonal },
          axisLine: { show: true, lineStyle: { color: '#666' } },
        })

        if (i !== j) {
          series.push({
            type: 'scatter',
            xAxisIndex: gridIndex,
            yAxisIndex: gridIndex,
            encode: {
              x: j + 1, // +1 because dataset starts with Date
              y: i + 1,
              tooltip: [0, j + 1, i + 1],
            },
            itemStyle: {
              color: CHART_PALETTE[gridIndex % CHART_PALETTE.length],
              opacity: 0.7,
            },
            symbolSize: 6,
          })
        }
      }
    }

    const opt = {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'item',
        confine: true,
        ...DARK_TOOLTIP_STYLE,
        formatter: (p: CallbackDataParams | CallbackDataParams[]) => {
          const params = (Array.isArray(p) ? p[0] : p) as CallbackDataParams & {
            encode?: { x?: number[]; y?: number[] }
            value?: (string | number)[]
            marker?: string
          }
          const xIdx = params?.encode?.x?.[0]
          const yIdx = params?.encode?.y?.[0]
          if (
            Array.isArray(params?.value) &&
            typeof xIdx === 'number' &&
            typeof yIdx === 'number'
          ) {
            const date = escapeHtml(params.value[0])
            const valX = escapeHtml(params.value[xIdx])
            const valY = escapeHtml(params.value[yIdx])
            const nameX = escapeHtml(keys[xIdx - 1])
            const nameY = escapeHtml(keys[yIdx - 1])
            return `<strong>${date}</strong><br/>${params.marker ?? ''} ${nameX}: <strong>Rank ${valX}</strong><br/>${params.marker ?? ''} ${nameY}: <strong>Rank ${valY}</strong>`
          }
          return ''
        },
      } as TooltipComponentOption,
      dataset: {
        source: datasetSource,
      },
      grid: grids,
      xAxis: xAxes,
      yAxis: yAxes,
      series: series,
    }

    return opt
  }, [keys, rankedDataMap])

  if (!options) {
    if (keys.length < 2) return null
    return (
      <div
        className="w-full mt-8 px-2 sm:px-8 py-8 border-t border-gray-800 bg-dark-bg/80 backdrop-blur-sm text-center text-sm text-gray-300 rounded-lg"
        role="status"
        aria-live="polite"
      >
        No overlapping measurements available for the rank scatter matrix.
      </div>
    )
  }

  const minMatrixSize = Math.max(360, keys.length * 120)

  return (
    <div className="w-full mt-8 px-2 sm:px-8 py-4 border-t border-gray-800 bg-dark-bg/70 backdrop-blur-sm rounded-lg">
      <h3 className="text-gray-300 text-sm mb-4 text-center uppercase tracking-wider">
        Correlation Rank Scatter Matrix
      </h3>
      <div
        className="w-full overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
        tabIndex={0}
        role="region"
        aria-label={`Scrollable correlation rank scatter matrix for ${keys.join(', ')}`}
      >
        <div
          className="relative w-full max-w-[800px] aspect-square max-h-[800px] mx-auto"
          style={{ minWidth: minMatrixSize, minHeight: minMatrixSize }}
          role="img"
          aria-label={`Correlation rank scatter matrix for ${keys.join(', ')}`}
        >
          <EChart
            option={options}
            style={{ height: '100%', width: '100%' }}
            theme="dark"
            notMerge={true}
          />
        </div>
      </div>
    </div>
  )
})
