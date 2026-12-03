import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BellRing, CalendarArrowDown, CalendarCheck, CloudCheck } from 'lucide-react'

import { getMyParticipant } from '@/shared/api/events'
import { MeetingRoomAction } from '@/features/heatmap/components/MeetingRoomAction'
import { normalizeMeetingLink } from '@/features/heatmap/meetingLink'
import { googleCalendarTokenProvider } from '@/features/participants/googleFreeBusy'
import { useParticipantStore } from '@/features/participants/store'
import { EventStatus } from '@/shared/constants'
import { Button } from '@/shared/components/ui/button'
import { MeetlyLoader, PageLoader } from '@/shared/components/MeetlyLoader'
import { useT } from '@/shared/i18n'
import type { EventDetail } from '@/shared/types'
import { useAutoSaveDays } from '../hooks/useAutoSaveDays'
import { useDayBusyImport } from '../hooks/useDayBusyImport'
import { dayVoteKey, useDayVoteStore } from '../store'
import { DayAvailabilityCalendar } from './DayAvailabilityCalendar'

/** Lịch cá nhân của event theo ngày: thanh thao tác, lịch tháng chọn ngày rảnh và bản nháp nhập từ Google */
export function DaySchedule({ shortCode, event }: { shortCode: string; event: EventDetail }) {
  const t = useT()
  const participantId = useParticipantStore((s) => s.auth?.participantId ?? '')
  const hasEmailSubscribed = useParticipantStore((s) => s.hasEmailSubscribed)
  const openEmailDialog = useParticipantStore((s) => s.openEmailDialog)
  const freeDays = useDayVoteStore((s) => s.freeDays)
  const draftFreeDays = useDayVoteStore((s) => s.draftFreeDays)
  const loadedFor = useDayVoteStore((s) => s.loadedFor)
  const load = useDayVoteStore((s) => s.load)
  const setFreeDays = useDayVoteStore((s) => s.setFreeDays)
  const applyDraft = useDayVoteStore((s) => s.applyDraft)
  const discardDraft = useDayVoteStore((s) => s.discardDraft)
  const locked = event.status !== EventStatus.Open
  const { triggerAutoSave, isSaving } = useAutoSaveDays(shortCode, locked)
  const googleImport = useDayBusyImport({ event, locked, getAccessToken: googleCalendarTokenProvider })

  // Ngày đã lưu luôn lấy từ server, mỗi phiên chỉ nạp 1 lần để không đè lên thao tác đang làm
  const key = dayVoteKey(shortCode, participantId)
  const needsDays = loadedFor !== key
  const me = useQuery({
    queryKey: ['participant-me', shortCode],
    queryFn: () => getMyParticipant(shortCode),
    enabled: needsDays,
    gcTime: 0,
  })

  // Ngày bị admin xoá khỏi event thì không còn hiện, cũng không gửi lại
  const eventDays = event.availableDates
  useEffect(() => {
    if (needsDays && me.data) load(key, (me.data.availableDays ?? []).filter((day) => eventDays.includes(day)))
  }, [needsDays, me.data, load, key, eventDays])

  // Event bị chốt trong lúc đang xem bản nháp thì lịch đã khoá, bản nháp không còn ý nghĩa
  const hasDraft = draftFreeDays !== null && !locked
  useEffect(() => {
    if (draftFreeDays !== null && locked) discardDraft()
  }, [draftFreeDays, locked, discardDraft])

  const shownDays = (hasDraft ? draftFreeDays : freeDays).filter((day) => eventDays.includes(day))
  const validMeetingUrl = normalizeMeetingLink(event.meetingUrl ?? '').url
  // Đang xem bản nháp thì chỉ sửa trên lịch, xong mới Áp dụng / Huỷ
  const editLocked = locked || hasDraft

  function change(next: readonly string[]) {
    setFreeDays(next)
    triggerAutoSave()
  }

  if (needsDays && me.error) {
    return (
      <p role="alert" className="p-8 text-center text-sm text-muted-foreground">
        {me.error.message}
      </p>
    )
  }
  if (needsDays) return <PageLoader label={t('schedule.loading')} className="min-h-[45dvh]" />

  return (
    <div className="flex flex-col gap-3 px-3 pb-6 sm:px-4">
      <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-col items-start gap-2">
          {validMeetingUrl && (
            <div className="flex min-w-0 flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:gap-2">
              <span className="shrink-0 text-xs font-medium text-foreground">Meeting room:</span>
              <MeetingRoomAction meetingUrl={validMeetingUrl} mode="open" className="max-w-[calc(100vw-2rem)]" />
            </div>
          )}
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={editLocked} onClick={() => change(eventDays)}>
              {t('dayMode.selectAll')}
            </Button>
            {googleImport.canImport && (
              <Button
                variant="outline"
                size="sm"
                disabled={editLocked || googleImport.isImporting}
                onClick={googleImport.importFromGoogle}
                onPointerEnter={googleImport.prepareImport}
                onFocus={googleImport.prepareImport}
                aria-label={t('import.button')}
                title={t('import.button')}
              >
                {googleImport.isImporting ? <MeetlyLoader size="xs" decorative /> : <CalendarArrowDown />}
                {/* Mobile chật: chỉ hiện icon, tên nút nằm ở aria-label */}
                <span className="hidden sm:inline">{t('import.button')}</span>
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              disabled={editLocked || shownDays.length === 0}
              onClick={() => change([])}
            >
              {t('actions.clearAll')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground"
              onClick={openEmailDialog}
              aria-label={hasEmailSubscribed ? t('actions.emailOn') : t('actions.emailOff')}
              title={hasEmailSubscribed ? t('actions.emailOn') : t('actions.emailOff')}
            >
              {hasEmailSubscribed ? <BellRing className="text-brand" /> : <BellRing />}
            </Button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 sm:justify-end">
          <span className="text-sm font-medium tabular-nums">
            {t('dayMode.freeCount', { count: shownDays.length, total: eventDays.length })}
          </span>
          <span role="status" className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            {isSaving ? (
              <>
                <MeetlyLoader size="xs" decorative /> {t('common.saving')}
              </>
            ) : (
              <>
                <CloudCheck className="size-3.5 text-brand" /> {t('actions.saved')}
              </>
            )}
          </span>
        </div>
      </div>

      {hasDraft && (
        <p role="status" className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 font-medium text-brand">
            <CalendarCheck className="size-3.5" aria-hidden="true" />
            {t('import.draftTitle')}
          </span>
          <span className="text-muted-foreground">{t('dayMode.draftHint')}</span>
        </p>
      )}

      <div className="mx-auto w-full max-w-4xl">
        <DayAvailabilityCalendar eventDays={eventDays} value={shownDays} onChange={change} locked={locked} draft={hasDraft} />
      </div>

      {hasDraft && (
        <div
          role="toolbar"
          aria-label={t('import.draftTitle')}
          className="pointer-events-none sticky bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex justify-center gap-2 pb-2"
        >
          <Button
            variant="outline"
            size="sm"
            className="hover-shine pointer-events-auto h-8 rounded-full bg-card/95 px-4 shadow-lg backdrop-blur [--shine:color-mix(in_oklab,var(--foreground)_16%,transparent)]"
            onClick={discardDraft}
          >
            {t('import.discard')}
          </Button>
          <Button
            size="sm"
            className="hover-shine pointer-events-auto h-8 rounded-full px-5 shadow-lg"
            onClick={() => {
              applyDraft()
              triggerAutoSave()
            }}
          >
            {t('import.apply')}
          </Button>
        </div>
      )}
    </div>
  )
}
