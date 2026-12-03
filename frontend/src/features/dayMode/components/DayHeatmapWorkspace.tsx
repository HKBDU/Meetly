import { useEffect, useMemo, useRef, useState } from 'react'

import { dateFormatter, formatDate, fromIsoDate, toIsoDate } from '@/lib/date-time'
import { EventStatus } from '@/shared/constants'
import { useT } from '@/shared/i18n'
import type { EventDetail } from '@/shared/types'
import { AvailabilityDetails } from '@/features/heatmap/components/AvailabilityDetails'
import { dayRangeKey, longestRun, rankDayRanges, type RankedDayRange } from '../daySuggestions'
import { DayBestPanel } from './DayBestPanel'
import { monthOf } from '../dates'
import { DayHeatmap, type InspectMode } from './DayHeatmap'

const DETAILS_HIDE_DELAY_MS = 100
const LENGTH_OPTIONS = [1, 2, 3, 4, 5, 7] as const
const DEFAULT_LENGTH = 3

/** Overview của event theo ngày: heatmap lịch tháng, gợi ý dải ngày (admin) và khung chi tiết */
export function DayHeatmapWorkspace({ event, canEdit }: { event: EventDetail; canEdit: boolean }) {
  const t = useT()
  const cells = useMemo(() => event.dayHeatmap ?? [], [event.dayHeatmap])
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
  const pinned = useRef(false)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (hideTimer.current) clearTimeout(hideTimer.current)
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

  const inspectedCell = inspected ? cells.find((cell) => cell.date === inspected) : undefined
  const details = inspectedCell && {
    availableNames: inspectedCell.participants,
    dayLabel: dateFormatter({ weekday: 'long' }).format(fromIsoDate(inspectedCell.date)),
    startTime: formatDate(inspectedCell.date),
    endTime: '',
  }

  return (
    // Mobile: gợi ý → heatmap → chi tiết; desktop: heatmap bên trái, cột phải là gợi ý + chi tiết
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="order-2 min-w-0 lg:order-none lg:col-start-1 lg:row-start-1">
        <DayHeatmap
          cells={cells}
          total={event.participants.length}
          month={month}
          onMonthChange={setMonth}
          highlighted={highlightedDays}
          best={bestDays}
          inspected={inspected}
          onInspect={inspect}
          onInspectEnd={scheduleHide}
        />
      </div>
      <div
        className={`max-lg:contents lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1 lg:flex lg:min-w-0 lg:flex-col lg:gap-5 ${
          canEdit ? 'lg:h-[calc(100dvh-7rem)]' : 'lg:max-h-[calc(100dvh-7rem)]'
        }`}
      >
        {canEdit && (
          <div className="order-1 min-w-0 lg:flex lg:max-h-[calc(100dvh-23rem)] lg:min-h-0 lg:shrink-0 lg:flex-col">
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
            />
          </div>
        )}
        <div className="order-3 min-w-0 lg:flex lg:min-h-0 lg:shrink lg:flex-col">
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
  )
}
