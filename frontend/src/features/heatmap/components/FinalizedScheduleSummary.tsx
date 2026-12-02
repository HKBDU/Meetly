import { CalendarCheck2 } from 'lucide-react'

import { AddToCalendarActions } from '@/shared/components/AddToCalendarActions'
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
    <section aria-labelledby="finalized-overview-title" className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-3">
      <div className="flex min-w-0 items-start gap-2">
        <CalendarCheck2 className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden="true" />
        <div className="min-w-0">
          <h2 id="finalized-overview-title" className="text-sm font-semibold">{t('final.title')}</h2>
          <FinalizedSlotList event={event} slots={slots} />
        </div>
      </div>
      {/* Link họp đã có ở dòng "Meeting room" trên header, không lặp nút tham gia ở đây */}
      <AddToCalendarActions event={event} source="overview" showJoin={false} />
    </section>
  )
}
