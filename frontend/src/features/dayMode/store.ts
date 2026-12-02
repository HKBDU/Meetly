import { create } from 'zustand'

/**
 * Ngày rảnh của người đang xem trên event theo ngày. Không persist: luôn nạp lại từ `GET /participants/me`.
 * Tách khỏi store lưới giờ vì hai chế độ không dùng chung dữ liệu.
 */
interface DayVoteState {
  /** Ngày rảnh "YYYY-MM-DD" đang chọn */
  freeDays: string[]
  /** `shortCode:participantId` đã nạp, tránh nạp lại đè lên thao tác đang làm và không dùng nhầm lịch của người khác */
  loadedFor: string | null

  load: (key: string, freeDays: readonly string[]) => void
  setFreeDays: (freeDays: readonly string[]) => void
}

export const dayVoteKey = (shortCode: string, participantId: string) => `${shortCode}:${participantId}`

export const useDayVoteStore = create<DayVoteState>()((set) => ({
  freeDays: [],
  loadedFor: null,
  load: (key, freeDays) => set({ loadedFor: key, freeDays: [...freeDays].sort() }),
  setFreeDays: (freeDays) => set({ freeDays: [...freeDays].sort() }),
}))
