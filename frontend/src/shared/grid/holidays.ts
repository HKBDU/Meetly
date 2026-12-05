import type { MessageKey } from '@/shared/i18n'

export type HolidayKind =
  | 'christmasEve'
  | 'christmas'
  | 'newYearsEve'
  | 'newYear'
  | 'kitchenGods'
  | 'lunarNewYearsEve'
  | 'tet1'
  | 'tet2'
  | 'tet3'

type Holiday = { kind: HolidayKind; label: MessageKey }

/** Ngày lễ dương lịch, lặp lại mỗi năm theo "MM-DD" */
const FIXED_HOLIDAYS: Record<string, Holiday> = {
  '12-24': { kind: 'christmasEve', label: 'holiday.christmasEve' },
  '12-25': { kind: 'christmas', label: 'holiday.christmas' },
  '12-31': { kind: 'newYearsEve', label: 'holiday.newYearsEve' },
  '01-01': { kind: 'newYear', label: 'holiday.newYear' },
}

/**
 * Mùng 1 Tết và 23 tháng Chạp (Ông Công Ông Táo) theo lịch âm Việt Nam (múi giờ UTC+7), tính bằng thuật toán
 * của Hồ Ngọc Đức. Lịch Việt có năm lệch lịch Trung Quốc (VD 1985) nên không lấy ngày Tết Nguyên đán của nước khác.
 * Thêm năm mới vào đây khi cần.
 */
export const LUNAR_NEW_YEARS: Record<number, { tet: string; kitchenGods: string }> = {
  2026: { tet: '2026-02-17', kitchenGods: '2026-02-10' },
  2027: { tet: '2027-02-06', kitchenGods: '2027-01-30' },
  2028: { tet: '2028-01-26', kitchenGods: '2028-01-19' },
  2029: { tet: '2029-02-13', kitchenGods: '2029-02-06' },
  2030: { tet: '2030-02-02', kitchenGods: '2030-01-26' },
  2031: { tet: '2031-01-23', kitchenGods: '2031-01-16' },
}

/** "YYYY-MM-DD" lệch `days` ngày, tính theo UTC để không bị ảnh hưởng múi giờ máy */
function shiftDate(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

const LUNAR_HOLIDAYS = new Map<string, Holiday>(
  Object.values(LUNAR_NEW_YEARS).flatMap(({ tet, kitchenGods }) => [
    [kitchenGods, { kind: 'kitchenGods', label: 'holiday.kitchenGods' }],
    [shiftDate(tet, -1), { kind: 'lunarNewYearsEve', label: 'holiday.lunarNewYearsEve' }],
    [tet, { kind: 'tet1', label: 'holiday.tet1' }],
    [shiftDate(tet, 1), { kind: 'tet2', label: 'holiday.tet2' }],
    [shiftDate(tet, 2), { kind: 'tet3', label: 'holiday.tet3' }],
  ]),
)

/** Ngày lễ rơi vào ngày "YYYY-MM-DD" (để ghi chú trên tiêu đề cột); `null` nếu không phải */
export function holidayOf(specificDate: string | null) {
  if (!specificDate) return null
  const date = specificDate.slice(0, 10)
  return LUNAR_HOLIDAYS.get(date) ?? FIXED_HOLIDAYS[date.slice(5)] ?? null
}

/** Mùng 1 Tết gần nhất chưa qua hẳn (còn tính cả mùng 1–3), dạng "YYYY-MM-DD"; `null` nếu ngoài bảng */
export function upcomingLunarNewYear(today: string) {
  return (
    Object.values(LUNAR_NEW_YEARS)
      .map(({ tet }) => tet)
      .find((tet) => shiftDate(tet, 2) >= today) ?? null
  )
}

/** Số ngày từ `from` tới `to` (cả hai dạng "YYYY-MM-DD") */
export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}
