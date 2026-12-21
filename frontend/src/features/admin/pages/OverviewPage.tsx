import { useQuery } from '@tanstack/react-query'
import { Eye, MessageSquareWarning, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router-dom'

import { useT } from '@/shared/i18n'
import { adminErrorMessage, adminKeys, adminRequests } from '../api'
import { IncidentList } from '../components/IncidentList'
import { IpStatusBadge, Loading, Note, Section, Stat, Table } from '../components/Bits'
import { RangePicker } from '../components/RangePicker'
import { TrafficChart } from '../components/TrafficChart'
import { toChartPoints, trafficSeries } from '../chartData'
import { IpLink, RoutesTable } from '../components/TrafficParts'
import { formatCount, formatMs, formatRange, formatRelative, percent } from '../format'
import { LIVE_REFRESH_MS, useHourRange } from '../hooks'

export function OverviewPage() {
  const t = useT()
  const [hours, setHours] = useHourRange()
  const { data, error, isPending } = useQuery({
    queryKey: adminKeys.overview(hours),
    queryFn: () => adminRequests.overview(hours),
    refetchInterval: LIVE_REFRESH_MS,
    placeholderData: (previous) => previous,
  })

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('admin.overview.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('admin.overview.subtitle', { range: formatRange(hours) })}</p>
          {data?.yourIp && (
            <p className="mt-1 text-xs text-muted-foreground">
              {t('admin.overview.yourIp')} <span className="font-mono text-foreground">{data.yourIp}</span>
            </p>
          )}
        </div>
        <RangePicker value={hours} onChange={setHours} />
      </div>

      {isPending && <Loading />}
      {error && <Note tone="error">{adminErrorMessage(error)}</Note>}

      {data && (
        <>
          {data.proxySuspected && (
            <div role="alert" className="flex gap-2 rounded-2xl bg-destructive/10 px-4 py-3 text-sm">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
              <p>
                <span className="font-medium">{t('admin.overview.proxyTitle')}</span> {t('admin.overview.proxyText')}
              </p>
            </div>
          )}

          {(data.mode === 'Observe' || !data.discordConfigured) && (
            <div className="flex flex-col gap-2 rounded-2xl bg-highlight/10 px-4 py-3 text-sm">
              {data.mode === 'Observe' && (
                <p className="flex gap-2">
                  <Eye className="mt-0.5 size-4 shrink-0 text-highlight" aria-hidden="true" />
                  <span>
                    {t('admin.overview.observeNote')}{' '}
                    <Link to="/admin/settings" className="font-medium underline underline-offset-4">
                      {t('admin.overview.openSettings')}
                    </Link>
                  </span>
                </p>
              )}
              {!data.discordConfigured && (
                <p className="flex gap-2">
                  <MessageSquareWarning className="mt-0.5 size-4 shrink-0 text-highlight" aria-hidden="true" />
                  {t('admin.overview.discordMissing')}
                </p>
              )}
            </div>
          )}

          <dl className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4">
            <Stat label={t('admin.stat.requests')} value={formatCount(data.totals.requests)} hint={t('admin.stat.avg', { value: formatMs(data.totals.avgMs) })} />
            <Stat
              label={t('admin.stat.clientErrors')}
              value={`${percent(data.totals.clientErrors, data.totals.requests)}%`}
              hint={formatCount(data.totals.clientErrors)}
              tone={percent(data.totals.clientErrors, data.totals.requests) >= 25 ? 'warning' : undefined}
            />
            <Stat
              label={t('admin.stat.serverErrors')}
              value={formatCount(data.totals.serverErrors)}
              tone={data.totals.serverErrors > 0 ? 'danger' : undefined}
            />
            <Stat label={t('admin.stat.blockedRequests')} value={formatCount(data.totals.blocked)} hint={t('admin.stat.activeBlocks', { count: data.activeBlocks })} />
            <Stat
              label={t('admin.stat.openIncidents')}
              value={formatCount(data.openIncidents)}
              hint={t('admin.stat.incidentsInRange', { count: data.incidentsInWindow })}
              tone={data.openIncidents > 0 ? 'danger' : undefined}
            />
            <Stat label={t('admin.stat.events')} value={formatCount(data.events.total)} hint={t('admin.stat.eventsNew', { day: data.events.createdLast24h, week: data.events.createdLast7d })} />
            <Stat label={t('admin.stat.openEvents')} value={formatCount(data.events.open)} hint={t('admin.stat.finalizedEvents', { count: data.events.finalized })} />
            <Stat label={t('admin.stat.participants')} value={formatCount(data.events.participants)} />
          </dl>

          <Section title={t('admin.overview.traffic')}>
            <TrafficChart points={toChartPoints(data.traffic)} series={trafficSeries(t)} hours={hours} label={t('admin.overview.traffic')} />
          </Section>

          <div className="grid gap-10 lg:grid-cols-2">
            <Section
              title={t('admin.overview.topIps')}
              action={
                <Link to="/admin/ips" className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                  {t('admin.overview.seeAll')}
                </Link>
              }
            >
              {data.topIps.length === 0 ? (
                <Note>{t('admin.ips.empty')}</Note>
              ) : (
                <Table head={[t('admin.ips.ip'), t('admin.ips.requests'), t('admin.ips.errors'), t('admin.ips.lastSeen')]} className="[&_table]:min-w-[24rem]">
                  {data.topIps.map((ip) => (
                    <tr key={ip.ip}>
                      <td className="py-2 pr-4">
                        <span className="flex items-center gap-2">
                          <IpLink ip={ip.ip} />
                          <IpStatusBadge status={ip.status} />
                        </span>
                      </td>
                      <td className="py-2 pr-4 tabular-nums">{formatCount(ip.requests)}</td>
                      <td className="py-2 pr-4 tabular-nums">{formatCount(ip.clientErrors + ip.blocked)}</td>
                      <td className="py-2 text-muted-foreground">{formatRelative(ip.lastSeen)}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Section>

            <Section
              title={t('admin.overview.recentIncidents')}
              action={
                <Link to="/admin/incidents" className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                  {t('admin.overview.seeAll')}
                </Link>
              }
            >
              {data.recentIncidents.length === 0 ? <Note>{t('admin.incidents.empty')}</Note> : <IncidentList incidents={data.recentIncidents} compact />}
            </Section>
          </div>

          <Section title={t('admin.overview.topRoutes')}>
            {data.topRoutes.length === 0 ? <Note>{t('admin.routes.empty')}</Note> : <RoutesTable routes={data.topRoutes} />}
          </Section>
        </>
      )}
    </div>
  )
}
