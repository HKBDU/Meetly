import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useDebounce } from 'use-debounce'

import { Button, Input } from '@/shared/components/ui'
import { useT } from '@/shared/i18n'
import { adminErrorMessage, adminKeys, adminRequests } from '../api'
import { IpStatusBadge, Note, Section, Table } from '../components/Bits'
import { RangePicker } from '../components/RangePicker'
import { RuleDialog } from '../components/RuleDialog'
import { IpLink } from '../components/TrafficParts'
import { formatCount, formatDateTime, formatRelative } from '../format'
import { LIVE_REFRESH_MS, useHourRange } from '../hooks'

export function IpsPage() {
  const t = useT()
  const [hours, setHours] = useHourRange()
  const [search, setSearch] = useState('')
  const [query] = useDebounce(search.trim(), 300)
  const [dialogOpen, setDialogOpen] = useState(false)

  const ips = useQuery({
    queryKey: adminKeys.ips(hours, query),
    queryFn: () => adminRequests.ips(hours, query),
    refetchInterval: LIVE_REFRESH_MS,
    placeholderData: (previous) => previous,
  })

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('admin.ips.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('admin.ips.subtitle')}</p>
        </div>
        <RangePicker value={hours} onChange={setHours} />
      </div>

      <Section
        title={t('admin.ips.activity')}
        action={
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('admin.ips.search')}
              aria-label={t('admin.ips.search')}
              className="pl-9"
              maxLength={45}
              spellCheck={false}
            />
          </div>
        }
      >
        {ips.isPending && <Note>{t('common.loading')}</Note>}
        {ips.error && <Note tone="error">{adminErrorMessage(ips.error)}</Note>}
        {ips.data &&
          (ips.data.length === 0 ? (
            <Note>{t('admin.ips.empty')}</Note>
          ) : (
            <Table
              head={[
                t('admin.ips.ip'),
                t('admin.ips.requests'),
                t('admin.ips.unauthorized'),
                t('admin.ips.notFound'),
                t('admin.ips.rateLimited'),
                t('admin.ips.blocked'),
                t('admin.ips.codes'),
                t('admin.ips.lastSeen'),
              ]}
            >
              {ips.data.map((ip) => (
                <tr key={ip.ip}>
                  <td className="py-2 pr-4">
                    <span className="flex items-center gap-2">
                      <IpLink ip={ip.ip} />
                      <IpStatusBadge status={ip.status} />
                    </span>
                  </td>
                  <td className="py-2 pr-4 tabular-nums">{formatCount(ip.requests)}</td>
                  <td className="py-2 pr-4 tabular-nums">{formatCount(ip.unauthorized)}</td>
                  <td className="py-2 pr-4 tabular-nums">{formatCount(ip.notFound)}</td>
                  <td className="py-2 pr-4 tabular-nums">{formatCount(ip.rateLimited)}</td>
                  <td className="py-2 pr-4 tabular-nums">{formatCount(ip.blocked)}</td>
                  <td className="py-2 pr-4 tabular-nums">{formatCount(ip.distinctCodes)}</td>
                  <td className="py-2 whitespace-nowrap text-muted-foreground">{formatRelative(ip.lastSeen)}</td>
                </tr>
              ))}
            </Table>
          ))}
      </Section>

      <Section
        title={t('admin.rules.title')}
        action={
          <Button size="sm" onClick={() => setDialogOpen(true)}>
            <Plus aria-hidden="true" />
            {t('admin.rules.add')}
          </Button>
        }
      >
        <RulesList />
      </Section>

      <RuleDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </div>
  )
}

function RulesList() {
  const t = useT()
  const queryClient = useQueryClient()
  const rules = useQuery({ queryKey: adminKeys.rules, queryFn: adminRequests.rules, refetchInterval: LIVE_REFRESH_MS })
  const remove = useMutation({
    mutationFn: adminRequests.deleteRule,
    onSuccess: () => {
      toast.success(t('admin.rules.removed'))
      void queryClient.invalidateQueries({ queryKey: adminKeys.all })
    },
    onError: (error) => toast.error(adminErrorMessage(error)),
  })

  if (rules.isPending) return <Note>{t('common.loading')}</Note>
  if (rules.error) return <Note tone="error">{adminErrorMessage(rules.error)}</Note>
  if (rules.data.length === 0) return <Note>{t('admin.rules.empty')}</Note>

  return (
    <Table head={[t('admin.rules.value'), t('admin.rules.kind'), t('admin.rules.reason'), t('admin.rules.expires'), '']}>
      {rules.data.map((rule) => (
        <tr key={rule.id}>
          <td className="py-2 pr-4 font-mono text-xs">{rule.value}</td>
          <td className="py-2 pr-4 whitespace-nowrap">
            {rule.kind === 'block' ? t('admin.rules.kindBlock') : t('admin.rules.kindAllow')}
            <span className="ml-1.5 text-xs text-muted-foreground">
              {rule.source === 'auto' ? t('admin.rules.sourceAuto') : t('admin.rules.sourceManual')}
            </span>
          </td>
          <td className="max-w-[20rem] py-2 pr-4 text-muted-foreground">{rule.reason}</td>
          <td className="py-2 pr-4 whitespace-nowrap text-muted-foreground">
            {rule.expiresAt ? <time title={formatDateTime(rule.expiresAt)}>{formatRelative(rule.expiresAt)}</time> : t('admin.rules.permanent')}
          </td>
          <td className="py-2 text-right">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('admin.rules.remove', { value: rule.value })}
              disabled={remove.isPending}
              onClick={() => remove.mutate(rule.id)}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </td>
        </tr>
      ))}
    </Table>
  )
}
