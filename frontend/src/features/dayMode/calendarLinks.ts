import type { EventDetail } from '@/shared/types'
import { nextDay, type DayRange } from './dates'

type CalendarEvent = Pick<EventDetail, 'title' | 'url' | 'timezone'> & { meetingUrl?: string | null }

/**
 * Link "Thêm vào Google Calendar" cho một dải ngày cả ngày. Google dùng ngày kết thúc KHÔNG tính
 * (giống `DTEND;VALUE=DATE` trong .ics), nên ngày kết thúc là ngày sau ngày cuối của dải.
 */
export function buildAllDayGoogleCalendarUrl(event: CalendarEvent, range: DayRange): string {
  const stamp = (date: string) => date.replaceAll('-', '')
  const url = new URL('https://calendar.google.com/calendar/render')
  url.search = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${stamp(range.startDate)}/${stamp(nextDay(range.endDate))}`,
    details: [event.url, event.meetingUrl].filter(Boolean).join('\n'),
    ctz: event.timezone,
  }).toString()
  if (event.meetingUrl) url.searchParams.set('location', event.meetingUrl)
  return url.href
}
