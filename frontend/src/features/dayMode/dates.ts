import { formatDate, fromIsoDate } from '@/lib/date-time'

/** Ngày 1 của tháng chứa `date` ("YYYY-MM-DD") */
export const monthOf = (date: string) => {
  const value = fromIsoDate(date)
  return new Date(value.getFullYear(), value.getMonth(), 1)
}

/** "Dec 20, 2026" hoặc "Dec 20, 2026 – Dec 22, 2026" */
export const describeDayRange = (range: { startDate: string; endDate: string }) =>
  range.startDate === range.endDate ? formatDate(range.startDate) : `${formatDate(range.startDate)} – ${formatDate(range.endDate)}`
