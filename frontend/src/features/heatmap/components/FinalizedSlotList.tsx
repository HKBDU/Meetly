import { ChevronDown } from 'lucide-react'

import { cn } from '@/lib/utils'
import { GoogleCalendarAction } from '@/shared/components/AddToCalendarActions'
import { useTimeView } from '@/shared/grid/time-view'
import type { EventDetail, FinalSlot } from '@/shared/types'
import { formatFinalSlot, getFinalSlotLabel } from '../finalSlots'
import { FinalizedSchedulePopover } from './FinalizedSchedulePopover'

/** Mỗi khung đã chốt một dòng: nhãn (Chính / Dự phòng / Buổi n) · giờ · ngày, khung chính có nút Google Calendar */
export function FinalizedSlotList({ event, slots }: {
  event: EventDetail
  slots: FinalSlot[]
}) {
  const view = useTimeView()

  return (
    <ul className="mt-3 grid gap-1.5">
      {slots.map((slot) => {
        const { day, time } = formatFinalSlot(slot, event, view)
        const label = getFinalSlotLabel(slot, slots)
        const backup = slot.role === 'backup'
        const allDay = slot.startTime === null && slot.endTime === null
        const details = (
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className={cn('text-sm font-semibold tabular-nums', backup && 'text-muted-foreground')}>{time}</span>
            <span className="text-sm text-muted-foreground">{day}</span>
          </span>
        )
        return (
          <li
            key={slot.id}
            className={cn(
              'flex min-h-12 items-center gap-3 rounded-xl px-3 py-2',
              backup ? 'bg-card/50' : 'bg-card shadow-xs',
            )}
          >
            {label && (
              <span
                className={cn(
                  'w-20 shrink-0 truncate rounded-full px-2 py-0.5 text-center text-xs font-medium',
                  backup ? 'border border-finalized/30 text-finalized' : 'bg-finalized text-finalized-foreground',
                )}
              >
                {label}
              </span>
            )}
            <div className="min-w-0 flex-1">
              {allDay ? (
                // Cả ngày không có ô trên lưới giờ: bấm để mở cùng popover chi tiết như trên lịch tháng
                <FinalizedSchedulePopover event={event} activeSlot={slot}>
                  <button type="button" className="-mx-1 flex max-w-full items-center gap-1 rounded-md px-1 text-left hover:bg-muted/60">
                    {details}
                    <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </button>
                </FinalizedSchedulePopover>
              ) : (
                details
              )}
            </div>
            <GoogleCalendarAction event={event} slot={slot} source="overview" label={label} compact />
          </li>
        )
      })}
    </ul>
  )
}
