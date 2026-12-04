import { formatDate, fromIsoDate, toIsoDate } from '@/lib/date-time'

/** Một dải ngày liền nhau trên lịch, gồm cả hai đầu ("YYYY-MM-DD") */
export interface DayRange {
  startDate: string
  endDate: string
}

/** Ngày 1 của tháng chứa `date` ("YYYY-MM-DD") */
export const monthOf = (date: string) => {
  const value = fromIsoDate(date)
  return new Date(value.getFullYear(), value.getMonth(), 1)
}

/** Ngày kế tiếp trên lịch */
export const nextDay = (date: string) => {
  const value = fromIsoDate(date)
  value.setDate(value.getDate() + 1)
  return toIsoDate(value)
}

/** "Dec 20, 2026" hoặc "Dec 20, 2026 – Dec 22, 2026" */
export const describeDayRange = (range: DayRange) =>
  range.startDate === range.endDate ? formatDate(range.startDate) : `${formatDate(range.startDate)} – ${formatDate(range.endDate)}`

/**
 * Gom các ngày thành dải liền nhau trên lịch thật (21, 22, 24 → 21–22 và 24). Dùng để chốt nhiều ngày rời nhau:
 * mỗi dải là một khung gửi BE, nên khung không bao giờ chứa ngày ngoài event.
 */
export function groupConsecutiveDays(dates: readonly string[]): DayRange[] {
  const sorted = [...new Set(dates)].sort()
  const ranges: DayRange[] = []
  for (const date of sorted) {
    const last = ranges[ranges.length - 1]
    if (last && nextDay(last.endDate) === date) last.endDate = date
    else ranges.push({ startDate: date, endDate: date })
  }
  return ranges
}

/** Các ngày trong dải, gồm cả hai đầu */
export function daysInRange(range: DayRange): string[] {
  const days = [range.startDate]
  while (days[days.length - 1] < range.endDate) days.push(nextDay(days[days.length - 1]))
  return days
}
