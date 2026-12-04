import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { formatDate } from '@/lib/date-time'
import { columnKey, formatDay } from '@/shared/grid/model'
import { useTimeView } from '@/shared/grid/time-view'
import { formatUtcOffset } from '@/shared/grid/viewer-grid'
import { celebrateWithSnow } from '@/shared/lib/celebrate'
import { t } from '@/shared/i18n'
import { useChristmas } from '@/shared/lib/season'
import type { FinalSchedule, FinalizeMode } from '@/shared/types'
import { MAX_FINAL_SLOTS } from '../constants'
import {
  getSlotValidationMessage,
  isSameSlot,
  normalizeSelection,
  runFinalizeSubmission,
  validateSelectedSlots,
  validateSlotAddition,
} from '../selection'
import { rankedKey, suggestMultipleSlots, type RankedTime } from '../suggestions'
import {
  HeatmapPendingAction,
  HeatmapSelectionMode,
  type HeatmapWorkspaceProps,
  type SelectedCell,
  type SelectedFinalSlot,
  type SlotValidationError,
  type SuggestSlotsStatus,
} from '../types'
import { AvailabilityDetails } from './AvailabilityDetails'
import { BestTimesPanel } from './BestTimesPanel'
import { FinalizeDialog } from './FinalizeDialog'
import { FinalizedScheduleSummary } from './FinalizedScheduleSummary'
import { Heatmap } from './Heatmap'
import type { HeatmapCellHandlers } from './HeatmapCell'

const DETAILS_HIDE_DELAY_MS = 100

