import type { Translate } from '@/shared/i18n'
import type { TrafficPoint } from './api'
import type { ChartPoint, ChartSeries } from './components/TrafficChart'

/** Ba lớp cột: thành công, lỗi 4xx, lỗi 5xx; màu lấy từ token chart của theme */
export function trafficSeries(t: Translate): ChartSeries[] {
  return [
    { key: 'success', label: t('admin.chart.success'), swatch: 'bg-chart-1', fill: 'var(--chart-1)' },
    { key: 'clientErrors', label: t('admin.chart.clientErrors'), swatch: 'bg-chart-4', fill: 'var(--chart-4)' },
    { key: 'serverErrors', label: t('admin.chart.serverErrors'), swatch: 'bg-chart-5', fill: 'var(--chart-5)' },
  ]
}

export const toChartPoints = (traffic: TrafficPoint[]): ChartPoint[] =>
  traffic.map((point) => ({
    at: point.at,
    values: { success: point.success, clientErrors: point.clientErrors, serverErrors: point.serverErrors },
  }))
