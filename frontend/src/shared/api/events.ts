import { api, getApiErrorMessage } from '@/lib/axios'
import { t, type MessageKey } from '@/shared/i18n'
import type { DayOfWeek, EditableEvent, EventDetail, EventGranularity, EventType, FinalizeRequest } from '@/shared/types'

/**
 * Mọi request của một event. Token của participant hiện tại do interceptor trong
 * `lib/axios` gắn, nên các hàm ở đây không nhận token.
 */

const eventEndpoint = (shortCode: string, suffix = '') =>
  `/events/${encodeURIComponent(shortCode)}${suffix}`

/** Đổi lỗi axios thành `Error` với câu theo ngôn ngữ đang chọn để nơi gọi toast trực tiếp */
async function unwrap<T>(request: Promise<{ data: T }>, fallback: MessageKey): Promise<T> {
  try {
    return (await request).data
  } catch (error) {
    throw new Error(getApiErrorMessage(error, t(fallback)), { cause: error })
  }
}

export interface EventFieldsRequest {
  title: string
  eventType: EventType
  availableDates: string[]
  availableWeekdays: DayOfWeek[]
  dailyStartTime: string
  dailyEndTime: string
}

export interface CreateEventRequest extends EventFieldsRequest {
  admin: { username: string; password: string }
  /** Mặc định `hours`. `days` chỉ đi với ngày cụ thể; BE bỏ qua khung giờ khi theo ngày */
  granularity?: EventGranularity
}

/** `accessToken` là token admin của người vừa tạo event */
export interface CreatedEvent {
  shortCode: string
  url: string
  participantId: string
  isAdmin: boolean
  accessToken: string
  expiresAt: string
  status: number
  revision: number
}

export interface FinalizeResult extends Pick<EventDetail, 'finalSlots' | 'finalSchedule'> {
  status: 2
  meetingUrl: string | null
  revision: number
}

export interface MeetingUrlResult {
  meetingUrl: string | null
  revision: number
}

/** Một khoảng thời gian liên tục trong lịch rảnh */
export interface TimeSlotRange {
  specificDate: string | null
  dayOfWeek: DayOfWeek | null
  startTime: string
  endTime: string
}

export interface ParticipantAccess {
  participantId: string
  username: string
  isAdmin: boolean
  isNewParticipant: boolean
  accessToken: string
  expiresAt: string
  eventStatus: number
  revision: number
  timeSlots: TimeSlotRange[]
  /** Ngày rảnh đã lưu ("YYYY-MM-DD") của event theo ngày; BE bản cũ không có */
  availableDays?: string[]
}

export interface MyParticipant {
  participantId: string
  username: string
  isAdmin: boolean
  timeSlots: TimeSlotRange[]
  /** Ngày rảnh đã lưu ("YYYY-MM-DD") của event theo ngày; BE bản cũ không có */
  availableDays?: string[]
  eventStatus: number
  revision: number
}

export interface SaveAvailabilityRequest {
  /** Email nhận thông báo chốt lịch; BE REPLACE toàn bộ lịch nên gửi kèm lịch hiện tại */
  email?: string
  /** Event theo ngày phải gửi mảng rỗng */
  timeSlots: TimeSlotRange[]
  /**
   * Event theo ngày: thay toàn bộ ngày rảnh. Bỏ trường này thì BE giữ nguyên ngày đã lưu
   * (dùng khi chỉ đăng ký email)
   */
  availableDays?: string[]
}

export function getEvent(shortCode: string): Promise<EventDetail> {
  return unwrap(api.get<EventDetail>(eventEndpoint(shortCode)), 'api.loadEvent')
}

/** Múi giờ IANA của máy người tạo (VD "Asia/Tokyo"); BE tự dùng giờ Việt Nam nếu không đọc được */
function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined
  } catch {
    return undefined
  }
}

/** Gửi kèm múi giờ của người tạo để lịch .ics và Google Calendar ra đúng giờ địa phương của họ */
export function createEvent(payload: CreateEventRequest): Promise<CreatedEvent> {
  return unwrap(
    api.post<CreatedEvent>('/events', { ...payload, timezone: browserTimeZone() }),
    'api.createEvent',
  )
}

export async function updateEvent(shortCode: string, payload: EditableEvent): Promise<void> {
  await unwrap(
    api.put<null>(eventEndpoint(shortCode), payload),
    'api.updateEvent',
  )
}

export function finalizeEvent(shortCode: string, payload: FinalizeRequest): Promise<FinalizeResult> {
  return unwrap(
    api.post<FinalizeResult>(eventEndpoint(shortCode, '/finalize'), payload),
    'api.finalize',
  )
}

export function updateMeetingUrl(shortCode: string, meetingUrl: string | null): Promise<MeetingUrlResult> {
  return unwrap(
    api.put<MeetingUrlResult>(eventEndpoint(shortCode, '/meeting-url'), { meetingUrl }),
    'api.updateMeetingUrl',
  )
}

export function accessParticipant(
  shortCode: string,
  credentials: { username: string; password?: string },
): Promise<ParticipantAccess> {
  return unwrap(
    api.post<ParticipantAccess>(eventEndpoint(shortCode, '/participants/access'), credentials, {
      keepSessionOn401: true,
    }),
    'api.join',
  )
}

export function getMyParticipant(shortCode: string): Promise<MyParticipant> {
  return unwrap(
    api.get<MyParticipant>(eventEndpoint(shortCode, '/participants/me')),
    'api.loadSchedule',
  )
}

export function saveAvailability(
  shortCode: string,
  payload: SaveAvailabilityRequest,
): Promise<{ revision: number }> {
  return unwrap(
    api.put<{ revision: number }>(eventEndpoint(shortCode, '/participants/me/availability'), payload),
    'api.save',
  )
}
