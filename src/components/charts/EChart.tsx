import ReactEChartsCore from 'echarts-for-react/lib/core'
import type { EChartsReactProps } from 'echarts-for-react'
import type { ComponentProps, Ref } from 'react'
import { echarts } from '../../config/echarts'

export type EChartInstance = ReactEChartsCore

export type EChartProps = Omit<EChartsReactProps, 'echarts'> & {
  ref?: Ref<ReactEChartsCore>
}

export default function EChart({
  ref,
  ...props
}: EChartProps & Partial<Omit<ComponentProps<typeof ReactEChartsCore>, 'echarts'>>) {
  return <ReactEChartsCore ref={ref} echarts={echarts} {...props} />
}
