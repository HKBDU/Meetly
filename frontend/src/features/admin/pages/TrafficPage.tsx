import { useQuery } from '@tanstack/react-query'

import { useT } from '@/shared/i18n'
import { adminErrorMessage, adminKeys, adminRequests } from '../api'
import { Note, Section } from '../components/Bits'
import { RangePicker } from '../components/RangePicker'
import { TrafficChart } from '../components/TrafficChart'
import { toChartPoints, trafficSeries } from '../chartData'
import { RoutesTable } from '../components/TrafficParts'
import { LIVE_REFRESH_MS, useHourRange } from '../hooks'

export function TrafficPage() {
  const t = useT()
  const [hours, setHours] = useHourRange()
  const overview = useQuery({
    queryKey: adminKeys.overview(hours),
    queryFn: () => adminRequests.overview(hours),
    refetchInterval: LIVE_REFRESH_MS,
    placeholderData: (previous) => previous,
  })
  const routes = useQuery({
    queryKey: adminKeys.routes(hours),
    queryFn: () => adminRequests.routes(hours),
    refetchInterval: LIVE_REFRESH_MS,
    placeholderData: (previous) => previous,
  })

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('admin.traffic.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('admin.traffic.subtitle')}</p>
        </div>
        <RangePicker value={hours} onChange={setHours} />
      </div>

      <Section title={t('admin.overview.traffic')}>
        {overview.error && <Note tone="error">{adminErrorMessage(overview.error)}</Note>}
        {overview.data && (
          <TrafficChart points={toChartPoints(overview.data.traffic)} series={trafficSeries(t)} hours={hours} label={t('admin.overview.traffic')} />
        )}
      </Section>

      <Section title={t('admin.traffic.routes')}>
        {routes.isPending && <Note>{t('common.loading')}</Note>}
        {routes.error && <Note tone="error">{adminErrorMessage(routes.error)}</Note>}
        {routes.data && (routes.data.length === 0 ? <Note>{t('admin.routes.empty')}</Note> : <RoutesTable routes={routes.data} />)}
      </Section>
    </div>
  )
}
