import type { MessageKey } from '@/shared/i18n'

export type HolidayKind = 'christmasEve' | 'christmas' | 'newYearsEve' | 'newYear'

const HOLIDAYS: Record<string, { kind: HolidayKind; label: MessageKey }> = {
  '12-24': { kind: 'christmasEve', label: 'holiday.christmasEve' },
  '12-25': { kind: 'christmas', label: 'holiday.christmas' },
  '12-31': { kind: 'newYearsEve', label: 'holiday.newYearsEve' },
  '01-01': { kind: 'newYear', label: 'holiday.newYear' },
}

/** Ngày lễ cuối năm rơi vào ngày "YYYY-MM-DD" (để ghi chú trên tiêu đề cột); `null` nếu không phải */
export function holidayOf(specificDate: string | null) {
  return specificDate ? (HOLIDAYS[specificDate.slice(5, 10)] ?? null) : null
}
