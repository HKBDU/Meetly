import { ChevronDown } from 'lucide-react'

import { GoogleCalendarAction } from '@/shared/components/AddToCalendarActions'
import { Button } from '@/shared/components/ui'
import { useTimeView } from '@/shared/grid/time-view'
import type { EventDetail, FinalSlot } from '@/shared/types'
import { formatFinalSlot, getFinalSlotLabel } from '../finalSlots'
import { FinalizedSchedulePopover } from './FinalizedSchedulePopover'

export function FinalizedSlotList({ event, slots }: {
  event: EventDetail
  slots: FinalSlot[]
}) {
  const view = useTimeView()

  return (
    <ul className="divide-y divide-border/70">
      {slots.map((slot) => {
        const { day, time } = formatFinalSlot(slot, event, view)
        const label = getFinalSlotLabel(slot, slots)
        const allDay = slot.startTime === null && slot.endTime === null
        const details = (
          <>
            <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              {label && <span className="text-xs font-medium text-muted-foreground">{label}</span>}
              <span className="text-sm font-semibold tabular-nums">{time}</span>
            </span>
            <span className="text-xs text-muted-foreground">{day}</span>
          </>
        )
        return (
          <li key={slot.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 py-2">
            <div className="min-w-0 grow">
              {allDay ? (
                <FinalizedSchedulePopover event={event} activeSlot={slot}>
                  <Button variant="ghost" type="button" className="-ml-2 h-auto min-h-10 max-w-full justify-start px-2 py-0 text-left whitespace-normal">
                    <span className="grid min-w-0 gap-0.5 font-normal">{details}</span>
                    <ChevronDown className="text-muted-foreground" aria-hidden="true" />
                  </Button>
                </FinalizedSchedulePopover>
              ) : <div className="grid gap-0.5">{details}</div>}
            </div>
            <GoogleCalendarAction event={event} slot={slot} source="overview" label={label} compact />
          </li>
        )
      })}
    </ul>
  )
}
