import { cn } from '@/lib/utils'
import { useTimeView } from '@/shared/grid/time-view'
import type { EventDetail, FinalSlot } from '@/shared/types'
import { formatFinalSlot, getFinalSlotLabel } from '../finalSlots'

export function FinalizedSlotList({ event, slots, activeId }: {
  event: EventDetail
  slots: FinalSlot[]
  activeId?: string
}) {
  const view = useTimeView()

  return (
    <ul className="space-y-1 text-sm">
      {slots.map((slot) => {
        const { day, time } = formatFinalSlot(slot, event, view)
        const label = getFinalSlotLabel(slot, slots)
        const active = slot.id === activeId
        return (
          <li
            key={slot.id}
            aria-current={active ? 'true' : undefined}
            className={cn('flex flex-wrap items-baseline gap-x-2 tabular-nums', active && 'rounded-md bg-finalized/10 px-2 py-1')}
          >
            {label && <span className="font-semibold text-foreground">{label}</span>}
            <span className="text-muted-foreground">{day} · {time}</span>
          </li>
        )
      })}
    </ul>
  )
}
