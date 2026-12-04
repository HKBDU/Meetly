import type { FinalizeResult } from '@/shared/api/events'
import type { RankedTime } from './suggestions'
import type { TimeColumn, TimeRow } from '@/shared/grid/model'
import type { EditableEvent, EventDetail, FinalSchedule, FinalizeMode, FinalizeRequest, Participant } from '@/shared/types'

export const HeatmapPendingAction = {
  Finalize: 'finalize',
  Update: 'update',
} as const
export type HeatmapPendingAction = (typeof HeatmapPendingAction)[keyof typeof HeatmapPendingAction]

export const HeatmapSelectionMode = {
  View: 'view',
  SelectFinal: 'select-final',
} as const
export type HeatmapSelectionMode = (typeof HeatmapSelectionMode)[keyof typeof HeatmapSelectionMode]

export interface SuggestedSlot extends FinalSchedule {
  participantCount: number
  totalParticipants: number
}

export interface SuggestionParams {
  keyParticipant?: string
  minDuration?: number
}

export interface SelectedCell {
  column: TimeColumn
  row: TimeRow
}

export interface CellDetails {
  dayLabel: string
  startTime: string
  endTime: string
  /** Đọc từ lưới hiện tại mỗi lần render, nên tự đổi khi realtime cập nhật */
  availableNames: string[]
}

export interface SelectedFinalSlot extends FinalSchedule {
  id: string
}

export type SlotValidationError = 'invalid' | 'limitReached' | 'overlap'

export interface SuggestSlotsStatus {
  kind: 'added' | 'partial' | 'none' | 'invalidCount'
  requested: number
  found: number
}

export interface HeatmapPageProps {
  event: EventDetail
  isAdmin?: boolean
  onFinalize?: (payload: FinalizeRequest) => Promise<FinalizeResult>
  onUpdateEvent?: (payload: EditableEvent) => Promise<void>
  onUpdateMeetingUrl?: (meetingUrl: string | null) => Promise<void>
  onOpenMySchedule?: () => void
  /** Mở màn mời (link, tin nhắn mời) */
  onInvite?: () => void
  /** Tên người đang xem, để nhắc điền lịch khi họ chưa có ô rảnh nào */
  currentUsername?: string
}

export interface AvailabilityDetailsProps {
  details: CellDetails | null
  participants: Participant[]
  /** Người được đánh dấu sao (đang trong "Must include") */
  highlighted: string[]
  onMouseEnter?: () => void
  onMouseLeave?: () => void
  /** Bỏ ô đang xem (cả khi đã ghim bằng cách bấm/chạm) */
  onClose?: () => void
  /** Lời hướng dẫn khi chưa chọn ô; mặc định là câu của lưới giờ */
  emptyTitle?: string
  emptyHint?: string
}

export interface ScheduleControlsProps {
  event: EventDetail
  draft: FinalSchedule | null
  selectedSlots: readonly SelectedFinalSlot[]
  selecting: boolean
  disabled: boolean
  slotError: SlotValidationError | null
  suggestStatus: SuggestSlotsStatus | null
  onBegin: () => void
  onCancel: () => void
  onAddDraft: () => void
  onRemoveSlot: (id: string) => void
  onSuggest: (count: number) => void
  onConfirm: () => void
}

export interface FinalizeDialogProps {
  open: boolean
  event: EventDetail
  slots: readonly SelectedFinalSlot[]
  mode: FinalizeMode
  mainSlotId?: string | null
  pending: boolean
  onModeChange: (mode: FinalizeMode) => void
  onSelectMainSlot?: (id: string) => void
  onRemoveSlot: (id: string) => void
  onClose: () => void
  onConfirm: () => void
}

export interface EditEventDialogProps {
  /** `granularity` để form theo ngày ẩn khung giờ */
  event: EditableEvent & Pick<EventDetail, 'granularity'>
  disabled?: boolean
  onSave: (payload: EditableEvent) => Promise<void>
}

export interface EventHeaderProps {
  event: EventDetail
  canEdit: boolean
  disabled: boolean
  canUpdate: boolean
  onOpenMySchedule?: () => void
  onInvite?: () => void
  onUpdateMeetingUrl?: (meetingUrl: string | null) => Promise<void>
  onUpdateEvent: (payload: EditableEvent) => Promise<void>
  /** Để không báo "vừa cập nhật" cho chính mình */
  currentUsername?: string
}

export interface HeatmapWorkspaceProps {
  event: EventDetail
  canEdit: boolean
  bestTimes: RankedTime[]
  duration: number
  mustInclude: string[]
  onDurationChange: (minutes: number) => void
  onMustIncludeChange: (names: string[]) => void
  pending: HeatmapPendingAction | null
  onFinalize?: (payload: FinalizeRequest) => Promise<FinalizeResult>
  onPendingChange: (action: HeatmapPendingAction | null) => void
}
