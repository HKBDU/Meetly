import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useDebounce } from 'use-debounce'

import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui'
import { useT } from '@/shared/i18n'
import { adminErrorMessage, adminKeys, adminRequests, type AdminEvent, type EventDirection } from '../api'
import { Loading, Note, Table } from '../components/Bits'
import { ConfirmDialog } from '../components/RuleDialog'
import { formatCount, formatDateTime, formatRelative } from '../format'

const STATUSES = ['all', 'open', 'finalized', 'closed'] as const
const PAGE_SIZES = [10, 20, 50, 100] as const

/** Ô tick có trạng thái "một phần" (chọn vài hàng trên trang) qua ref */
function Check({ checked, indeterminate, onChange, label }: { checked: boolean; indeterminate?: boolean; onChange: (value: boolean) => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !checked && !!indeterminate
  }, [checked, indeterminate])
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
      aria-label={label}
      className="size-4 cursor-pointer align-middle accent-[var(--brand)]"
    />
  )
}

export function EventsPage() {
  const t = useT()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [query] = useDebounce(search.trim(), 300)
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('all')
  const [pageSize, setPageSize] = useState<number>(20)
  const [cursor, setCursor] = useState<{ value: string | null; dir: EventDirection }>({ value: null, dir: 'next' })
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [pendingCodes, setPendingCodes] = useState<string[] | null>(null)

  // Đổi bộ lọc / số dòng: quay về trang đầu, bỏ chọn
  const reset = () => {
    setCursor({ value: null, dir: 'next' })
    setSelected(new Set())
  }

  const events = useQuery({
    queryKey: adminKeys.events(query, status, pageSize, cursor.value, cursor.dir),
    queryFn: () => adminRequests.events(query, status, pageSize, cursor.value, cursor.dir),
    placeholderData: (previous) => previous,
  })

  const remove = useMutation({
    mutationFn: (codes: string[]) => adminRequests.deleteEvents(codes),
    onSuccess: (deleted) => {
      toast.success(t('admin.events.bulkDeleted', { count: deleted }))
      setPendingCodes(null)
      reset()
      void queryClient.invalidateQueries({ queryKey: adminKeys.all })
    },
  })

  const items = events.data?.items ?? []
  const pageCodes = items.map((event) => event.shortCode)
  const allOnPage = pageCodes.length > 0 && pageCodes.every((code) => selected.has(code))
  const someOnPage = pageCodes.some((code) => selected.has(code))

  const toggleRow = (code: string, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current)
      if (on) next.add(code)
      else next.delete(code)
      return next
    })
  const toggleAll = (on: boolean) =>
    setSelected((current) => {
      const next = new Set(current)
      for (const code of pageCodes) if (on) next.add(code)
        else next.delete(code)
      return next
    })

  const statusLabel = (value: string) =>
    value === 'open'
      ? t('admin.events.statusOpen')
      : value === 'finalized'
        ? t('admin.events.statusFinalized')
        : value === 'closed'
          ? t('admin.events.statusClosed')
          : t('admin.events.statusAll')

  // Nội dung hộp xác nhận: 1 sự kiện thì nêu tên, nhiều thì nêu số lượng
  const confirmTitle =
    pendingCodes?.length === 1
      ? t('admin.events.deleteTitle', { code: pendingCodes[0] })
      : t('admin.events.bulkDeleteTitle', { count: pendingCodes?.length ?? 0 })
  const single = pendingCodes?.length === 1 ? items.find((event) => event.shortCode === pendingCodes[0]) : undefined
  const confirmText = single
    ? t('admin.events.deleteText', { title: single.title, count: single.participants })
    : t('admin.events.bulkDeleteText', { count: pendingCodes?.length ?? 0 })

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t('admin.events.title')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{events.data ? t('admin.events.subtitle', { count: events.data.total }) : '\u00a0'}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              reset()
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
            reset()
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
        <Select
          value={String(pageSize)}
          onValueChange={(value) => {
            setPageSize(Number(value))
            reset()
          }}
        >
          <SelectTrigger className="w-36" aria-label={t('admin.events.pageSize')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_SIZES.map((value) => (
              <SelectItem key={value} value={String(value)}>
                {t('admin.events.perPage', { count: value })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {selected.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted/40 px-4 py-2.5 text-sm">
          <span className="font-medium">{t('admin.events.selected', { count: selected.size })}</span>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              {t('admin.events.clearSelection')}
            </Button>
            <Button variant="destructive" size="sm" onClick={() => setPendingCodes([...selected])}>
              <Trash2 aria-hidden="true" />
              {t('admin.events.deleteSelected')}
            </Button>
          </div>
        </div>
      )}

      {events.isPending && <Loading />}
      {events.error && <Note tone="error">{adminErrorMessage(events.error)}</Note>}
      {events.data &&
        (items.length === 0 ? (
          <Note>{t('admin.events.empty')}</Note>
        ) : (
          <Table
            head={[
              <Check key="all" checked={allOnPage} indeterminate={someOnPage} onChange={toggleAll} label={t('admin.events.selectAll')} />,
              t('admin.events.code'),
              t('admin.events.name'),
              t('admin.events.status'),
              t('admin.events.people'),
              t('admin.events.created'),
              '',
            ]}
          >
            {items.map((event: AdminEvent) => (
              <tr key={event.shortCode} className={selected.has(event.shortCode) ? 'bg-muted/30' : undefined}>
                <td className="py-2 pr-2">
                  <Check
                    checked={selected.has(event.shortCode)}
                    onChange={(on) => toggleRow(event.shortCode, on)}
                    label={t('admin.events.selectRow', { code: event.shortCode })}
                  />
                </td>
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
                      setPendingCodes([event.shortCode])
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        ))}

      {events.data && (events.data.prevCursor || events.data.nextCursor) && (
        <div className="flex items-center justify-between gap-4 text-sm">
          <Button
            variant="outline"
            size="sm"
            disabled={!events.data.prevCursor || events.isFetching}
            onClick={() => setCursor({ value: events.data!.prevCursor, dir: 'prev' })}
          >
            {t('admin.events.previous')}
          </Button>
          <span className="text-muted-foreground tabular-nums">{t('admin.events.showing', { count: items.length, total: events.data.total })}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={!events.data.nextCursor || events.isFetching}
            onClick={() => setCursor({ value: events.data!.nextCursor, dir: 'next' })}
          >
            {t('admin.events.next')}
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={pendingCodes !== null}
        title={confirmTitle}
        description={confirmText}
        confirmLabel={t('admin.events.deleteConfirm')}
        pending={remove.isPending}
        error={remove.isError ? adminErrorMessage(remove.error) : null}
        onConfirm={() => pendingCodes && remove.mutate(pendingCodes)}
        onOpenChange={(open) => !open && setPendingCodes(null)}
      />
    </div>
  )
}
