import { fromIsoDate, toIsoDate } from '@/lib/date-time'
import type { DayHeatmapCell } from '@/shared/types'

/** Một dải ngày liên tiếp được gợi ý để chốt */
export interface RankedDayRange {
  /** "YYYY-MM-DD", gồm cả hai đầu */
  startDate: string
  endDate: string
  days: string[]
  /** Rảnh trọn cả dải (giao của mọi ngày trong dải) */
  available: string[]
  /** Có trong event nhưng không rảnh trọn dải */
  missing: string[]
}

interface RankDayOptions {
  /** Số ngày liên tiếp cần */
  length: number
  /** Những người bắt buộc phải rảnh trọn dải */
  mustInclude?: readonly string[]
  limit?: number
}

export const dayRangeKey = (range: Pick<RankedDayRange, 'startDate' | 'endDate'>) => `${range.startDate}|${range.endDate}`

const nextDay = (date: string) => {
  const value = fromIsoDate(date)
  value.setDate(value.getDate() + 1)
  return toIsoDate(value)
}

/** Dải ngày dài nhất của event mà các ngày nối tiếp nhau trên lịch (không bị ngắt) */
export function longestRun(dates: readonly string[]): number {
  const sorted = [...dates].sort()
  let best = sorted.length > 0 ? 1 : 0
  let run = best
  for (let index = 1; index < sorted.length; index++) {
    run = sorted[index] === nextDay(sorted[index - 1]) ? run + 1 : 1
    best = Math.max(best, run)
  }
  return best
}

/**
 * Top các dải `length` ngày liên tiếp tốt nhất, không chồng nhau. Chỉ tính dải mà mọi ngày đều thuộc event
 * và nối tiếp nhau trên lịch. Xếp theo số người rảnh trọn dải, rồi tổng số người rảnh từng ngày, rồi dải sớm hơn.
 * Giống `rankBestTimes` của lưới giờ: dừng khi không còn ai rảnh trọn dải.
 */
export function rankDayRanges(
  cells: readonly DayHeatmapCell[],
  participants: readonly { username: string }[],
  { length, mustInclude = [], limit = 5 }: RankDayOptions,
): RankedDayRange[] {
  const span = Math.max(1, Math.floor(length))
  const required = mustInclude.map((name) => name.toLowerCase())
  const everyone = participants.map((person) => person.username)
  const sorted = [...cells].sort((a, b) => a.date.localeCompare(b.date))

  interface Candidate {
    index: number
    available: string[]
    density: number
  }
  const candidates: Candidate[] = []

  for (let index = 0; index + span <= sorted.length; index++) {
    const window = sorted.slice(index, index + span)
    if (window.some((cell, offset) => offset > 0 && cell.date !== nextDay(window[offset - 1].date))) continue
    let available = new Set(window[0].participants)
    for (const cell of window.slice(1)) available = new Set(cell.participants.filter((name) => available.has(name)))
    const lower = new Set([...available].map((name) => name.toLowerCase()))
    if (!required.every((name) => lower.has(name))) continue
    candidates.push({
      index,
      available: [...available],
      density: window.reduce((total, cell) => total + cell.count, 0),
    })
  }

  candidates.sort((a, b) => b.available.length - a.available.length || b.density - a.density || a.index - b.index)

  const picked: Candidate[] = []
  for (const candidate of candidates) {
    if (picked.length >= limit || candidate.available.length === 0) break
    const overlaps = picked.some((other) => candidate.index < other.index + span && other.index < candidate.index + span)
    if (!overlaps) picked.push(candidate)
  }

  return picked.map((candidate) => {
    const days = sorted.slice(candidate.index, candidate.index + span).map((cell) => cell.date)
    const availableSet = new Set(candidate.available)
    return {
      startDate: days[0],
      endDate: days[days.length - 1],
      days,
      available: everyone.filter((name) => availableSet.has(name)),
      missing: everyone.filter((name) => !availableSet.has(name)),
    }
  })
}
