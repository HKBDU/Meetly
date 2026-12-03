import { formatDate } from '@/lib/date-time'
import { describeRange, type TimeView } from '@/shared/grid/time-view'
import { t } from '@/shared/i18n'
import type { EventDetail, FinalSchedule, FinalSlot } from '@/shared/types'
import type { SelectedCell } from './types'

export function getFinalSlots({ finalSlots, finalSchedule }: Pick<EventDetail, 'finalSlots' | 'finalSchedule'>): FinalSlot[] {
  if (finalSlots?.length) return finalSlots.toSorted((a, b) => a.order - b.order)
  if (!finalSchedule) return []
  return [{
    id: 'legacy',
    order: 1,
    role: 'main',
    startDate: finalSchedule.specificDate,
    endDate: finalSchedule.specificDate,
    dayOfWeek: finalSchedule.dayOfWeek,
    startTime: finalSchedule.startTime,
    endTime: finalSchedule.endTime,
  }]
}

export function toTimedSchedule(slot: FinalSlot): FinalSchedule | null {
  if (slot.startTime === null || slot.endTime === null) return null
  return {
    specificDate: slot.startDate,
    dayOfWeek: slot.dayOfWeek,
    startTime: slot.startTime,
    endTime: slot.endTime,
  }
}

export function formatFinalSlot(
  slot: FinalSlot,
  event: Pick<EventDetail, 'timezone'>,
  view: TimeView | null = null,
  finalized = true,
) {
  const timed = toTimedSchedule(slot)
  if (timed) return describeRange(view, timed, event.timezone, finalized)
  const start = slot.startDate ? formatDate(slot.startDate) : ''
  const end = slot.endDate && slot.endDate !== slot.startDate ? formatDate(slot.endDate) : ''
  return { day: end ? `${start} – ${end}` : start, time: t('finalized.allDay'), zone: null }
}

export function getFinalSlotLabel(slot: FinalSlot, slots: FinalSlot[]): string | undefined {
  if (slots.length <= 1) return
  if (!slots.some((item) => item.role === 'backup')) {
    return t('finalized.session', { count: slot.order })
  }
  return slot.role === 'main' ? t('finalized.main') : t('finalized.backup', { count: slot.order - 1 })
}

export function getFinalSlotAt(slots: FinalSlot[], { column, row }: SelectedCell): FinalSlot | undefined {
  return slots.find((slot) =>
    slot.startDate === column.specificDate &&
    slot.dayOfWeek === column.dayOfWeek &&
    slot.startTime !== null && slot.startTime <= row.startTime &&
    slot.endTime !== null && slot.endTime >= row.endTime,
  )
}

export function isDateFinalized(slots: FinalSlot[], date: string): boolean {
  return slots.some((slot) =>
    slot.startTime === null && slot.endTime === null &&
    slot.startDate !== null && slot.startDate <= date &&
    slot.endDate !== null && slot.endDate >= date,
  )
}
