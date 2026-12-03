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
  /**
   * Bản nháp khi nhập giờ bận từ Google Calendar: ngày RẢNH đề xuất, chưa gửi BE.
   * Khác `null` thì lịch hiện và sửa bản nháp, autosave tạm dừng tới khi Áp dụng hoặc Huỷ.
   */
  draftFreeDays: string[] | null

  load: (key: string, freeDays: readonly string[]) => void
  /** Sửa bản nháp nếu đang mở, không thì sửa ngày rảnh thật */
  setFreeDays: (freeDays: readonly string[]) => void
  startDraft: (freeDays: readonly string[]) => void
  /** Bản nháp thành ngày rảnh thật; bên gọi tự trigger autosave */
  applyDraft: () => void
  discardDraft: () => void
}

export const dayVoteKey = (shortCode: string, participantId: string) => `${shortCode}:${participantId}`

export const useDayVoteStore = create<DayVoteState>()((set) => ({
  freeDays: [],
  loadedFor: null,
  draftFreeDays: null,
  load: (key, freeDays) => set({ loadedFor: key, freeDays: [...freeDays].sort(), draftFreeDays: null }),
  setFreeDays: (freeDays) =>
    set((state) => (state.draftFreeDays ? { draftFreeDays: [...freeDays].sort() } : { freeDays: [...freeDays].sort() })),
  startDraft: (freeDays) => set({ draftFreeDays: [...freeDays].sort() }),
  applyDraft: () => set((state) => (state.draftFreeDays ? { freeDays: state.draftFreeDays, draftFreeDays: null } : state)),
  discardDraft: () => set({ draftFreeDays: null }),
}))
