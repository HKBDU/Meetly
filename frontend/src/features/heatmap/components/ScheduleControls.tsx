import { useState } from 'react'
import { AlertTriangle, Plus, Sparkles, X } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Badge, Button, Card, CardContent, CardHeader, Input } from '@/shared/components/ui'
import { describeRange, useTimeView } from '@/shared/grid/time-view'
import { useT } from '@/shared/i18n'
import type { EventDetail, FinalSchedule } from '@/shared/types'
import { MAX_FINAL_SLOTS } from '../constants'
import { getSlotAvailability, getSlotValidationMessage } from '../selection'
import type {
  ScheduleControlsProps,
  SelectedFinalSlot,
  SlotValidationError,
  SuggestSlotsStatus,
} from '../types'

/** Hộp cảnh báo lỗi khi thêm/chốt khung giờ */
export function SlotErrorAlert({ error }: { error: SlotValidationError | null }) {
  const t = useT()
  if (!error) return null
  return (
    <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
      {getSlotValidationMessage(error, t)}
    </p>
  )
}

/** Hiển thị vùng đang kéo trên lưới cùng nút thêm vào danh sách chốt */
export function DraftSelectionBox({
  event,
  draft,
  disabled,
  remaining,
  onAddDraft,
}: {
  event: EventDetail
  draft: FinalSchedule
  disabled: boolean
  remaining: number
  onAddDraft: () => void
}) {
  const t = useT()
  const view = useTimeView()
  const draftDisplay = describeRange(view, draft, event.timezone)
  const draftStats = getSlotAvailability(event, draft)

  return (
    <div className="space-y-2.5 rounded-xl border border-selection/30 bg-secondary/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {t('finalize.draftLabel')}
        </span>
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {draftStats.total === 0
            ? '0/0'
            : t('finalize.availableCount', {
                available: draftStats.availableCount,
                total: draftStats.total,
              })}
        </span>
      </div>
      <div>
        <p className="text-sm font-medium">{draftDisplay.day}</p>
        <p className="text-lg font-bold tabular-nums">{draftDisplay.time}</p>
      </div>
      <Button
        type="button"
        size="sm"
        disabled={disabled || remaining === 0}
        onClick={onAddDraft}
        className="w-full"
      >
        <Plus className="size-4" aria-hidden="true" />
        {t('finalize.addSlot')}
      </Button>
    </div>
  )
}

/** Hộp gợi ý nhanh N buổi không chồng nhau */
export function SuggestSessionsBox({
  remaining,
  disabled,
  suggestStatus,
  onSuggest,
  compact = false,
}: {
  remaining: number
  disabled: boolean
  suggestStatus: SuggestSlotsStatus | null
  onSuggest: (count: number) => void
  compact?: boolean
}) {
  const t = useT()
  const [countInput, setCountInput] = useState(() => String(Math.min(3, Math.max(1, remaining))))
  const [prevRemaining, setPrevRemaining] = useState(remaining)
  if (prevRemaining !== remaining) {
    setPrevRemaining(remaining)
    const current = Number(countInput.trim())
    if (remaining >= 1 && countInput.trim() !== '' && Number.isInteger(current) && current > remaining) {
      setCountInput(String(remaining))
    }
  }

  const trimmedInput = countInput.trim()
  const numericInput = trimmedInput === '' ? Number.NaN : Number(trimmedInput)
  const effectiveButtonCount =
    Number.isInteger(numericInput) && numericInput >= 1 ? numericInput : 1

  function handleSuggestSubmit() {
    onSuggest(numericInput)
  }

  return (
    <div className={cn('space-y-2 rounded-xl border border-border', compact ? 'px-2.5 py-2' : 'p-3')}>
      <label
        htmlFor="suggest-session-count"
        className={compact ? 'sr-only' : 'flex items-center gap-1.5 text-xs font-medium text-muted-foreground'}
      >
        <Sparkles className="size-3.5 text-brand" aria-hidden="true" />
        {t('finalize.suggestLabel')}
      </label>
      <div className="flex items-center gap-2">
        {compact && <Sparkles className="size-3.5 shrink-0 text-brand" aria-hidden="true" />}
        <Input
          id="suggest-session-count"
          type="number"
          min={1}
          max={Math.max(1, remaining)}
          step={1}
          value={countInput}
          disabled={disabled || remaining === 0}
          aria-label={t('finalize.suggestCountLabel')}
          onChange={(event) => setCountInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              handleSuggestSubmit()
            }
          }}
          className={cn('h-8 tabular-nums', compact ? 'w-16 shrink-0' : 'w-20')}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || remaining === 0}
          onClick={handleSuggestSubmit}
          className="min-w-0 flex-1"
        >
          {t('finalize.suggestButton', { count: effectiveButtonCount })}
        </Button>
      </div>
      {suggestStatus && (
        <p
          role="status"
          className={cn(
            'text-xs',
            suggestStatus.kind === 'invalidCount' || suggestStatus.kind === 'none'
              ? 'text-highlight'
              : 'text-muted-foreground',
          )}
        >
          {suggestStatus.kind === 'added' && t('finalize.suggestAdded', { count: suggestStatus.found })}
          {suggestStatus.kind === 'partial' &&
            t('finalize.suggestPartial', { found: suggestStatus.found, requested: suggestStatus.requested })}
          {suggestStatus.kind === 'none' && t('finalize.suggestNone')}
          {suggestStatus.kind === 'invalidCount' &&
            t('finalize.errorSuggestCount', { max: Math.max(1, remaining) })}
        </p>
      )}
    </div>
  )
}

