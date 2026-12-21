import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Ban, ShieldCheck, ShieldOff } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { Button } from '@/shared/components/ui'
import { useT } from '@/shared/i18n'
import { adminErrorMessage, adminKeys, adminRequests, type NewIpRule } from '../api'
import { IncidentList } from '../components/IncidentList'
import { IpStatusBadge, Note, Section, Stat } from '../components/Bits'
import { RuleDialog } from '../components/RuleDialog'
import { TrafficChart } from '../components/TrafficChart'
import { formatCount, formatDateTime, formatRelative } from '../format'
import { LIVE_REFRESH_MS } from '../hooks'

export function IpDetailPage() {
  const t = useT()
  const ip = decodeURIComponent(useParams().ip ?? '')
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<NewIpRule['kind'] | null>(null)

  const detail = useQuery({ queryKey: adminKeys.ip(ip), queryFn: () => adminRequests.ip(ip), refetchInterval: LIVE_REFRESH_MS })
  const unblock = useMutation({
    mutationFn: () => adminRequests.unblock(ip),
    onSuccess: () => {
      toast.success(t('admin.ip.unblocked', { ip }))
      void queryClient.invalidateQueries({ queryKey: adminKeys.all })
    },
    onError: (error) => toast.error(adminErrorMessage(error)),
  })

  const data = detail.data
  const series = [
    { key: 'ok', label: t('admin.chart.success'), swatch: 'bg-chart-1', fill: 'var(--chart-1)' },
    { key: 'clientErrors', label: t('admin.chart.clientErrors'), swatch: 'bg-chart-4', fill: 'var(--chart-4)' },
    { key: 'blocked', label: t('admin.chart.blocked'), swatch: 'bg-chart-5', fill: 'var(--chart-5)' },
  ]

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-4">
        <Link to="/admin/ips" className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t('admin.ip.back')}
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-2xl font-semibold tracking-tight">{ip}</h1>
            {data && <IpStatusBadge status={data.status} />}
          </div>
          {data && (
            <div className="flex flex-wrap gap-2">
              {data.status === 'blocked' ? (
                <Button variant="outline" size="sm" disabled={unblock.isPending} onClick={() => unblock.mutate()}>
                  <ShieldOff aria-hidden="true" />
                  {t('admin.ip.unblock')}
                </Button>
              ) : (
                <Button variant="destructive" size="sm" onClick={() => setDialog('block')}>
                  <Ban aria-hidden="true" />
                  {t('admin.ip.block')}
                </Button>
              )}
              {data.status !== 'allowed' && (
                <Button variant="outline" size="sm" onClick={() => setDialog('allow')}>
                  <ShieldCheck aria-hidden="true" />
                  {t('admin.ip.allow')}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {detail.isPending && <Note>{t('common.loading')}</Note>}
      {detail.error && <Note tone="error">{adminErrorMessage(detail.error)}</Note>}

      {data && (
        <>
          <dl className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <Stat label={t('admin.ips.requests')} value={formatCount(data.totals?.requests ?? 0)} hint={t('admin.ip.last14Days')} />
            <Stat label={t('admin.ips.unauthorized')} value={formatCount(data.totals?.unauthorized ?? 0)} />
            <Stat label={t('admin.ips.notFound')} value={formatCount(data.totals?.notFound ?? 0)} />
            <Stat
              label={t('admin.ips.lastSeen')}
              value={data.totals ? formatRelative(data.totals.lastSeen) : '-'}
              hint={data.totals ? formatDateTime(data.totals.lastSeen) : undefined}
            />
          </dl>

          <Section title={t('admin.ip.activity')}>
            {data.activity.length === 0 ? (
              <Note>{t('admin.ip.noActivity')}</Note>
            ) : (
              <TrafficChart
                points={data.activity.map((point) => ({
                  at: point.at,
                  values: {
                    ok: Math.max(point.requests - point.clientErrors - point.blocked, 0),
                    clientErrors: point.clientErrors,
                    blocked: point.blocked,
                  },
                }))}
                series={series}
                hours={24}
                label={t('admin.ip.activity')}
              />
            )}
          </Section>

          <Section title={t('admin.ip.rules')}>
            {data.rules.length === 0 ? (
              <Note>{t('admin.ip.noRules')}</Note>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {data.rules.map((rule) => (
                  <li key={rule.id} className="flex flex-wrap gap-x-3">
                    <span className="font-medium">{rule.kind === 'block' ? t('admin.rules.kindBlock') : t('admin.rules.kindAllow')}</span>
                    <span className="font-mono text-xs leading-5">{rule.value}</span>
                    <span className="text-muted-foreground">{rule.reason}</span>
                    <span className="text-muted-foreground">
                      {rule.expiresAt ? t('admin.ip.until', { time: formatDateTime(rule.expiresAt) }) : t('admin.rules.permanent')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title={t('admin.ip.incidents')}>
            {data.incidents.length === 0 ? <Note>{t('admin.incidents.empty')}</Note> : <IncidentList incidents={data.incidents} />}
          </Section>
        </>
      )}

      <RuleDialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)} initialValue={ip} initialKind={dialog ?? 'block'} />
    </div>
  )
}
