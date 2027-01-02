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

interface SupplementChangeGroup {
  label: string
  color: string
  items: string[]
}

export function groupSupplementChanges(rawChanges: string): SupplementChangeGroup[] {
  const increased: string[] = []
  const added: string[] = []
  const decreased: string[] = []
  const removed: string[] = []
  const beforeTest: string[] = []
  const other: string[] = []

  const tokens = rawChanges.split(',')
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i].trim()
    if (!token) continue

    if (token.startsWith('++')) {
      const name = token.slice(2).trim()
      if (name) increased.push(name)
    } else if (token.startsWith('--')) {
      const name = token.slice(2).trim()
      if (name) decreased.push(name)
    } else if (token.startsWith('~')) {
      const name = token.slice(1).trim()
      if (name) beforeTest.push(name)
    } else if (token.startsWith('+')) {
      const name = token.slice(1).trim()
      if (name) added.push(name)
    } else if (token.startsWith('-')) {
      const name = token.slice(1).trim()
      if (name) removed.push(name)
    } else {
      other.push(token)
    }
  }

  const groups: SupplementChangeGroup[] = [
    { label: 'Added', color: '#4ade80', items: added },
    { label: 'Increased', color: '#60a5fa', items: increased },
    { label: 'Removed', color: '#f87171', items: removed },
    { label: 'Decreased', color: '#fb923c', items: decreased },
    { label: 'Added before test', color: '#c084fc', items: beforeTest },
    { label: 'Other', color: '#9ca3af', items: other },
  ]
  return groups.filter((g) => g.items.length > 0)
}

function renderSupplementGroupsHtml(rawChanges: string): string {
  const groups = groupSupplementChanges(rawChanges)
  if (groups.length === 0) return ''
  return groups
    .map(
      (g) =>
        `<div style="margin-top:2px"><strong style="color:${g.color}">${escapeHtml(g.label)}:</strong> ${escapeHtml(g.items.join(', '))}</div>`,
    )
    .join('')
}

export function buildSupplementMarkLine(dates: readonly SupplementChangeDate[]) {
  return {
    symbol: 'none',
    silent: false,
    lineStyle: { color: '#6b7280', type: 'dashed' as const, width: 1, opacity: 0.6 },
    label: { show: false },
    tooltip: {
      formatter: (param: unknown) => {
        const raw = (param as { name?: string })?.name ?? ''
        const body = renderSupplementGroupsHtml(raw)
        return `<div style="max-width:320px;white-space:normal;color:#d1d5db;font-size:11px;line-height:1.4"><strong style="color:#f3f4f6">Supplement changes</strong>${body}</div>`
      },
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
  const body = renderSupplementGroupsHtml(changes)
  if (!body) return ''
  return `<div style="max-width:320px;white-space:normal;color:#d1d5db;margin-top:6px;padding-top:4px;border-top:1px solid rgba(75,85,99,0.5);font-size:11px;line-height:1.4"><strong style="color:#f3f4f6">Supplement changes</strong>${body}</div>`
}

export { echarts }
