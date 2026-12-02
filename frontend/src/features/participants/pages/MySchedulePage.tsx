import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { getMyParticipant } from '@/shared/api/events'
import { DaySchedule } from '@/features/dayMode/components/DaySchedule'
import { isDayEvent } from '@/features/dayMode/granularity'
import { EventStatus } from '@/shared/constants'
import { BusyImportDraftActions, BusyImportDraftNotice } from '@/features/participants/components/BusyImportDraftBar'
import { EventInfoBar } from '@/features/participants/components/EventInfoBar'
import { RealtimeStatus } from '@/shared/components/RealtimeStatus'
import { PersonalScheduleGrid } from '@/features/participants/components/PersonalScheduleGrid'
import { ScheduleActionsBar } from '@/features/participants/components/ScheduleActionsBar'
import { googleCalendarTokenProvider } from '@/features/participants/googleFreeBusy'
import { expandRangesToSlotIds } from '@/features/participants/gridUtils'
import { useAutoSaveSchedule } from '@/features/participants/hooks/useAutoSaveSchedule'
import { useGoogleBusyImport } from '@/features/participants/hooks/useGoogleBusyImport'
import { useScheduleGrid } from '@/features/participants/hooks/useScheduleGrid'
import { useParticipantStore } from '@/features/participants/store'
import { PageLoader } from '@/shared/components/MeetlyLoader'
import { useT } from '@/shared/i18n'
import { useEventOutlet } from './eventOutlet'

/** Màn lịch cá nhân `/e/:shortCode/me`: event theo ngày chọn ngày rảnh trên lịch tháng, còn lại tô lưới giờ */
export function MySchedulePage() {
  const { shortCode, event } = useEventOutlet()
  if (!isDayEvent(event)) return <HourSchedulePage />
  return (
    <div className="flex flex-col">
      <EventInfoBar event={event} locked={event.status !== EventStatus.Open} />
      <RealtimeStatus shortCode={event.shortCode} />
      <DaySchedule shortCode={shortCode} event={event} />
    </div>
  )
}

function HourSchedulePage() {
  const t = useT()
  const { shortCode, event } = useEventOutlet()
  const grid = useScheduleGrid(event)
  const loadedSlotsFor = useParticipantStore((s) => s.loadedSlotsFor)
  const loadSlots = useParticipantStore((s) => s.loadSlots)
  const { triggerAutoSave, isSaving } = useAutoSaveSchedule(shortCode, grid)
  const googleImport = useGoogleBusyImport({ event, grid, getAccessToken: googleCalendarTokenProvider })
  const [manualSelection, setManualSelection] = useState<{ columnKey: string; requestId: number; startTime?: string } | null>(null)

  // Lịch đã lưu luôn lấy từ server (không tin bản trong máy), mỗi phiên chỉ nạp 1 lần
  const needsSlots = loadedSlotsFor !== shortCode
  const me = useQuery({
    queryKey: ['participant-me', shortCode],
    queryFn: () => getMyParticipant(shortCode),
    enabled: needsSlots,
    gcTime: 0,
  })

  useEffect(() => {
    if (needsSlots && me.data && grid) {
      loadSlots(shortCode, expandRangesToSlotIds(me.data.timeSlots, grid.columns, grid.times))
    }
  }, [needsSlots, me.data, grid, loadSlots, shortCode])

  if (!grid) return null

  return (
    <div className="flex flex-col">
      <EventInfoBar event={event} locked={grid.isLocked} />
      <RealtimeStatus shortCode={event.shortCode} />
      {needsSlots && me.error ? (
        <p role="alert" className="p-8 text-center text-sm text-muted-foreground">
          {me.error.message}
        </p>
      ) : needsSlots ? (
        <PageLoader label={t('schedule.loading')} className="min-h-[45dvh]" />
      ) : (
        <>
          <ScheduleActionsBar
            grid={grid}
            meetingUrl={event.meetingUrl}
            triggerAutoSave={triggerAutoSave}
            isSaving={isSaving}
            googleImport={googleImport}
            onManualRangeApplied={(columnKey, startTime) =>
              setManualSelection((current) => ({ columnKey, startTime, requestId: (current?.requestId ?? 0) + 1 }))
            }
          />
          <BusyImportDraftNotice grid={grid} />
          <PersonalScheduleGrid grid={grid} triggerAutoSave={triggerAutoSave} manualSelection={manualSelection} />
          <BusyImportDraftActions grid={grid} triggerAutoSave={triggerAutoSave} />
        </>
      )}
    </div>
  )
}