/** Danh sách các khung giờ đã chọn để chốt (1..10 khung) */
export function SelectedSlotsList({
  event,
  selectedSlots,
  disabled,
  onRemoveSlot,
  scrollable = true,
}: {
  event: EventDetail
  selectedSlots: readonly SelectedFinalSlot[]
  disabled: boolean
  onRemoveSlot: (id: string) => void
  scrollable?: boolean
}) {
  const t = useT()
  const view = useTimeView()
  if (selectedSlots.length === 0) return null

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">{t('finalize.selectedList')}</p>
      <ul className={cn('space-y-1.5', scrollable && 'max-h-56 overflow-y-auto overscroll-auto pr-0.5')}>
        {selectedSlots.map((slot, index) => {
          const display = describeRange(view, slot, event.timezone)
          const stats = getSlotAvailability(event, slot)
          return (
            <li
              key={slot.id}
              className="flex items-start justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-selection text-[11px] font-semibold text-background tabular-nums">
                    {index + 1}
                  </span>
                  <span className="text-sm font-semibold tabular-nums">{display.time}</span>
                </div>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">{display.day}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-muted-foreground tabular-nums">
                    {stats.total === 0
                      ? `0/0 · ${t('finalize.noParticipants')}`
                      : t('finalize.availableCount', {
                          available: stats.availableCount,
                          total: stats.total,
                        })}
                  </span>
                  {stats.isLowAttendance && (
                    <span className="inline-flex items-center gap-1 font-medium text-highlight">
                      <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
                      {t('finalize.lowAttendance')}
                    </span>
                  )}
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={disabled}
                aria-label={t('finalize.removeSlot', { day: display.day, time: display.time })}
                onClick={() => onRemoveSlot(slot.id)}
                className="shrink-0 text-muted-foreground hover:text-destructive"
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function ScheduleControls({
  event,
  draft,
  selectedSlots,
  selecting,
  disabled,
  slotError,
  suggestStatus,
  onBegin,
  onCancel,
  onAddDraft,
  onRemoveSlot,
  onSuggest,
  onConfirm,
}: ScheduleControlsProps) {
  const t = useT()
  const remaining = Math.max(0, MAX_FINAL_SLOTS - selectedSlots.length)

  return (
    <Card className="gap-4" aria-labelledby="schedule-heading">
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-0">
        <h2 id="schedule-heading" className="font-medium">
          {t('select.title')}
        </h2>
        {selecting && (
          <Badge variant="secondary" className="tabular-nums">
            {t('finalize.slotsCount', { count: selectedSlots.length, max: MAX_FINAL_SLOTS })}
          </Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {!selecting && (
          <>
            <p className="text-sm leading-6 text-muted-foreground">{t('select.enable')}</p>
            <Button disabled={disabled} onClick={onBegin} className="w-full">
              {t('select.begin')}
            </Button>
          </>
        )}

        {selecting && (
          <>
            <p className="text-sm leading-6 text-muted-foreground">{t('select.help')}</p>

            {draft && (
              <DraftSelectionBox
                event={event}
                draft={draft}
                disabled={disabled}
                remaining={remaining}
                onAddDraft={onAddDraft}
              />
            )}

            <SlotErrorAlert error={slotError} />

            <SuggestSessionsBox
              remaining={remaining}
              disabled={disabled}
              suggestStatus={suggestStatus}
              onSuggest={onSuggest}
            />

            <SelectedSlotsList
              event={event}
              selectedSlots={selectedSlots}
              disabled={disabled}
              onRemoveSlot={onRemoveSlot}
            />

            <div className="space-y-2 pt-1">
              <Button disabled={disabled || selectedSlots.length === 0} onClick={onConfirm} className="w-full">
                {t('finalize.reviewSlots', { count: selectedSlots.length })}
              </Button>
              <Button variant="outline" disabled={disabled} onClick={onCancel} className="w-full">
                {t('finalize.clearAll')}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