export function HeatmapWorkspace({
  event,
  canEdit,
  bestTimes,
  duration,
  mustInclude,
  onDurationChange,
  onMustIncludeChange,
  pending,
  onFinalize,
  onPendingChange,
}: HeatmapWorkspaceProps) {
  const [highlighted, setHighlighted] = useState<RankedTime | null>(null)
  const [reveal, setReveal] = useState<{ key: string; requestId: number; startTime: string } | null>(null)
  // Chỉ nhớ ô đang xem; ai rảnh ở ô đó thì tra từ lưới hiện tại lúc render (tránh giữ danh sách cũ khi realtime đổi)
  const [inspected, setInspected] = useState<{ point: SelectedCell } | null>(null)
  const view = useTimeView()
  const christmas = useChristmas().active
  const pinned = useRef(false)
  const [mode, setMode] = useState<HeatmapSelectionMode>(HeatmapSelectionMode.View)
  const [draftRange, setDraftRange] = useState<FinalSchedule | null>(null)
  const [selectedSlots, setSelectedSlots] = useState<SelectedFinalSlot[]>([])
  const [finalizeMode, setFinalizeMode] = useState<FinalizeMode>('series')
  const [mainSlotId, setMainSlotId] = useState<string | null>(null)
  const [slotError, setSlotError] = useState<SlotValidationError | null>(null)
  const [suggestStatus, setSuggestStatus] = useState<SuggestSlotsStatus | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const anchor = useRef<SelectedCell | null>(null)
  const keyboardAnchor = useRef<SelectedCell | null>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const busy = useRef(false)
  const active = useRef(true)
  const slotSeq = useRef(0)
  /** Vùng đang kéo bằng chuột / chạm, đọc lúc thả tay (listener trên window không thấy state mới nhất) */
  const dragRange = useRef<FinalSchedule | null>(null)
  const commitDrag = useRef<(range: FinalSchedule) => void>(() => undefined)

  const selectingFinal = mode === HeatmapSelectionMode.SelectFinal
  const activeMainSlotId = selectedSlots.some((slot) => slot.id === mainSlotId)
    ? mainSlotId
    : (selectedSlots[0]?.id ?? null)
  const interactive = canEdit && pending === null && !dialogOpen
  // Handler đọc giá trị mới nhất qua ref nên tham chiếu `handlers` không đổi giữa các lần render
  const selectingRef = useRef(selectingFinal && interactive)
  useEffect(() => {
    selectingRef.current = selectingFinal && interactive
  }, [selectingFinal, interactive])

  const [prevCanEdit, setPrevCanEdit] = useState(canEdit)
  if (prevCanEdit !== canEdit) {
    setPrevCanEdit(canEdit)
    if (!canEdit) {
      setDialogOpen(false)
      setDraftRange(null)
      setSelectedSlots([])
      setFinalizeMode('series')
      setSlotError(null)
      setSuggestStatus(null)
      setMode(HeatmapSelectionMode.View)
    }
  }

  // Sự kiện vừa bị chốt hoặc mất quyền chỉnh: bỏ anchor đang kéo
  useEffect(() => {
    if (!canEdit) {
      anchor.current = null
      keyboardAnchor.current = null
    }
  }, [canEdit])

  const cancelHide = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current)
    hideTimer.current = null
  }
  const scheduleHide = () => {
    if (pinned.current) return
    cancelHide()
    hideTimer.current = setTimeout(() => {
      setInspected(null)
      hideTimer.current = null
    }, DETAILS_HIDE_DELAY_MS)
  }

  useEffect(() => {
    active.current = true
    // Thả chuột là thêm luôn vùng vừa kéo vào danh sách, không cần bấm "Thêm khung"
    const stopDragging = () => {
      if (!anchor.current) return
      anchor.current = null
      const range = dragRange.current
      dragRange.current = null
      if (range) commitDrag.current(range)
    }
    const cancelMidDrag = () => {
      dragRange.current = null
      if (anchor.current) {
        anchor.current = null
        setDraftRange(null)
      }
    }
    window.addEventListener('pointerup', stopDragging)
    window.addEventListener('pointercancel', cancelMidDrag)
    window.addEventListener('blur', cancelMidDrag)
    return () => {
      active.current = false
      if (hideTimer.current) clearTimeout(hideTimer.current)
      window.removeEventListener('pointerup', stopDragging)
      window.removeEventListener('pointercancel', cancelMidDrag)
      window.removeEventListener('blur', cancelMidDrag)
    }
  }, [])

  const handlers = useMemo<HeatmapCellHandlers>(
    () => ({
      inspect: (point, _names, _count, inspectMode = 'hover') => {
        // Đã bấm ghim một ô thì rê chuột qua ô khác (VD trên đường tới thanh cuộn) không được thay mất ô đó
        if (inspectMode === 'hover' && pinned.current) return
        if (hideTimer.current) clearTimeout(hideTimer.current)
        hideTimer.current = null
        pinned.current = inspectMode === 'pin'
        setInspected((current) => (current?.point === point ? current : { point }))
      },
      inspectEnd: () => {
        if (pinned.current) return
        if (hideTimer.current) clearTimeout(hideTimer.current)
        hideTimer.current = setTimeout(() => {
          setInspected(null)
          hideTimer.current = null
        }, DETAILS_HIDE_DELAY_MS)
      },
      start: (cell) => {
        if (!selectingRef.current) return
        anchor.current = cell
        setSlotError(null)
        dragRange.current = normalizeSelection(cell, cell)
        setDraftRange(dragRange.current)
      },
      extend: (cell) => {
        if (!selectingRef.current || !anchor.current) return
        const range = normalizeSelection(anchor.current, cell)
        if (range) {
          dragRange.current = range
          setDraftRange(range)
        }
      },
      keyboardSelect: (cell, extendRange = false) => {
        if (!selectingRef.current) return
        if (!extendRange || !keyboardAnchor.current) keyboardAnchor.current = cell
        const range = normalizeSelection(keyboardAnchor.current, cell)
        if (range) {
          setSlotError(null)
          setDraftRange(range)
        }
      },
    }),
    [],
  )

  function revealSlot(slot: Pick<FinalSchedule, 'specificDate' | 'dayOfWeek' | 'startTime'>) {
    setReveal((current) => ({
      key: columnKey(slot),
      startTime: slot.startTime,
      requestId: (current?.requestId ?? 0) + 1,
    }))
  }

  function highlight(slot: RankedTime | null) {
    setHighlighted(slot)
    // Lật lưới tới trang chứa khung đang xem
    if (slot) revealSlot(slot)
  }

  // Tra tên người rảnh theo ô, cùng khoá với `Heatmap`
  const namesByCell = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const cell of event.heatmapGrid) map.set(`${columnKey(cell)}|${cell.startTime.slice(0, 5)}`, cell.participants)
    return map
  }, [event.heatmapGrid])

  function closeDetails() {
    pinned.current = false
    cancelHide()
    setInspected(null)
  }

  const point = inspected?.point
  const local = point && view?.projected?.firstBySource.get(`${point.column.key}|${point.row.startTime}`)
  const details = point && {
    availableNames: namesByCell.get(`${point.column.key}|${point.row.startTime}`) ?? [],
    dayLabel: local ? formatDate(local.date) : formatDay(point.column),
    startTime: local
      ? `${local.startTime}${local.repeated ? ` ${formatUtcOffset(local.offsetMinutes)}` : ''}`
      : point.row.startTime,
    endTime: local
      ? `${local.date === local.endDate ? '' : `${formatDate(local.endDate)} · `}${local.endTime}${local.offsetMinutes === local.endOffsetMinutes ? '' : ` ${formatUtcOffset(local.endOffsetMinutes)}`}`
      : point.row.endTime,
  }

  function appendCandidate(candidate: FinalSchedule): boolean {
    const error = validateSlotAddition(event, selectedSlots, candidate)
    if (error) {
      setSlotError(error)
      toast.error(getSlotValidationMessage(error))
      return false
    }
    const nextSlot: SelectedFinalSlot = { ...candidate, id: `slot-${++slotSeq.current}` }
    setSelectedSlots((prev) => [...prev, nextSlot])
    setSlotError(null)
    setSuggestStatus(null)
    return true
  }

  function addDraftSlot() {
    if (!draftRange) return
    if (appendCandidate(draftRange)) {
      anchor.current = null
      keyboardAnchor.current = null
      setDraftRange(null)
    }
  }

  // Luôn trỏ tới bản mới nhất của `appendCandidate` (đọc danh sách đã chọn hiện tại)
  useEffect(() => {
    commitDrag.current = (range) => {
      if (appendCandidate(range)) setDraftRange(null)
    }
  })

  function removeSelectedSlot(id: string) {
    setSelectedSlots((prev) => prev.filter((slot) => slot.id !== id))
    setSlotError(null)
    setSuggestStatus(null)
  }

  function suggestSessions(count: number) {
    const remaining = Math.max(0, MAX_FINAL_SLOTS - selectedSlots.length)
    if (!Number.isInteger(count) || count < 1 || count > remaining) {
      setSuggestStatus({ kind: 'invalidCount', requested: count, found: 0 })
      return
    }
    const found = suggestMultipleSlots(event, {
      count,
      duration,
      mustInclude,
      existing: selectedSlots,
    })
    if (found.length === 0) {
      setSuggestStatus({ kind: 'none', requested: count, found: 0 })
      return
    }
    const additions: SelectedFinalSlot[] = found.map((slot) => ({
      id: `slot-${++slotSeq.current}`,
      specificDate: slot.specificDate,
      dayOfWeek: slot.dayOfWeek,
      startTime: slot.startTime,
      endTime: slot.endTime,
    }))
    setSelectedSlots((prev) => [...prev, ...additions])
    setSlotError(null)
    revealSlot(found[0])
    setSuggestStatus({
      kind: found.length < count ? 'partial' : 'added',
      requested: count,
      found: found.length,
    })
  }

  /** Chọn hoặc bỏ chọn khung từ danh sách gợi ý để tích luỹ vào danh sách 1–10 khung */
  function toggleBestTime(slot: RankedTime) {
    const candidate: FinalSchedule = {
      specificDate: slot.specificDate,
      dayOfWeek: slot.dayOfWeek,
      startTime: slot.startTime,
      endTime: slot.endTime,
    }
    const existing = selectedSlots.find((item) => isSameSlot(item, candidate))
    if (existing) {
      removeSelectedSlot(existing.id)
      return
    }
    if (appendCandidate(candidate)) {
      revealSlot(candidate)
    }
  }

  function toggleGridSelect() {
    if (selectingFinal) {
      anchor.current = null
      keyboardAnchor.current = null
      setDraftRange(null)
      setSlotError(null)
      setMode(HeatmapSelectionMode.View)
    } else {
      setSlotError(null)
      setMode(HeatmapSelectionMode.SelectFinal)
    }
  }

  function cancelSelection() {
    anchor.current = null
    keyboardAnchor.current = null
    setDraftRange(null)
    setSelectedSlots([])
    setMainSlotId(null)
    setFinalizeMode('series')
    setSlotError(null)
    setSuggestStatus(null)
    setMode(HeatmapSelectionMode.View)
  }

  async function confirmSchedule() {
    if (!canEdit || !dialogOpen || busy.current || !onFinalize) return
    const orderedSlots =
      finalizeMode === 'backup' && activeMainSlotId
        ? [
            ...selectedSlots.filter((slot) => slot.id === activeMainSlotId),
            ...selectedSlots.filter((slot) => slot.id !== activeMainSlotId),
          ]
        : selectedSlots
    const validation = validateSelectedSlots(event, orderedSlots)
    if (validation) {
      toast.error(getSlotValidationMessage(validation))
      return
    }

    busy.current = true
    onPendingChange(HeatmapPendingAction.Finalize)
    try {
      // Link cuộc họp gắn riêng qua nút Thêm/Sửa link (PUT /meeting-url), backend giữ nguyên khi chốt
      await runFinalizeSubmission({
        event,
        slots: orderedSlots,
        mode: finalizeMode,
        onFinalize,
        isActive: () => active.current,
        onSuccess: () => {
          setDialogOpen(false)
          cancelSelection()
          toast.success(t(christmas ? 'finalize.successXmas' : 'finalize.success'))
          celebrateWithSnow()
        },
        onError: (message) => {
          toast.error(message)
        },
      })
    } finally {
      busy.current = false
      if (active.current) onPendingChange(null)
    }
  }

  return (
    <>
      {/* Mobile: Best times → heatmap → chi tiết; desktop: heatmap bên trái, cột phải là Best times + chi tiết */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="order-2 min-w-0 lg:order-none lg:col-start-1 lg:row-start-1">
          <FinalizedScheduleSummary event={event} />
          <Heatmap
            event={event}
            bestTimes={bestTimes}
            highlightedKey={highlighted ? rankedKey(highlighted) : null}
            reveal={reveal}
            inspected={point}
            selectedSlots={canEdit ? selectedSlots : []}
            draftSelected={canEdit && selectingFinal ? draftRange : null}
            selecting={interactive && selectingFinal}
            handlers={handlers}
          />
        </div>
        {/*
          Cột phải xếp dọc theo luồng trang (scroll theo page ngoài, không tách thành cột sticky cuộn riêng).
          Trên mobile `contents` trả hai khối về lưới ngoài để xếp Chốt giờ → heatmap → chi tiết.
        */}
        <div className="max-lg:contents lg:col-start-2 lg:row-start-1 lg:flex lg:min-w-0 lg:flex-col lg:gap-5">
          {canEdit && (
            <div className="order-1 min-w-0">
              <BestTimesPanel
                event={event}
                times={bestTimes}
                participants={event.participants}
                duration={duration}
                mustInclude={mustInclude}
                highlightedKey={highlighted ? rankedKey(highlighted) : null}
                disabled={pending !== null || !onFinalize}
                selectedSlots={selectedSlots}
                draft={selectingFinal ? draftRange : null}
                selectingGrid={selectingFinal}
                slotError={slotError}
                suggestStatus={suggestStatus}
                onDurationChange={onDurationChange}
                onMustIncludeChange={onMustIncludeChange}
                onHighlight={highlight}
                onToggleSlot={toggleBestTime}
                onToggleGridSelect={toggleGridSelect}
                onAddDraft={addDraftSlot}
                onRemoveSlot={removeSelectedSlot}
                onSuggest={suggestSessions}
                onCancel={cancelSelection}
                onConfirm={() => setDialogOpen(true)}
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
            />
          </div>
        </div>
      </div>
      <FinalizeDialog
        open={dialogOpen && canEdit}
        event={event}
        slots={selectedSlots}
        mode={finalizeMode}
        mainSlotId={activeMainSlotId}
        pending={pending === HeatmapPendingAction.Finalize}
        onModeChange={setFinalizeMode}
        onSelectMainSlot={setMainSlotId}
        onRemoveSlot={removeSelectedSlot}
        onClose={() => setDialogOpen(false)}
        onConfirm={() => void confirmSchedule()}
      />
    </>
  )
}
