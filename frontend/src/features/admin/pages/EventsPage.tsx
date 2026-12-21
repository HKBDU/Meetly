import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useDebounce } from 'use-debounce'

import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui'
import { useT } from '@/shared/i18n'
import { adminErrorMessage, adminKeys, adminRequests, type AdminEvent } from '../api'
import { Note, Table } from '../components/Bits'
import { ConfirmDialog } from '../components/RuleDialog'
import { formatCount, formatDateTime, formatRelative } from '../format'

const STATUSES = ['all', 'open', 'finalized', 'closed'] as const

export function EventsPage() {
  const t = useT()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [query] = useDebounce(search.trim(), 300)
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('all')
  const [page, setPage] = useState(1)
  const [pendingDelete, setPendingDelete] = useState<AdminEvent | null>(null)

  const events = useQuery({
    queryKey: adminKeys.events(query, status, page),
    queryFn: () => adminRequests.events(query, status, page),
    placeholderData: (previous) => previous,
  })
  const remove = useMutation({
    mutationFn: (shortCode: string) => adminRequests.deleteEvent(shortCode),
    onSuccess: (_, shortCode) => {
      toast.success(t('admin.events.deleted', { code: shortCode }))
      setPendingDelete(null)
      void queryClient.invalidateQueries({ queryKey: adminKeys.all })
    },
  })

  const pageCount = events.data ? Math.max(1, Math.ceil(events.data.total / events.data.pageSize)) : 1
  const statusLabel = (value: string) =>
    value === 'open' ? t('admin.events.statusOpen') : value === 'finalized' ? t('admin.events.statusFinalized') : value === 'closed' ? t('admin.events.statusClosed') : t('admin.events.statusAll')

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t('admin.events.title')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {events.data ? t('admin.events.subtitle', { count: events.data.total }) : t('common.loading')}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
            placeholder={t('admin.events.search')}
            aria-label={t('admin.events.search')}
            className="pl-9"
            maxLength={100}
          />
        </div>
        <Select
          value={status}
          onValueChange={(value) => {
            setStatus(value as (typeof STATUSES)[number])
            setPage(1)
          }}
        >
          <SelectTrigger className="w-40" aria-label={t('admin.events.status')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUSES.map((value) => (
              <SelectItem key={value} value={value}>
                {statusLabel(value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {events.isPending && <Note>{t('common.loading')}</Note>}
      {events.error && <Note tone="error">{adminErrorMessage(events.error)}</Note>}
      {events.data &&
        (events.data.items.length === 0 ? (
          <Note>{t('admin.events.empty')}</Note>
        ) : (
          <Table head={[t('admin.events.code'), t('admin.events.name'), t('admin.events.status'), t('admin.events.people'), t('admin.events.created'), '']}>
            {events.data.items.map((event) => (
              <tr key={event.shortCode}>
                <td className="py-2 pr-4">
                  <a
                    href={event.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 font-mono text-xs underline-offset-4 hover:underline"
                  >
                    {event.shortCode}
                    <ExternalLink className="size-3" aria-label={t('admin.events.openInNewTab')} />
                  </a>
                </td>
                <td className="max-w-[18rem] py-2 pr-4">
                  <span className="line-clamp-2">{event.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {event.type === 'weekdays' ? t('admin.events.typeWeekly') : t('admin.events.typeDates')}
                    {event.granularity === 'days' ? `, ${t('admin.events.byDay')}` : ''}
                  </span>
                </td>
                <td className="py-2 pr-4 whitespace-nowrap">{statusLabel(event.status)}</td>
                <td className="py-2 pr-4 tabular-nums">{formatCount(event.participants)}</td>
                <td className="py-2 pr-4 whitespace-nowrap text-muted-foreground">
                  <time title={formatDateTime(event.createdAt)}>{formatRelative(event.createdAt)}</time>
                </td>
                <td className="py-2 text-right">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('admin.events.delete', { code: event.shortCode })}
                    onClick={() => {
                      remove.reset()
                      setPendingDelete(event)
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        ))}

      {pageCount > 1 && (
        <div className="flex items-center justify-between gap-4 text-sm">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>
            {t('admin.events.previous')}
          </Button>
          <span className="text-muted-foreground tabular-nums">{t('admin.events.page', { page, count: pageCount })}</span>
          <Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => setPage((current) => current + 1)}>
            {t('admin.events.next')}
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t('admin.events.deleteTitle', { code: pendingDelete?.shortCode ?? '' })}
        description={t('admin.events.deleteText', { title: pendingDelete?.title ?? '', count: pendingDelete?.participants ?? 0 })}
        confirmLabel={t('admin.events.deleteConfirm')}
        pending={remove.isPending}
        error={remove.isError ? adminErrorMessage(remove.error) : null}
        onConfirm={() => pendingDelete && remove.mutate(pendingDelete.shortCode)}
        onOpenChange={(open) => !open && setPendingDelete(null)}
      />
    </div>
  )
}
