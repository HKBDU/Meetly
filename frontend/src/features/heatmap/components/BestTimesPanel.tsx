import { useId, useState } from 'react'
import { Check, ChevronDown, MousePointerClick, Sparkles, X } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Badge, Button } from '@/shared/components/ui'
import { describeRange, useTimeView } from '@/shared/grid/time-view'
import { useT, type Translate } from '@/shared/i18n'
import { useChristmas } from '@/shared/lib/season'
import type { EventDetail, FinalSchedule, Participant } from '@/shared/types'
import { DURATION_OPTIONS, MAX_FINAL_SLOTS } from '../constants'
import { isSameSlot } from '../selection'
import { rankedKey, type RankedTime } from '../suggestions'
import type { SelectedFinalSlot, SlotValidationError, SuggestSlotsStatus } from '../types'
import {
  DraftSelectionBox,
  SelectedSlotsList,
  SlotErrorAlert,
  SuggestSessionsBox,
} from './ScheduleControls'

const PARTICIPANTS_COLLAPSED = 6

/** 30 -> "30m", 60 -> "1h", 90 -> "1.5h" */
const durationLabel = (t: Translate, minutes: number) =>
  minutes < 60 ? t('duration.shortMinutes', { count: minutes }) : t('duration.shortHours', { count: minutes / 60 })

function Chip({ active, onClick, children, label }: { active: boolean; onClick: () => void; children: React.ReactNode; label?: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={label}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-xs transition-colors duration-200',
        'focus-visible:ring-4 focus-visible:ring-primary/20 focus-visible:outline-none',
        active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:border-foreground/25',
      )}
    >
      {children}
    </button>
  )
}

export interface BestTimesPanelProps {
  event?: EventDetail
  times: RankedTime[]
  participants: Participant[]
  duration: number
  mustInclude: string[]
  highlightedKey: string | null
  disabled: boolean
  selectedSlots?: readonly SelectedFinalSlot[]
  draft?: FinalSchedule | null
  selectingGrid?: boolean
  slotError?: SlotValidationError | null
  suggestStatus?: SuggestSlotsStatus | null
  onDurationChange: (minutes: number) => void
  onMustIncludeChange: (names: string[]) => void
  onHighlight: (slot: RankedTime | null) => void
  onPick?: (slot: RankedTime) => void
  onToggleSlot?: (slot: RankedTime) => void
  onChooseManually?: () => void
  onToggleGridSelect?: () => void
  onAddDraft?: () => void
  onRemoveSlot?: (id: string) => void
  onSuggest?: (count: number) => void
  onCancel?: () => void
  onConfirm?: () => void
  defaultExpanded?: boolean
}

