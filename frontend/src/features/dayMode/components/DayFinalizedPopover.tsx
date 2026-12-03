import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, CalendarCheck2, CalendarDays, CalendarPlus, Copy, Download, Sun, Users, Video, X, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'

import { env } from '@/lib/env'
import { trackEvent } from '@/lib/analytics'
import { cn } from '@/lib/utils'
import { Button, Popover, PopoverContent, PopoverTrigger } from '@/shared/components/ui'
import { useT } from '@/shared/i18n'
import { buildCalendarDownloadUrl } from '@/shared/lib/calendar'
import type { EventDetail } from '@/shared/types'
import { meetingProvider } from '@/features/heatmap/meetingLink'
import { buildAllDayGoogleCalendarUrl } from '../calendarLinks'
import { daysInRange, describeDayRange, type DayRange } from '../dates'

/** Một ô thông tin trong lưới 2 cột: icon, nhãn nhỏ, giá trị (giống popover của lưới giờ) */
function DetailItem({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 gap-2">
      <Icon className="mt-0.5 size-4 shrink-0 text-finalized" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="font-medium">{children}</dd>
      </div>
    </div>
  )
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const mediaQuery = window.matchMedia(query)
    const update = (event: MediaQueryListEvent) => setMatches(event.matches)
    mediaQuery.addEventListener('change', update)
    return () => mediaQuery.removeEventListener('change', update)
  }, [query])
  return matches
}

interface DayFinalizedPopoverProps {
  event: EventDetail
  /** Mọi dải đã chốt của event, theo thứ tự */
  ranges: DayRange[]
  /** Dải chứa ngày đang rê chuột */
  range: DayRange
  children: ReactNode
}

/**
 * Chi tiết một dải ngày đã chốt khi rê chuột / chạm vào ngày trên heatmap: ngày, số ngày, nút tham gia,
 * "Google Calendar" cho dải này, tải .ics (mọi dải) và chép ngày. Cùng giao diện với popover của lưới giờ.
 */
export function DayFinalizedPopover({ event, ranges, range, children }: DayFinalizedPopoverProps) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const closeTimer = useRef<number | null>(null)
  const isMobile = useMediaQuery('(max-width: 639px)')
  const canHover = useMediaQuery('(hover: hover) and (pointer: fine)')

  function cancelClose() {
    if (closeTimer.current === null) return
    window.clearTimeout(closeTimer.current)
    closeTimer.current = null
  }
  function openFromHover() {
    if (!canHover) return
    cancelClose()
    setOpen(true)
  }
  function closeFromHover() {
    if (!canHover) return
    cancelClose()
    closeTimer.current = window.setTimeout(() => {
      setOpen(false)
      closeTimer.current = null
    }, 160)
  }
  useEffect(
    () => () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current)
    },
    [],
  )

  const index = ranges.findIndex((item) => item.startDate === range.startDate && item.endDate === range.endDate)
  const dayCount = daysInRange(range).length
  const { meetingUrl } = event
  const provider = meetingUrl ? meetingProvider(meetingUrl) : null
  const joinLabel = provider === 'google' ? 'calendar.joinMeet' : provider === 'jitsi' ? 'calendar.joinJitsi' : 'calendar.joinMeeting'
  const others = ranges.filter((_, position) => position !== index)

  async function copyDays() {
    try {
      await navigator.clipboard.writeText(`${event.title}: ${ranges.map(describeDayRange).join('; ')} (${t('dayMode.allDaySummary')})`)
      toast.success(t('dayMode.copied'))
    } catch {
      toast.error(t('dayMode.copyFailed'))
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        cancelClose()
        setOpen(next)
      }}
    >
      <span className="block h-full w-full" onMouseEnter={openFromHover} onMouseLeave={closeFromHover}>
        <PopoverTrigger asChild>{children}</PopoverTrigger>
      </span>
      <PopoverContent
        side={isMobile ? 'bottom' : 'right'}
        align={isMobile ? 'center' : 'start'}
        sideOffset={isMobile ? 8 : 4}
        collisionPadding={12}
        sticky="always"
        className="flex max-h-[var(--radix-popover-content-available-height)] w-[calc(100vw-1.5rem)] max-w-[22rem] flex-col overflow-hidden rounded-2xl border-finalized/30 p-0 shadow-xl sm:w-[min(22rem,calc(100vw-2rem))]"
        onMouseEnter={openFromHover}
        onMouseLeave={closeFromHover}
      >
        <div className="flex shrink-0 items-start gap-3 bg-finalized px-4 py-4 text-finalized-foreground">
          <span className="rounded-xl bg-finalized-foreground/15 p-2.5">
            <CalendarCheck2 className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold tracking-wide text-finalized-foreground/80 uppercase">
              {t('final.title')}
              {ranges.length > 1 && ` · ${t('dayMode.sessionOf', { index: index + 1, total: ranges.length })}`}
            </p>
            <p className="mt-1 truncate font-semibold">{event.title}</p>
          </div>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={t('final.closeDetails')}
            className="text-finalized-foreground hover:bg-finalized-foreground/15 hover:text-finalized-foreground"
            onClick={() => setOpen(false)}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-4">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-3 text-sm">
            <div className="col-span-2">
              <DetailItem icon={CalendarDays} label={t('final.date')}>
                {describeDayRange(range)}
              </DetailItem>
            </div>
            <DetailItem icon={Sun} label={t('final.time')}>
              {t('dayMode.allDaySummary')}
            </DetailItem>
            <DetailItem icon={Users} label={t('dayMode.trip')}>
              {t('common.days', { count: dayCount })} · {t('common.participants', { count: event.participants.length })}
            </DetailItem>
          </dl>

          {others.length > 0 && (
            <div className="rounded-lg bg-secondary px-3 py-2 text-xs">
              <p className="text-muted-foreground">{t('dayMode.otherSessions')}</p>
              <ul className="mt-1 grid gap-0.5 font-medium">
                {others.map((item) => (
                  <li key={`${item.startDate}|${item.endDate}`}>{describeDayRange(item)}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-2 border-t border-border pt-3">
            {meetingUrl && (
              <Button size="sm" className="hover-shine w-full rounded-full" asChild>
                <a href={meetingUrl} target="_blank" rel="noopener noreferrer">
                  <Video aria-hidden="true" />
                  {t(joinLabel)}
                </a>
              </Button>
            )}
            <div className="flex min-w-0 items-center gap-2">
              <Button size="sm" variant="outline" className={cn('group/calendar hover-shine min-w-0 flex-1 rounded-full')} asChild>
                <a
                  href={buildAllDayGoogleCalendarUrl(event, range)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackEvent('add_to_google_calendar', { source: 'heatmap', granularity: 'days' })}
                >
                  <CalendarPlus aria-hidden="true" />
                  {t('calendar.googleShort')}
                  <ArrowUpRight className="opacity-70" aria-hidden="true" />
                </a>
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="hover-shine rounded-full border-foreground/20 hover:border-foreground/35"
                asChild
              >
                <a
                  href={buildCalendarDownloadUrl(env.apiBaseUrl, event.shortCode)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t('calendar.download')}
                  title={t('calendar.download')}
                  onClick={() => trackEvent('download_calendar_ics', { source: 'heatmap', granularity: 'days' })}
                >
                  <Download aria-hidden="true" />
                  .ics
                </a>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="shrink-0 rounded-full"
                aria-label={t('dayMode.copyDays')}
                title={t('dayMode.copyDays')}
                onClick={() => void copyDays()}
              >
                <Copy aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
