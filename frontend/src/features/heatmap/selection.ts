import { timeSteps, timeToMinutes } from '@/lib/date-time'
import type { FinalizeResult } from '@/shared/api/events'
import { EventStatus, EventType, SLOT_MINUTES } from '@/shared/constants'
import { t, type Translate } from '@/shared/i18n'
import type { EventDetail, FinalSchedule, FinalSlot, FinalSlotInput, FinalizeMode, FinalizeRequest } from '@/shared/types'
import { LOW_ATTENDANCE_THRESHOLD, MAX_FINAL_SLOTS } from './constants'
import { toTimedSchedule } from './finalSlots'
import type { SelectedCell, SlotValidationError } from './types'

export function normalizeSelection(start: SelectedCell, end: SelectedCell): FinalSchedule | null {
  if (start.column.key !== end.column.key) return null
  return {
    specificDate: start.column.specificDate,
    dayOfWeek: start.column.dayOfWeek,
    startTime: start.row.startTime < end.row.startTime ? start.row.startTime : end.row.startTime,
    endTime: start.row.endTime > end.row.endTime ? start.row.endTime : end.row.endTime,
  }
}

export function isValidSchedule(event: EventDetail, slot: FinalSchedule): boolean {
  const correctDay =
    event.eventType === EventType.Dates
      ? slot.dayOfWeek === null &&
        slot.specificDate !== null &&
        event.availableDates.includes(slot.specificDate)
      : slot.specificDate === null &&
        slot.dayOfWeek !== null &&
        event.availableWeekdays.includes(slot.dayOfWeek)
  const start = timeToMinutes(slot.startTime)
  const end = timeToMinutes(slot.endTime)
  const dailyStart = timeToMinutes(event.dailyStartTime)
  const dailyEnd = timeToMinutes(event.dailyEndTime)
  return (
    correctDay &&
    Number.isFinite(start) &&
    Number.isFinite(end) &&
    Number.isFinite(dailyStart) &&
    Number.isFinite(dailyEnd) &&
    start >= dailyStart &&
    end <= dailyEnd &&
    start < end &&
    start % SLOT_MINUTES === 0 &&
    end % SLOT_MINUTES === 0
  )
}

export function isSameSlot(a: FinalSchedule, b: FinalSchedule): boolean {
  return (
    (a.specificDate ?? null) === (b.specificDate ?? null) &&
    (a.dayOfWeek ?? null) === (b.dayOfWeek ?? null) &&
    a.startTime === b.startTime &&
    a.endTime === b.endTime
  )
}

export function getSlotValidationMessage(
  error: SlotValidationError | 'empty',
  translate: Translate = t,
): string {
  switch (error) {
    case 'empty':
      return translate('finalize.errorEmpty')
    case 'overlap':
      return translate('finalize.errorOverlap')
    case 'limitReached':
      return translate('finalize.errorLimit', { max: MAX_FINAL_SLOTS })
    case 'invalid':
      return translate('finalize.errorInvalid')
  }
}

export function slotsOverlap(a: FinalSchedule, b: FinalSchedule): boolean {
  if ((a.specificDate ?? null) !== (b.specificDate ?? null) || (a.dayOfWeek ?? null) !== (b.dayOfWeek ?? null)) {
    return false
  }
  const aStart = timeToMinutes(a.startTime)
  const aEnd = timeToMinutes(a.endTime)
  const bStart = timeToMinutes(b.startTime)
  const bEnd = timeToMinutes(b.endTime)
  if (!Number.isFinite(aStart) || !Number.isFinite(aEnd) || !Number.isFinite(bStart) || !Number.isFinite(bEnd)) {
    return false
  }
  return aStart < bEnd && bStart < aEnd
}

export function validateSlotAddition(
  event: EventDetail,
  existing: readonly FinalSchedule[],
  candidate: FinalSchedule,
): SlotValidationError | null {
  if (!isValidSchedule(event, candidate)) return 'invalid'
  if (existing.length >= MAX_FINAL_SLOTS) return 'limitReached'
  if (existing.some((slot) => slotsOverlap(slot, candidate))) return 'overlap'
  return null
}

export function validateSelectedSlots(
  event: EventDetail,
  slots: readonly FinalSchedule[],
): SlotValidationError | 'empty' | null {
  if (slots.length === 0) return 'empty'
  if (slots.length > MAX_FINAL_SLOTS) return 'limitReached'
  for (let index = 0; index < slots.length; index++) {
    const slot = slots[index]
    if (!isValidSchedule(event, slot)) return 'invalid'
    for (let prev = 0; prev < index; prev++) {
      if (slotsOverlap(slots[prev], slot)) return 'overlap'
    }
  }
  return null
}

export function toFinalSlotInput(slot: FinalSchedule): FinalSlotInput {
  return {
    startDate: slot.specificDate,
    endDate: slot.specificDate,
    dayOfWeek: slot.dayOfWeek,
    startTime: slot.startTime,
    endTime: slot.endTime,
  }
}

export function buildFinalizeRequest(
  slots: readonly FinalSchedule[],
  mode: FinalizeMode = 'series',
  meetingUrl: string | null = null,
): FinalizeRequest {
  return {
    mode,
    slots: slots.map(toFinalSlotInput),
    meetingUrl,
  }
}

export interface SlotAvailabilityStats {
  available: string[]
  missing: string[]
  availableCount: number
  total: number
  isLowAttendance: boolean
}

