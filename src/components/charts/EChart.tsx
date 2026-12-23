import ReactEChartsCore from 'echarts-for-react/lib/core'
import type { EChartsReactProps } from 'echarts-for-react'
import { useMemo, useSyncExternalStore, type ComponentProps, type Ref } from 'react'
import { echarts } from '../../config/echarts'

export type EChartInstance = ReactEChartsCore

export type EChartProps = Omit<EChartsReactProps, 'echarts'> & {
  ref?: Ref<ReactEChartsCore>
}

const getReducedMotionQuery = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null

const subscribeReducedMotion = (cb: () => void) => {
  const mq = getReducedMotionQuery()
  if (!mq) return () => {}
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}

const getReducedMotionSnapshot = () => getReducedMotionQuery()?.matches ?? false

export default function EChart({
  ref,
  option,
  ...props
}: EChartProps & Partial<Omit<ComponentProps<typeof ReactEChartsCore>, 'echarts'>>) {
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false,
  )
  const resolvedOption = useMemo(() => {
    if (!prefersReducedMotion || !option || typeof option !== 'object') return option
    return { ...option, animation: false }
  }, [option, prefersReducedMotion])

  return <ReactEChartsCore ref={ref} echarts={echarts} option={resolvedOption} {...props} />
}
