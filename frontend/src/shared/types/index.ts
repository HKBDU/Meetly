/**
 * Model dùng chung cho một event, khớp response `GET /api/v1/events/{shortCode}`.
 * Đây là nguồn dữ liệu duy nhất cho cả heatmap lẫn lưới cá nhân (xem `useEventQuery`).
 */

export type EventType = 1 | 2
export type EventStatus = 1 | 2 | 3
/** 0 = Chủ nhật ... 6 = Thứ Bảy */
export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6

export interface Participant {
  username: string
}

export interface HeatmapCellData {
  specificDate: string | null
  dayOfWeek: DayOfWeek | null
  /** "HH:mm" */
  startTime: string
  participants: string[]
  count: number
}

/** Người tham gia chọn khung giờ (`hours`) hay chỉ chọn cả ngày (`days`). Chỉ đặt được lúc tạo event */
export type EventGranularity = 'hours' | 'days'

/** Một ngày trong heatmap của event theo ngày */
export interface DayHeatmapCell {
  /** "YYYY-MM-DD" */
  date: string
  participants: string[]
  count: number
}

export interface FinalSchedule {
  specificDate: string | null
  dayOfWeek: DayOfWeek | null
  startTime: string
  endTime: string
}

export interface FinalSlot {
  id: string
  order: number
  role: 'main' | 'backup'
  startDate: string | null
  endDate: string | null
  dayOfWeek: DayOfWeek | null
  startTime: string | null
  endTime: string | null
}

export type FinalizeMode = 'series' | 'backup'

export interface FinalSlotInput {
  startDate: string | null
  endDate: string | null
  dayOfWeek: DayOfWeek | null
  startTime: string | null
  endTime: string | null
}

export interface FinalizeRequest {
  mode: FinalizeMode
  slots: FinalSlotInput[]
  meetingUrl: string | null
}

export interface EventDetail {
  title: string
  shortCode: string
  url: string
  eventType: EventType
  timezone: string
  availableDates: string[]
  availableWeekdays: DayOfWeek[]
  /** "HH:mm" */
  dailyStartTime: string
  dailyEndTime: string
  status: EventStatus
  revision: number
  participants: Participant[]
  heatmapGrid: HeatmapCellData[]
  /** BE bản cũ chưa có trường này: coi như `hours` */
  granularity?: EventGranularity
  /** Mỗi ngày của event một ô; mảng rỗng với event theo giờ */
  dayHeatmap?: DayHeatmapCell[]
  finalSlots?: FinalSlot[]
  finalSchedule?: FinalSchedule | null
  meetingUrl: string | null
  /**
   * Chỉ có ở client, do realtime ghi (`AvailabilityChanged`): revision của lần tải event mà lưới đang dựa vào,
   * và revision lần cuối áp lịch của từng người. Tải lại event thì mất, nghĩa là lưới lại khớp hẳn với server.
   */
  snapshotRevision?: number
  liveRevisions?: Record<string, number>
}

/** Phần event mà admin sửa được qua `PUT /events/{shortCode}` */
export type EditableEvent = Pick<
  EventDetail,
  'title' | 'eventType' | 'availableDates' | 'availableWeekdays' | 'dailyStartTime' | 'dailyEndTime'
>