/**
 * Thống kê số người rảnh trọn một khung giờ (giao tập người tham gia của tất cả ô 15 phút thuộc khung).
 * Mẫu số là tổng người tham gia của event; cảnh báo khi total > 0 và tỷ lệ dưới 50%.
 */
export function getSlotAvailability(
  event: Pick<EventDetail, 'participants' | 'heatmapGrid'>,
  slot: FinalSchedule,
): SlotAvailabilityStats {
  const everyone = event.participants.map((person) => person.username)
  const total = everyone.length
  const steps = timeSteps(slot.startTime, slot.endTime, SLOT_MINUTES)
  if (steps.length === 0) {
    return { available: [], missing: everyone, availableCount: 0, total, isLowAttendance: total > 0 }
  }

  const cellParticipants = new Map<string, string[]>()
  for (const cell of event.heatmapGrid) {
    if ((cell.specificDate ?? null) === (slot.specificDate ?? null) && (cell.dayOfWeek ?? null) === (slot.dayOfWeek ?? null)) {
      cellParticipants.set(cell.startTime.slice(0, 5), cell.participants)
    }
  }

  let intersection: string[] | null = null
  for (const step of steps) {
    const names = cellParticipants.get(step)
    if (!names || names.length === 0) {
      intersection = []
      break
    }
    if (intersection === null) {
      intersection = names
    } else {
      const current = new Set(names)
      intersection = intersection.filter((name) => current.has(name))
      if (intersection.length === 0) break
    }
  }

  const finalSet = new Set(intersection ?? [])
  const available = everyone.filter((name) => finalSet.has(name))
  const missing = everyone.filter((name) => !finalSet.has(name))
  const availableCount = available.length
  return {
    available,
    missing,
    availableCount,
    total,
    isLowAttendance: total > 0 && availableCount < total * LOW_ATTENDANCE_THRESHOLD,
  }
}

function normalizeTime(value: string | null): string | null {
  return value === null ? null : value.replace(/^(\d{2}:\d{2}):00$/, '$1')
}

function sameFinalSlot(returned: FinalSlot, sent: FinalSlotInput): boolean {
  return (
    (returned.startDate ?? null) === (sent.startDate ?? null) &&
    (returned.endDate ?? null) === (sent.endDate ?? null) &&
    (returned.dayOfWeek ?? null) === (sent.dayOfWeek ?? null) &&
    normalizeTime(returned.startTime) === normalizeTime(sent.startTime) &&
    normalizeTime(returned.endTime) === normalizeTime(sent.endTime)
  )
}

/**
 * Kiểm tra response chốt mới: bắt buộc có `finalSlots` khớp đủ số lượng, thứ tự,
 * vai trò và dữ liệu của từng khung vừa gửi (không fallback sang `finalSchedule`).
 */
export function isValidFinalizeResponse(
  event: EventDetail,
  payload: FinalizeRequest,
  result: FinalizeResult | null | undefined,
): boolean {
  if (!result || result.status !== EventStatus.Finalized) return false
  if (!Array.isArray(result.finalSlots) || payload.slots.length === 0) return false
  if (result.finalSlots.length !== payload.slots.length) return false

  const ordered = result.finalSlots.toSorted((a, b) => a.order - b.order)
  return ordered.every((slot, index) => {
    const sent = payload.slots[index]
    const expectedRole = payload.mode === 'backup' && index > 0 ? 'backup' : 'main'
    if (
      typeof slot.order !== 'number' ||
      slot.order !== index + 1 ||
      slot.role !== expectedRole ||
      !sameFinalSlot(slot, sent)
    ) {
      return false
    }
    if (sent.startTime === null && sent.endTime === null) return true
    const schedule = toTimedSchedule(slot)
    return schedule !== null && isValidSchedule(event, schedule)
  })
}

export async function finalizeEventWithCache(
  event: EventDetail,
  payload: FinalizeRequest,
  requestFinalize: (payload: FinalizeRequest) => Promise<FinalizeResult>,
  applyCache: (result: FinalizeResult) => void,
): Promise<FinalizeResult> {
  const result = await requestFinalize(payload)
  if (!isValidFinalizeResponse(event, payload, result)) {
    throw new Error(t('finalize.badResponse'))
  }
  applyCache(result)
  return result
}

export async function runFinalizeSubmission({
  event,
  slots,
  mode,
  onFinalize,
  isActive = () => true,
  onSuccess,
  onError,
}: {
  event: EventDetail
  slots: readonly FinalSchedule[]
  mode: FinalizeMode
  onFinalize: (payload: FinalizeRequest) => Promise<FinalizeResult>
  isActive?: () => boolean
  onSuccess: (result: FinalizeResult) => void
  onError: (message: string) => void
}): Promise<boolean> {
  const validation = validateSelectedSlots(event, slots)
  if (validation) {
    onError(getSlotValidationMessage(validation))
    return false
  }

  try {
    const payload = buildFinalizeRequest(slots, mode, null)
    const result = await onFinalize(payload)
    if (!isActive()) return false
    if (!isValidFinalizeResponse(event, payload, result)) {
      throw new Error(t('finalize.badResponse'))
    }
    onSuccess(result)
    return true
  } catch (failure) {
    if (isActive()) {
      onError(failure instanceof Error ? failure.message : t('api.finalize'))
    }
    return false
  }
}
