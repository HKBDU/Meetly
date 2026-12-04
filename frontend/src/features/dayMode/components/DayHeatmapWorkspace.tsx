import { useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { trackEvent } from '@/lib/analytics'
import { dateFormatter, formatDate, fromIsoDate, toIsoDate } from '@/lib/date-time'
import { EventStatus } from '@/shared/constants'
import { finalizeEvent } from '@/shared/api/events'
import { patchEventCache } from '@/shared/hooks'
import { useT } from '@/shared/i18n'
import { celebrateWithSnow } from '@/shared/lib/celebrate'
import { useChristmas } from '@/shared/lib/season'
import type { DayHeatmapCell, EventDetail } from '@/shared/types'
import { AvailabilityDetails } from '@/features/heatmap/components/AvailabilityDetails'
import { FinalizedScheduleSummary } from '@/features/heatmap/components/FinalizedScheduleSummary'
import { daysInRange, groupConsecutiveDays, monthOf, type DayRange } from '../dates'
import { dayRangeKey, longestRun, rankDayRanges, type RankedDayRange } from '../daySuggestions'
import { DayBestPanel } from './DayBestPanel'
import { DayFinalizeDialog, type DayRangeSummary } from './DayFinalizeDialog'
import { DayHeatmap, type InspectMode } from './DayHeatmap'

const DETAILS_HIDE_DELAY_MS = 100
const LENGTH_OPTIONS = [1, 2, 3, 4, 5, 7] as const
const DEFAULT_LENGTH = 3

/** Số ngày và số người rảnh trọn mỗi dải, để admin xem lại trước khi chốt */
function summarize(ranges: readonly DayRange[], cells: readonly DayHeatmapCell[]): DayRangeSummary[] {
  const byDate = new Map(cells.map((cell) => [cell.date, cell.participants]))
  return ranges.map((range) => {
    const days = daysInRange(range)
    let free = new Set(byDate.get(days[0]) ?? [])
    for (const day of days.slice(1)) free = new Set((byDate.get(day) ?? []).filter((name) => free.has(name)))
    return { ...range, days: days.length, available: free.size }
  })
}

/** Overview của event theo ngày: heatmap lịch tháng, gợi ý và chốt dải ngày (admin), khung chi tiết */
export function DayHeatmapWorkspace({ event, canEdit }: { event: EventDetail; canEdit: boolean }) {
  const t = useT()
  const queryClient = useQueryClient()
  const christmas = useChristmas().active
  // Dựng ô theo ngày của event: admin vừa thêm ngày thì ngày đó hiện ngay (0 người) trước khi heatmap mới tải về
  const cells = useMemo(() => {
    const byDate = new Map((event.dayHeatmap ?? []).map((cell) => [cell.date, cell]))
    return [...event.availableDates].sort().map((date) => byDate.get(date) ?? { date, participants: [], count: 0 })
  }, [event.dayHeatmap, event.availableDates])
  const maxRun = useMemo(() => longestRun(event.availableDates), [event.availableDates])
  const lengthOptions = useMemo(() => {
    const options = LENGTH_OPTIONS.filter((days) => days <= maxRun)
    return options.length > 0 ? options : [1]
  }, [maxRun])
  const [length, setLength] = useState(() => Math.min(DEFAULT_LENGTH, Math.max(1, maxRun)))
  const [mustInclude, setMustInclude] = useState<string[]>([])
  const [highlighted, setHighlighted] = useState<RankedDayRange | null>(null)
  const [inspected, setInspected] = useState<string | null>(null)
  // Event luôn có ít nhất một ngày; hôm nay chỉ để an toàn khi dữ liệu thiếu
  const [month, setMonth] = useState(() => monthOf([...event.availableDates].sort()[0] ?? toIsoDate(new Date())))
  const [selecting, setSelecting] = useState(false)
  const [selectedDays, setSelectedDays] = useState<string[]>([])
  /** Các dải đang chờ xác nhận trong hộp thoại */
  const [confirming, setConfirming] = useState<DayRange[] | null>(null)
  const [pending, setPending] = useState(false)
  const pinned = useRef(false)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const active = useRef(true)

  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
      if (hideTimer.current) clearTimeout(hideTimer.current)
    }
  }, [])

  // Admin sửa ngày làm dải dài nhất ngắn lại thì kéo số ngày về mức còn chọn được
  const effectiveLength = lengthOptions.includes(length as (typeof LENGTH_OPTIONS)[number])
    ? length
    : lengthOptions[lengthOptions.length - 1]

  // Tính ngay trên heatmap đang có, realtime đổi là gợi ý đổi theo. Người tham gia chỉ thấy dải tốt nhất được khoanh
  const isOpen = event.status === EventStatus.Open
  const ranges = useMemo(
    () =>
      canEdit
        ? rankDayRanges(cells, event.participants, { length: effectiveLength, mustInclude })
        : isOpen
          ? rankDayRanges(cells, event.participants, { length: effectiveLength, limit: 1 })
          : [],
    [canEdit, isOpen, cells, event.participants, effectiveLength, mustInclude],
  )

  const highlightedDays = useMemo(() => new Set(highlighted?.days ?? []), [highlighted])
  const bestDays = useMemo(() => new Set(ranges[0]?.days ?? []), [ranges])
  const selectedRanges = useMemo(() => groupConsecutiveDays(selectedDays), [selectedDays])
  const selectedSummary = useMemo(() => summarize(selectedRanges, cells), [selectedRanges, cells])
  const confirmingSummary = useMemo(() => (confirming ? summarize(confirming, cells) : []), [confirming, cells])

  function highlight(range: RankedDayRange | null) {
    setHighlighted(range)
    // Lật lịch tới tháng có dải đang xem
    if (range) setMonth(monthOf(range.startDate))
  }

  function cancelHide() {
    if (hideTimer.current) clearTimeout(hideTimer.current)
    hideTimer.current = null
  }
  function scheduleHide() {
    if (pinned.current) return
    cancelHide()
    hideTimer.current = setTimeout(() => {
      setInspected(null)
      hideTimer.current = null
    }, DETAILS_HIDE_DELAY_MS)
  }
  function inspect(date: string, mode: InspectMode) {
    // Đã ghim một ngày thì rê chuột qua ngày khác không thay mất ngày đó
    if (mode === 'hover' && pinned.current) return
    cancelHide()
    pinned.current = mode === 'pin'
    setInspected(date)
  }
  function closeDetails() {
    pinned.current = false
    cancelHide()
    setInspected(null)
  }

  function cancelSelection() {
    setSelecting(false)
    setSelectedDays([])
  }

  /** Tick dải gợi ý: đã chọn đủ cả dải thì bỏ hết, còn không thì thêm các ngày còn thiếu */
  function toggleRange(range: DayRange) {
    const days = daysInRange(range)
    setSelectedDays((current) => {
      const chosen = new Set(current)
      return days.every((day) => chosen.has(day))
        ? current.filter((day) => !days.includes(day))
        : [...current, ...days.filter((day) => !chosen.has(day))]
    })
    setMonth(monthOf(range.startDate))
  }

  function removeRange(range: DayRange) {
    const days = new Set(daysInRange(range))
    setSelectedDays((current) => current.filter((day) => !days.has(day)))
  }

  async function confirmFinalize() {
    if (!canEdit || !confirming || pending) return
    setPending(true)
    try {
      // Event theo ngày luôn chốt kiểu `series`, khung không có giờ; `meetingUrl: null` để BE giữ link đã gắn
      const result = await finalizeEvent(event.shortCode, {
        mode: 'series',
        slots: confirming.map(({ startDate, endDate }) => ({ startDate, endDate, dayOfWeek: null, startTime: null, endTime: null })),
        meetingUrl: null,
      })
      trackEvent('finalize_event', { participants: event.participants.length, granularity: 'days', slots: confirming.length })
      patchEventCache(queryClient, event.shortCode, (current) =>
        result.revision >= current.revision
          ? { ...current, ...result, meetingUrl: result.meetingUrl ?? current.meetingUrl }
          : current,
      )
      if (!active.current) return
      setConfirming(null)
      cancelSelection()
      toast.success(t(christmas ? 'finalize.successXmas' : 'finalize.success'))
      celebrateWithSnow()
    } catch (failure) {
      if (active.current) toast.error(failure instanceof Error ? failure.message : t('api.finalize'))
    } finally {
      if (active.current) setPending(false)
    }
  }

  const inspectedCell = inspected ? cells.find((cell) => cell.date === inspected) : undefined
  const details = inspectedCell && {
    availableNames: inspectedCell.participants,
    dayLabel: dateFormatter({ weekday: 'long' }).format(fromIsoDate(inspectedCell.date)),
    startTime: formatDate(inspectedCell.date),
    endTime: '',
  }

  return (
    <>
      {/* Mobile: gợi ý → heatmap → chi tiết; desktop: heatmap bên trái, cột phải là gợi ý + chi tiết */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="order-2 min-w-0 lg:order-none lg:col-start-1 lg:row-start-1">
          {/* Đã chốt: các dải ngày + "Thêm vào Google Calendar" / "Tải .ics", giống lưới giờ */}
          <FinalizedScheduleSummary event={event} />
          <DayHeatmap
            event={event}
            cells={cells}
            total={event.participants.length}
            month={month}
            onMonthChange={setMonth}
            highlighted={highlightedDays}
            best={bestDays}
            inspected={inspected}
            onInspect={inspect}
            onInspectEnd={scheduleHide}
            selecting={canEdit && selecting}
            selected={selectedDays}
            onSelectedChange={setSelectedDays}
          />
        </div>
        {/* Cột phải xếp theo luồng trang như lưới giờ; mobile `contents` để xếp Chốt ngày → lịch → chi tiết */}
        <div className="max-lg:contents lg:col-start-2 lg:row-start-1 lg:flex lg:min-w-0 lg:flex-col lg:gap-5">
          {canEdit && (
            <div className="order-1 min-w-0">
              <DayBestPanel
                ranges={ranges}
                participants={event.participants}
                length={effectiveLength}
                lengthOptions={lengthOptions}
                mustInclude={mustInclude}
                highlightedKey={highlighted ? dayRangeKey(highlighted) : null}
                onLengthChange={setLength}
                onMustIncludeChange={setMustInclude}
                onHighlight={highlight}
                disabled={pending}
                selectedDays={selectedDays}
                selected={selectedSummary}
                selecting={selecting}
                onToggleSelecting={() => {
                  setHighlighted(null)
                  setSelecting((on) => !on)
                }}
                onToggleRange={toggleRange}
                onRemoveRange={removeRange}
                onConfirm={() => setConfirming(selectedRanges)}
                onCancel={cancelSelection}
              />
            </div>
          )}
          <div className="order-3 min-w-0">
            <AvailabilityDetails
              details={details ?? null}
              participants={event.participants}
              highlighted={mustInclude}
              onMouseEnter={cancelHide}
              onMouseLeave={scheduleHide}
              onClose={closeDetails}
              emptyTitle={t('dayMode.detailsTitle')}
              emptyHint={t('dayMode.detailsHint')}
            />
          </div>
        </div>
      </div>
      <DayFinalizeDialog
        open={confirming !== null && canEdit}
        ranges={confirmingSummary}
        total={event.participants.length}
        pending={pending}
        onClose={() => setConfirming(null)}
        onConfirm={() => void confirmFinalize()}
      />
    </>
  )
}
