import { api, getApiErrorMessage } from '@/lib/axios'
import { t } from '@/shared/i18n'
import type { EventDetail } from '@/shared/types'
import type { DayRange } from './dates'

/**
 * TẠM THỜI cho event theo ngày, tới khi `finalizeEvent()` dạng mới `{ mode, slots }` trong `shared/api/events.ts`
 * và type `FinalSlot` trong `shared/types` có trên nhánh chính. Lúc đó đổi sang dùng hàm và type chung rồi xoá file này.
 */

/** Một khung đã chốt như BE trả (`finalSlots[i]`); event theo ngày không có giờ */
export interface DayFinalSlot {
  id: string
  order: number
  role: 'main' | 'backup'
  startDate: string | null
  endDate: string | null
  dayOfWeek: number | null
  startTime: string | null
  endTime: string | null
}

export interface FinalizeDaysResult {
  status: 2
  finalSlots: DayFinalSlot[]
  /** BE trả `null` khi chốt cả ngày */
  finalSchedule: null
  meetingUrl: string | null
  revision: number
}

/** Tối đa số khung một lần chốt, khớp `InputLimits.MaxFinalSlots` bên BE */
export const MAX_FINAL_SLOTS = 10

/**
 * Chốt một hoặc nhiều dải ngày. Event theo ngày luôn dùng `series` và khung không có giờ.
 * `meetingUrl: null` để BE giữ link họp admin đã gắn.
 */
export async function finalizeDays(shortCode: string, ranges: readonly DayRange[]): Promise<FinalizeDaysResult> {
  try {
    const response = await api.post<FinalizeDaysResult>(`/events/${encodeURIComponent(shortCode)}/finalize`, {
      mode: 'series',
      slots: ranges.map((range) => ({
        startDate: range.startDate,
        endDate: range.endDate,
        dayOfWeek: null,
        startTime: null,
        endTime: null,
      })),
      meetingUrl: null,
    })
    return response.data
  } catch (error) {
    throw new Error(getApiErrorMessage(error, t('api.finalize')), { cause: error })
  }
}

/** Các dải ngày đã chốt của event; đọc `finalSlots` mà type chung chưa có */
export function finalDayRanges(event: EventDetail): DayRange[] {
  const slots = (event as EventDetail & { finalSlots?: DayFinalSlot[] }).finalSlots ?? []
  return slots
    .filter((slot) => slot.role === 'main' && slot.startDate && slot.endDate)
    .map((slot) => ({ startDate: slot.startDate!, endDate: slot.endDate! }))
}
