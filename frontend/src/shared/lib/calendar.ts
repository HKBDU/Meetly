import { addIsoDays, dateTimeInZone, isoWeekday } from '@/lib/date-time'
import type { EventDetail, FinalSchedule, FinalSlot } from '@/shared/types'

const BY_DAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const
type CalendarEvent = Pick<EventDetail, 'title' | 'url' | 'timezone'> & { meetingUrl?: string | null }
type CalendarDay = Pick<FinalSchedule, 'specificDate' | 'dayOfWeek'>

export function calendarOccurrenceDate(schedule: CalendarDay, timeZone: string, now = Date.now()): string | null {
  if (schedule.specificDate) return schedule.specificDate
  if (schedule.dayOfWeek === null) return null
  const today = dateTimeInZone(now, timeZone).date
  // Match the Backend's date-based rule, including a matching weekday today.
  return addIsoDays(today, (schedule.dayOfWeek - isoWeekday(today) + 7) % 7)
}

export function calendarRecurrence(schedule: CalendarDay): string | undefined {
  if (!schedule.specificDate && schedule.dayOfWeek !== null) {
    return `RRULE:FREQ=WEEKLY;BYDAY=${BY_DAY[schedule.dayOfWeek]}`
  }
}

export function buildGoogleCalendarUrl(
  event: CalendarEvent,
  slot: FinalSlot | FinalSchedule,
  now = Date.now(),
): string | null {
  const { startTime, endTime, dayOfWeek } = slot
  const day = { specificDate: 'startDate' in slot ? slot.startDate : slot.specificDate, dayOfWeek }
  const timed = startTime !== null && endTime !== null
  let dates: string
  if (timed) {
    const date = calendarOccurrenceDate(day, event.timezone, now)
    if (!date) return null
    const stamp = (time: string) => `${date.replaceAll('-', '')}T${(time.length === 5 ? `${time}:00` : time.slice(0, 8)).replaceAll(':', '')}`
    dates = `${stamp(startTime)}/${stamp(endTime)}`
  } else if ('startDate' in slot && slot.startDate && slot.endDate && startTime === null && endTime === null) {
    // Meetly stores an inclusive end date. Calendar requires an exclusive end date.
    dates = `${slot.startDate}/${addIsoDays(slot.endDate, 1)}`.replaceAll('-', '')
  } else {
    return null
  }
  const { meetingUrl } = event
  const url = new URL('https://calendar.google.com/calendar/render')
  url.search = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates,
    details: [event.url, meetingUrl].filter(Boolean).join('\n'),
    ctz: event.timezone,
  }).toString()
  const recurrence = timed && calendarRecurrence(day)
  if (recurrence) url.searchParams.set('recur', recurrence)
  if (meetingUrl) url.searchParams.set('location', meetingUrl)
  return url.href
}

export function buildCalendarDownloadUrl(apiBaseUrl: string, shortCode: string): string {
  return `${apiBaseUrl.replace(/\/+$/, '')}/api/v1/events/${encodeURIComponent(shortCode)}/calendar.ics`
}
