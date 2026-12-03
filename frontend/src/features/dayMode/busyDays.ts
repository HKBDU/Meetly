import { splitIntoDaySegments, type BusyInterval } from '@/features/participants/busyImport'

/**
 * Quy tắc đổi giờ bận Google Calendar (freeBusy) thành ngày bận cho event theo ngày.
 * Chỉ đếm giờ bận trong khung thức của một ngày, theo múi giờ của event; bận từ ngưỡng trở lên thì cả ngày là Bận.
 * VD đi làm 9h–17h (8 tiếng) là Bận, họp 1–2 tiếng vẫn Rảnh, sự kiện cả ngày đặt "Bận" thì phủ trọn khung nên là Bận.
 */
export const DAY_WINDOW_START_MINUTES = 8 * 60
export const DAY_WINDOW_END_MINUTES = 22 * 60
/** Nửa khung 08:00–22:00 */
export const BUSY_DAY_THRESHOLD_MINUTES = 7 * 60

/** Tổng số phút bận trong khung thức, đã gộp các đoạn chồng nhau để không đếm hai lần */
function busyMinutesInWindow(segments: readonly { start: number; end: number }[]): number {
  const clipped = segments
    .map((segment) => ({
      start: Math.max(segment.start, DAY_WINDOW_START_MINUTES),
      end: Math.min(segment.end, DAY_WINDOW_END_MINUTES),
    }))
    .filter((segment) => segment.end > segment.start)
    .sort((a, b) => a.start - b.start)
  let total = 0
  let cursor = -Infinity
  for (const segment of clipped) {
    const start = Math.max(segment.start, cursor)
    if (segment.end > start) total += segment.end - start
    cursor = Math.max(cursor, segment.end)
  }
  return total
}

interface BusyToFreeDaysInput {
  busy: readonly BusyInterval[]
  /** Các ngày của event, "YYYY-MM-DD" */
  days: readonly string[]
  timeZone: string
}

/** Ngày rảnh đề xuất: các ngày của event mà giờ bận trong khung thức dưới ngưỡng */
export function busyToFreeDays({ busy, days, timeZone }: BusyToFreeDaysInput): string[] {
  const byDate = new Map<string, { start: number; end: number }[]>()
  for (const interval of busy) {
    for (const segment of splitIntoDaySegments(interval, timeZone)) {
      const list = byDate.get(segment.date)
      if (list) list.push(segment)
      else byDate.set(segment.date, [segment])
    }
  }
  return [...days]
    .sort()
    .filter((day) => busyMinutesInWindow(byDate.get(day) ?? []) < BUSY_DAY_THRESHOLD_MINUTES)
}
