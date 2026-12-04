import type { ReactNode } from 'react'
import { ArrowUpRight, CalendarPlus, Download, Video } from 'lucide-react'

import { env } from '@/lib/env'
import { trackEvent } from '@/lib/analytics'
import { cn } from '@/lib/utils'
import { Button } from '@/shared/components/ui'
import { EventStatus } from '@/shared/constants'
import { useT } from '@/shared/i18n'
import { buildCalendarDownloadUrl, buildGoogleCalendarUrl } from '@/shared/lib/calendar'
import type { EventDetail, FinalSlot } from '@/shared/types'
import { getFinalSlotLabel, getFinalSlots } from '@/features/heatmap/finalSlots'
import { meetingProvider } from '@/features/heatmap/meetingLink'

const iconMotion = 'motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out'
const subtleShine = '[--shine:color-mix(in_oklab,var(--foreground)_14%,transparent)]'
type CalendarSource = 'overview' | 'heatmap'

export function GoogleCalendarAction({ event, slot, source, label, compact = false }: {
  event: EventDetail
  slot: FinalSlot
  source: CalendarSource
  label?: string
  compact?: boolean
}) {
  const t = useT()
  if (slot.role !== 'main') return null
  const googleUrl = buildGoogleCalendarUrl(event, slot)
  if (!googleUrl) return null
  const overview = source === 'overview' && compact
  const text = t('calendar.google')
  const fullLabel = label ? `${text} · ${label}` : text

  return (
    <Button
      size="sm"
      // Overview: viền nhạt cùng kiểu nút .ics, không dùng nền xanh lá cạnh màu xanh dương của lịch đã chốt
      variant={overview ? 'outline' : 'default'}
      className={cn(
        'group/calendar hover-shine max-w-full',
        overview ? cn('h-8 shrink-0 border-foreground/20 bg-card text-xs hover:border-foreground/35', subtleShine) : compact && 'min-w-fit flex-1',
      )}
      asChild
    >
      <a
        href={googleUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label || compact ? fullLabel : undefined}
        onClick={() => trackEvent('add_to_google_calendar', { source })}
      >
        <CalendarPlus aria-hidden="true" />
        {/* Chỗ hẹp (popover, thẻ lịch đã chốt) chỉ ghi "Google Calendar"; tên đầy đủ ở aria-label */}
        {compact ? t('calendar.googleShort') : text}
        <ArrowUpRight
          className={cn(
            'opacity-70',
            iconMotion,
            'motion-safe:group-hover/calendar:translate-x-0.5 motion-safe:group-hover/calendar:-translate-y-0.5 motion-safe:group-focus-visible/calendar:translate-x-0.5 motion-safe:group-focus-visible/calendar:-translate-y-0.5',
          )}
          aria-hidden="true"
        />
      </a>
    </Button>
  )
}

export function CalendarDownloadAction({ event, source, multiple = false, compact = false }: {
  event: Pick<EventDetail, 'shortCode'>
  source: CalendarSource
  multiple?: boolean
  compact?: boolean
}) {
  const t = useT()
  const label = t(multiple ? 'calendar.downloadEvent' : 'calendar.download')

  return (
    <Button
      variant="outline"
      size="sm"
      className={cn(
        'group/calendar hover-shine border-foreground/20 hover:border-foreground/35',
        subtleShine,
        source === 'overview' && 'h-8 bg-card text-xs',
      )}
      asChild
    >
      <a
        href={buildCalendarDownloadUrl(env.apiBaseUrl, event.shortCode)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label}
        title={label}
        onClick={() => trackEvent('download_calendar_ics', { source })}
      >
        <Download
          className={cn(
            iconMotion,
            'motion-safe:group-hover/calendar:translate-y-0.5 motion-safe:group-focus-visible/calendar:translate-y-0.5',
          )}
          aria-hidden="true"
        />
        {compact ? '.ics' : t('calendar.download')}
      </a>
    </Button>
  )
}

/**
 * "Thêm vào Google Calendar" (mở trang tạo sự kiện của Google, điền sẵn) và "Tải .ics"
 * (Apple Calendar, Outlook...). Hai nút gọn theo nội dung, cùng hàng, hết chỗ thì xuống dòng.
 * `compact`: chỗ hẹp như popover, nút tải chỉ ghi ".ics" (tên đầy đủ vẫn ở aria-label/tooltip) để vừa một hàng.
 */
export function AddToCalendarActions({
  event,
  activeSlot,
  source,
  compact = false,
  showJoin = true,
  extra,
  className,
}: {
  event: EventDetail
  activeSlot?: FinalSlot
  source: CalendarSource
  compact?: boolean
  /** Tắt ở chỗ đã có dòng "Meeting room" để link họp không lặp lại */
  showJoin?: boolean
  /** Nút phụ đặt cùng hàng với .ics (VD "Chép giờ" trong popover) */
  extra?: ReactNode
  className?: string
}) {
  const t = useT()
  if (event.status !== EventStatus.Finalized) return null
  const slots = getFinalSlots(event)
  if (!slots.length) return null
  const mainSlots = slots.filter((slot) => slot.role === 'main')
  const calendarSlots = activeSlot ? mainSlots.filter((slot) => slot.id === activeSlot.id) : mainSlots
  // The same event-wide export is available from any main session.
  const showDownload = calendarSlots.length > 0
  const { meetingUrl } = event
  const provider = meetingUrl ? meetingProvider(meetingUrl) : null
  const joinLabel = provider === 'google' ? 'calendar.joinMeet' : provider === 'jitsi' ? 'calendar.joinJitsi' : 'calendar.joinMeeting'

  return (
    <div className={cn(compact ? 'grid gap-2' : 'flex flex-wrap items-center gap-2', className)}>
      {showJoin && meetingUrl && (
        <Button size="sm" className={cn('hover-shine rounded-full', compact && 'w-full')} asChild>
          <a href={meetingUrl} target="_blank" rel="noopener noreferrer">
            <Video aria-hidden="true" />
            {t(joinLabel)}
          </a>
        </Button>
      )}
      <div className={cn(compact ? 'flex min-w-0 flex-wrap items-center gap-2' : 'contents')}>
        {calendarSlots.map((slot) => (
          <GoogleCalendarAction
            key={slot.id}
            event={event}
            slot={slot}
            source={source}
            label={getFinalSlotLabel(slot, slots)}
            compact={compact}
          />
        ))}
        {showDownload && <CalendarDownloadAction event={event} source={source} multiple={slots.length > 1} compact={compact} />}
        {extra}
      </div>
    </div>
  )
}
