import { CalendarCheck2 } from 'lucide-react'

import { CalendarDownloadAction } from '@/shared/components/AddToCalendarActions'
import { EventStatus } from '@/shared/constants'
import { useT } from '@/shared/i18n'
import type { EventDetail } from '@/shared/types'
import { getFinalSlots } from '../finalSlots'
import { FinalizedSlotList } from './FinalizedSlotList'

/** Thẻ "Lịch đã chốt" đầu overview: mọi khung đã chốt (chính / dự phòng / từng buổi) và nút thêm vào lịch */
export function FinalizedScheduleSummary({ event }: { event: EventDetail }) {
  const t = useT()
  if (event.status !== EventStatus.Finalized) return null
  const slots = getFinalSlots(event)
  if (!slots.length) return null

  return (
    <section
      aria-labelledby="finalized-overview-title"
      className="mb-6 min-w-0 rounded-2xl border border-finalized/25 bg-finalized-muted/70 p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 id="finalized-overview-title" className="flex min-w-0 items-center gap-2 font-semibold">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-finalized text-finalized-foreground">
            <CalendarCheck2 className="size-4" aria-hidden="true" />
          </span>
          {t('final.title')}
        </h2>
        {slots.some((slot) => slot.role === 'main') && (
          <CalendarDownloadAction event={event} source="overview" multiple={slots.length > 1} compact />
        )}
      </div>
      <FinalizedSlotList event={event} slots={slots} />
    </section>
  )
}
