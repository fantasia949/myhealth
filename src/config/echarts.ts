import * as echarts from 'echarts/core'
import { escapeHtml } from '../utils/escapeHtml'
import {
  BarChart,
  BoxplotChart,
  GraphChart,
  HeatmapChart,
  LineChart,
  ParallelChart,
  RadarChart,
  ScatterChart,
} from 'echarts/charts'
import {
  AxisPointerComponent,
  BrushComponent,
  DatasetComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  ParallelComponent,
  PolarComponent,
  RadarComponent,
  TitleComponent,
  ToolboxComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([
  BarChart,
  BoxplotChart,
  GraphChart,
  HeatmapChart,
  LineChart,
  ParallelChart,
  RadarChart,
  ScatterChart,
  AxisPointerComponent,
  BrushComponent,
  DatasetComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  ParallelComponent,
  PolarComponent,
  RadarComponent,
  TitleComponent,
  ToolboxComponent,
  TooltipComponent,
  VisualMapComponent,
  CanvasRenderer,
])

export const DARK_TOOLTIP_STYLE = {
  backgroundColor: '#111111',
  borderColor: '#3a3a3a80',
  textStyle: { color: '#f0f0f0' },
} as const

export const SAVE_AS_IMAGE_TOOLBOX = {
  right: 8,
  top: 0,
  feature: {
    saveAsImage: {
      title: 'Save PNG',
      backgroundColor: '#111111',
      pixelRatio: 2,
      iconStyle: { borderColor: '#9ca3af' },
      emphasis: { iconStyle: { borderColor: '#ffffff' } },
    },
  },
} as const

export interface SupplementChangeDate {
  xAxis: string
  name: string
}

export function buildSupplementMarkLine(dates: readonly SupplementChangeDate[]) {
  return {
    symbol: 'none',
    silent: false,
    lineStyle: { color: '#6b7280', type: 'dashed' as const, width: 1, opacity: 0.6 },
    label: { show: false },
    tooltip: {
      formatter: (param: unknown) =>
        `<strong>Supplement change</strong><br/>${escapeHtml((param as { name?: string })?.name ?? '')}`,
    },
    data: [...dates],
  }
}

export function buildSupplementChangeMap(
  dates: readonly SupplementChangeDate[],
): Map<string, string> {
  const map = new Map<string, string>()
  for (let i = 0; i < dates.length; i++) {
    const { xAxis, name } = dates[i]
    if (!xAxis || !name) continue
    const prev = map.get(xAxis)
    map.set(xAxis, prev ? `${prev}, ${name}` : name)
  }
  return map
}

export function formatSupplementChangesTooltip(
  date: string,
  suppChangesByDate: ReadonlyMap<string, string>,
): string {
  const changes = suppChangesByDate.get(date)
  if (!changes) return ''
  return `<div style="max-width:300px;white-space:normal;color:#d1d5db;margin-top:6px;padding-top:4px;border-top:1px solid rgba(75,85,99,0.5);font-size:11px;line-height:1.35"><strong style="color:#f3f4f6">Supplement changes:</strong> ${escapeHtml(changes)}</div>`
}

export { echarts }
