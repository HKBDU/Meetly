import { CalendarCheck2, CalendarPlus } from 'lucide-react'

import { trackEvent } from '@/lib/analytics'
import { cn } from '@/lib/utils'
import { CalendarDownloadAction, GoogleCalendarAction } from '@/shared/components/AddToCalendarActions'
import { EventStatus } from '@/shared/constants'
import { buildGoogleCalendarUrl } from '@/shared/lib/calendar'
import { useTimeView } from '@/shared/grid/time-view'
import { useT } from '@/shared/i18n'
import type { EventDetail, FinalSlot } from '@/shared/types'
import { formatFinalSlot, getFinalSlotLabel, getFinalSlots } from '../finalSlots'

type Format = (slot: FinalSlot) => { day: string; time: string }

/** Gộp các buổi theo ngày hiển thị (đã đổi sang giờ của người xem nếu có), ngày và giờ tăng dần */
function groupByDay(slots: FinalSlot[], format: Format) {
  const sorted = slots.toSorted((a, b) =>
    `${a.startDate ?? ''}|${a.startTime ?? ''}`.localeCompare(`${b.startDate ?? ''}|${b.startTime ?? ''}`),
  )
  const groups: { day: string; items: { slot: FinalSlot; time: string }[] }[] = []
  for (const slot of sorted) {
    const { day, time } = format(slot)
    const group = groups.find((item) => item.day === day)
    if (group) group.items.push({ slot, time })
    else groups.push({ day, items: [{ slot, time }] })
  }
  return groups
}

/** Viên giờ của một buổi; bấm để thêm đúng buổi đó vào Google Calendar */
function SessionPill({ event, slot, time, label }: { event: EventDetail; slot: FinalSlot; time: string; label?: string }) {
  const t = useT()
  const className = 'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm font-medium tabular-nums'
  const url = buildGoogleCalendarUrl(event, slot)
  if (!url) return <span className={className}>{time}</span>
  const aria = label ? `${t('calendar.google')} · ${label} · ${time}` : `${t('calendar.google')} · ${time}`
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={aria}
      title={aria}
      onClick={() => trackEvent('add_to_google_calendar', { source: 'overview' })}
      className={cn(
        className,
        'group/pill border-finalized/30 transition-colors hover:border-finalized hover:bg-finalized-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
      )}
    >
      {time}
      <CalendarPlus className="size-3.5 text-muted-foreground group-hover/pill:text-finalized" aria-hidden="true" />
    </a>
  )
}

/**
 * Thẻ "Lịch đã chốt" đầu overview, cùng kiểu thẻ trắng với khung chi tiết bên phải.
 * - Một giờ / giờ chính + dự phòng: giờ chính to rõ, dự phòng là danh sách chữ nhỏ bên dưới.
 * - Chuỗi nhiều buổi: gộp theo ngày, mỗi giờ là một viên bấm để thêm vào Google Calendar.
 */
export function FinalizedScheduleSummary({ event }: { event: EventDetail }) {
  const t = useT()
  const view = useTimeView()
  if (event.status !== EventStatus.Finalized) return null
  const slots = getFinalSlots(event)
  if (!slots.length) return null

  const mains = slots.filter((slot) => slot.role === 'main')
  const backups = slots.filter((slot) => slot.role === 'backup')
  const series = mains.length > 1
  const main = mains[0]
  const format = (slot: FinalSlot) => formatFinalSlot(slot, event, view)

  return (
    <section aria-labelledby="finalized-overview-title" className="mb-6 min-w-0 rounded-2xl border bg-card p-4 shadow-soft sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="finalized-overview-title"
          className="flex items-center gap-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase"
        >
          <CalendarCheck2 className="size-4 text-finalized" aria-hidden="true" />
          {t('final.title')}
          {series && <span className="font-normal normal-case">· {t('final.sessionsCount', { count: mains.length })}</span>}
        </h2>
        <div className="flex items-center gap-2">
          {main && <CalendarDownloadAction event={event} source="overview" multiple={series} compact />}
          {!series && main && <GoogleCalendarAction event={event} slot={main} source="overview" compact />}
        </div>
      </div>

      {series ? (
        <>
          <dl className="mt-3 grid gap-2">
            {groupByDay(mains, format).map(({ day, items }) => (
              <div key={day} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <dt className="w-28 shrink-0 text-sm text-muted-foreground">{day}</dt>
                <dd className="flex flex-wrap gap-1.5">
                  {items.map(({ slot, time }) => (
                    <SessionPill key={slot.id} event={event} slot={slot} time={time} label={getFinalSlotLabel(slot, slots)} />
                  ))}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">{t('final.sessionsHint')}</p>
        </>
      ) : (
        main && (
          <div className="mt-3 border-l-4 border-finalized pl-3">
            {backups.length > 0 && <p className="text-xs text-muted-foreground">{t('finalized.main')}</p>}
            <p className="text-2xl font-semibold tracking-tight tabular-nums">{format(main).time}</p>
            <p className="text-sm text-muted-foreground">{format(main).day}</p>
          </div>
        )
      )}

      {backups.length > 0 && (
        <div className="mt-4 border-t border-border/70 pt-3">
          <p className="text-xs text-muted-foreground">{t('final.backups')}</p>
          <ol className="mt-1.5 grid gap-1">
            {backups.map((slot, index) => {
              const { day, time } = format(slot)
              return (
                <li key={slot.id} className="flex items-baseline gap-3 text-sm">
                  <span className="w-4 shrink-0 text-xs text-muted-foreground tabular-nums">{index + 1}</span>
                  <span className="font-medium tabular-nums">{time}</span>
                  <span className="text-muted-foreground">{day}</span>
                </li>
              )
            })}
          </ol>
        </div>
      )}
    </section>
  )
}