/** Khung chốt giờ cho cả nhóm: gộp gợi ý tốt nhất, chọn nhiều khung (1–10), kéo lưới và nút xác nhận */
export function BestTimesPanel({
  event,
  times,
  participants,
  duration,
  mustInclude,
  highlightedKey,
  disabled,
  selectedSlots = [],
  draft = null,
  selectingGrid = false,
  slotError = null,
  suggestStatus = null,
  onDurationChange,
  onMustIncludeChange,
  onHighlight,
  onPick,
  onToggleSlot,
  onChooseManually,
  onToggleGridSelect,
  onAddDraft,
  onRemoveSlot,
  onSuggest,
  onCancel,
  onConfirm,
  defaultExpanded = false,
}: BestTimesPanelProps) {
  const t = useT()
  const view = useTimeView()
  const christmas = useChristmas().active
  const panelId = useId()
  const [expanded, setExpanded] = useState(defaultExpanded)
  const [showAllPeople, setShowAllPeople] = useState(false)
  const total = participants.length
  const visiblePeople = showAllPeople ? participants : participants.slice(0, PARTICIPANTS_COLLAPSED)
  const hiddenCount = participants.length - visiblePeople.length
  const selectedCount = selectedSlots.length
  const remaining = Math.max(0, MAX_FINAL_SLOTS - selectedCount)

  const handleToggleSlot = onToggleSlot ?? onPick ?? (() => undefined)
  const handleToggleGrid = onToggleGridSelect ?? onChooseManually ?? (() => undefined)

  const togglePerson = (name: string) =>
    onMustIncludeChange(mustInclude.includes(name) ? mustInclude.filter((item) => item !== name) : [...mustInclude, name])

  return (
    // Accordion: lúc đóng trông như một nút bấm gọn; khi mở thả xuống mượt theo luồng trang
    <section
      aria-labelledby="best-times-heading"
      className={cn(
        'overflow-hidden border bg-card transition-[border-radius,border-color,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
        expanded
          ? 'rounded-2xl border-border shadow-soft'
          : 'rounded-[22px] border-border shadow-[0_1px_2px_rgb(12_10_9/0.04)] hover:border-foreground/25 hover:shadow-soft',
      )}
    >
      <h2 className="m-0">
        <button
          id="best-times-heading"
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((prev) => !prev)}
          className={cn(
            'flex w-full cursor-pointer items-center justify-between gap-2 text-left transition-[padding,background-color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
            'focus-visible:ring-4 focus-visible:ring-primary/20 focus-visible:outline-none focus-visible:ring-inset',
            expanded
              ? 'px-4 pt-4 pb-1 sm:px-5 sm:pt-5'
              : 'h-11 px-4 hover:bg-muted/30 active:scale-[0.99]',
          )}
        >
          <span className="flex min-w-0 items-center gap-2 text-sm font-medium tracking-tight">
            <Sparkles className="size-4 shrink-0 text-brand" aria-hidden="true" />
            <span className="leading-snug">{t('best.title')}</span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {!expanded && selectedCount > 0 && (
              <Badge
                variant="default"
                className="border-brand/30 bg-brand-soft text-brand tabular-nums hover:bg-brand-soft"
              >
                {selectedCount}/{MAX_FINAL_SLOTS}
              </Badge>
            )}
            <ChevronDown
              className={cn(
                'size-4 shrink-0 text-muted-foreground transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
                expanded && 'rotate-180',
              )}
              aria-hidden="true"
            />
          </span>
        </button>
      </h2>

      <div
        id={panelId}
        aria-hidden={!expanded}
        className={cn(
          'grid transition-[grid-template-rows,opacity,visibility] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
          expanded ? 'visible grid-rows-[1fr] opacity-100' : 'pointer-events-none invisible grid-rows-[0fr] opacity-0',
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div
            className={cn(
              'px-4 pt-0.5 pb-4 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:px-5 sm:pb-5',
              expanded ? 'translate-y-0' : '-translate-y-2',
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs leading-relaxed text-muted-foreground">{t('best.subtitle')}</p>
              <Badge
                variant={selectedCount > 0 ? 'default' : 'secondary'}
                className={cn(
                  'shrink-0 tabular-nums transition-colors',
                  selectedCount > 0 && 'border-brand/30 bg-brand-soft text-brand hover:bg-brand-soft',
                )}
              >
                {t('finalize.slotsCount', { count: selectedCount, max: MAX_FINAL_SLOTS })}
              </Badge>
            </div>

      <div className="mt-3 shrink-0 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">{t('best.length')}</span>
          <div className="flex gap-1" role="group" aria-label={t('best.length')}>
            {DURATION_OPTIONS.map((minutes) => (
              <Chip key={minutes} active={duration === minutes} onClick={() => onDurationChange(minutes)} label={t('duration.longMinutes', { count: minutes })}>
                {durationLabel(t, minutes)}
              </Chip>
            ))}
          </div>
        </div>

        {participants.length > 0 && (
          <div>
            <p className="text-xs text-muted-foreground">{t('best.mustInclude')}</p>
            <div className={cn('mt-1.5 flex flex-wrap gap-1.5', showAllPeople && 'lg:-m-1 lg:max-h-28 lg:overflow-y-auto lg:p-1')}>
              {visiblePeople.map((person) => {
                const active = mustInclude.includes(person.username)
                return (
                  <Chip key={person.username} active={active} onClick={() => togglePerson(person.username)}>
                    {active && <Check className="size-3" aria-hidden="true" />}
                    {person.username}
                  </Chip>
                )
              })}
              {hiddenCount > 0 && (
                <Chip active={false} onClick={() => setShowAllPeople(true)}>
                  +{hiddenCount}
                </Chip>
              )}
              {mustInclude.length > 0 && (
                <button type="button" onClick={() => onMustIncludeChange([])} className="inline-flex h-8 items-center gap-1 px-2 text-xs text-muted-foreground hover:text-foreground">
                  <X className="size-3" aria-hidden="true" />
                  {t('common.clear')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Vùng giữa: khung gợi ý ở trên, khung các time slot đã chọn nằm ngay bên dưới */}
      <div className="mt-3 space-y-3">
        {times.length === 0 ? (
          <p role="status" className="rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
            {total === 0
              ? t('best.noOne')
              : mustInclude.length > 0
                ? t('best.noneForSelected')
                : t('best.noneForLength')}
          </p>
        ) : (
          <div className="space-y-2.5">
            {times[0].missing.length > 0 && (
              <p className="text-xs text-muted-foreground">{t('best.closest')}</p>
            )}
            {/* Mobile: thẻ cuộn ngang; desktop: danh sách dọc gọn, cuộn hết danh sách sẽ cuộn tiếp ra trang ngoài */}
            <ol
              aria-label={t('best.ranked')}
              className="-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-1 sm:-mx-5 sm:px-5 lg:mx-0 lg:grid lg:max-h-72 lg:content-start lg:snap-none lg:overflow-x-visible lg:overflow-y-auto lg:overscroll-auto lg:px-0 lg:pr-1 lg:pb-0"
            >
              {times.map((slot, index) => {
                const key = rankedKey(slot)
                const display = describeRange(view, slot)
                const everyone = slot.missing.length === 0
                const highlighted = highlightedKey === key
                const isSelected = selectedSlots.some((item) => isSameSlot(item, slot))
                return (
                  <li key={key} className="w-64 shrink-0 snap-start lg:w-auto">
                    <button
                      type="button"
                      disabled={disabled}
                      aria-pressed={isSelected}
                      className={cn(
                        'w-full cursor-pointer rounded-xl border p-3 text-left transition-colors duration-200',
                        'focus-visible:ring-4 focus-visible:ring-primary/20 focus-visible:outline-none',
                        'disabled:pointer-events-none disabled:opacity-50',
                        isSelected
                          ? 'border-brand bg-brand-soft/60 ring-1 ring-brand/30'
                          : highlighted
                            ? 'border-primary/50 bg-brand-soft'
                            : 'bg-card hover:border-foreground/25 hover:bg-muted/30',
                      )}
                      onMouseEnter={() => onHighlight(slot)}
                      onMouseLeave={() => onHighlight(null)}
                      onFocus={() => onHighlight(slot)}
                      onBlur={() => onHighlight(null)}
                      onClick={() => handleToggleSlot(slot)}
                    >
                      <div className="flex items-start gap-3">
                        {christmas && index === 0 ? (
                          // Mùa Giáng sinh: hạng 1 là ngôi sao vàng lấp lánh như ở trang chủ
                          <span className="relative grid size-6 shrink-0 place-items-center">
                            <svg viewBox="0 0 24 24" aria-hidden="true" className="xmas-star absolute -inset-1 size-8 text-festive-gold">
                              <path d="M12 1l2.6 7.4L22 11l-7.4 2.6L12 21l-2.6-7.4L2 11l7.4-2.6z" fill="currentColor" />
                            </svg>
                            <span className="relative text-[10px] font-bold text-amber-950 tabular-nums">1</span>
                          </span>
                        ) : (
                          <span
                            className={cn(
                              'grid size-6 shrink-0 place-items-center rounded-full text-xs font-medium tabular-nums',
                              index === 0 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                            )}
                          >
                            {index + 1}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">{display.day}</p>
                          <p className="text-sm text-muted-foreground tabular-nums">
                            {display.time}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span
                            className={cn(
                              'rounded-full px-2 py-0.5 text-xs font-medium tabular-nums',
                              everyone ? 'bg-brand-soft text-brand' : 'bg-muted text-muted-foreground',
                            )}
                          >
                            {slot.available.length}/{total}
                          </span>
                          {isSelected && (
                            <span
                              aria-label={t('best.picked')}
                              className="grid size-5 place-items-center rounded-full bg-brand text-primary-foreground"
                            >
                              <Check className="size-3" strokeWidth={2.5} aria-hidden="true" />
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="mt-2 line-clamp-2 pl-9 text-xs text-muted-foreground">
                        {everyone ? t('best.everyone') : t('best.missing', { names: slot.missing.join(', ') })}
                      </p>
                    </button>
                  </li>
                )
              })}
            </ol>
          </div>
        )}

        {event && onRemoveSlot && (
          <SelectedSlotsList
            event={event}
            selectedSlots={selectedSlots}
            disabled={disabled}
            onRemoveSlot={onRemoveSlot}
          />
        )}
      </div>

      {/* Nhóm công cụ chọn thêm khung giờ (kéo lưới + gợi ý N buổi) và nút xác nhận nằm tách biệt ở ngoài danh sách */}
      <div className="mt-3 shrink-0 space-y-2 border-t pt-3">
        {!selectingGrid ? (
          <button
            type="button"
            disabled={disabled}
            aria-pressed={false}
            onClick={handleToggleGrid}
            className={cn(
              'group flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-primary/45 bg-brand-soft/25 px-3 py-2 text-left transition-all duration-150',
              'hover:border-primary hover:bg-brand-soft/50 focus-visible:ring-4 focus-visible:ring-primary/20 focus-visible:outline-none',
              'disabled:pointer-events-none disabled:opacity-50',
            )}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-card text-brand shadow-xs ring-1 ring-border transition-transform group-hover:scale-105">
                <MousePointerClick className="size-3.5" aria-hidden="true" />
              </span>
              <span className="min-w-0 text-xs font-medium text-foreground">{t('best.manual')}</span>
            </span>
            <span className="shrink-0 rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors group-hover:border-primary/40 group-hover:text-brand">
              {t('best.manualEnable')}
            </span>
          </button>
        ) : (
          <div className="space-y-2.5 rounded-xl border border-selection/40 bg-selection/5 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-medium text-foreground">
                <MousePointerClick className="size-3.5 shrink-0 text-selection" aria-hidden="true" />
                {t('best.manualActive')}
              </span>
              <Button type="button" size="xs" variant="ghost" disabled={disabled} onClick={handleToggleGrid}>
                {t('best.manualDone')}
              </Button>
            </div>
            <p className="text-xs leading-5 text-muted-foreground">{t('select.help')}</p>
            {event && draft && onAddDraft && (
              <DraftSelectionBox
                event={event}
                draft={draft}
                disabled={disabled}
                remaining={remaining}
                onAddDraft={onAddDraft}
              />
            )}
          </div>
        )}

        <SlotErrorAlert error={slotError} />

        {onSuggest && (
          <SuggestSessionsBox
            remaining={remaining}
            disabled={disabled}
            suggestStatus={suggestStatus}
            onSuggest={onSuggest}
            compact
          />
        )}

        <div className="flex items-center gap-2 pt-0.5">
          <Button
            type="button"
            disabled={disabled || selectedCount === 0 || !onConfirm}
            onClick={onConfirm}
            className="min-w-0 flex-1"
          >
            {selectedCount > 0
              ? t('finalize.confirmTriggerCount', { count: selectedCount })
              : t('finalize.confirmTrigger')}
          </Button>
            {onCancel && (selectedCount > 0 || selectingGrid) && (
              <Button type="button" variant="outline" disabled={disabled} onClick={onCancel}>
                {t('finalize.clearAll')}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  </div>
</section>
  )
}
