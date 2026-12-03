import { CalendarCheck2 } from 'lucide-react'

import { CalendarDownloadAction } from '@/shared/components/AddToCalendarActions'
import { EventStatus } from '@/shared/constants'
import { useT } from '@/shared/i18n'
import type { EventDetail } from '@/shared/types'
import { getFinalSlots } from '../finalSlots'
import { FinalizedSlotList } from './FinalizedSlotList'

export function FinalizedScheduleSummary({ event }: { event: EventDetail }) {
  const t = useT()
  if (event.status !== EventStatus.Finalized) return null
  const slots = getFinalSlots(event)
  if (!slots.length) return null

  return (
    <section
      aria-labelledby="finalized-overview-title"
      className="mb-6 min-w-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 border-b border-border/70">
        <h2 id="finalized-overview-title" className="flex min-w-0 items-center gap-2 py-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
          <CalendarCheck2 className="size-4 shrink-0 text-finalized" aria-hidden="true" />
          {t('final.title')}
        </h2>
        {slots.some((slot) => slot.role === 'main') && (
          <CalendarDownloadAction event={event} source="overview" multiple={slots.length > 1} />
        )}
      </div>
      <FinalizedSlotList event={event} slots={slots} />
    </section>
  )
}
