import { useId, useState } from 'react'
import { AlertTriangle, Check, ChevronDown, ChevronRight, Minus, MousePointerClick, Plus, Sparkles, Star, X } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Badge, Button } from '@/shared/components/ui'
import { describeRange, useTimeView } from '@/shared/grid/time-view'
import { useT, type Translate } from '@/shared/i18n'
import { useChristmas } from '@/shared/lib/season'
import type { EventDetail, FinalSchedule, Participant } from '@/shared/types'
import { DURATION_OPTIONS, MAX_FINAL_SLOTS } from '../constants'
import { getSlotAvailability, isSameSlot } from '../selection'
import { rankedKey, type RankedTime } from '../suggestions'
import type { SelectedFinalSlot, SlotValidationError, SuggestSlotsStatus } from '../types'
import { SlotErrorAlert } from './ScheduleControls'

const PARTICIPANTS_COLLAPSED = 6
const DEFAULT_QUICK_PICK = 3

/** Tiêu đề một bước: số thứ tự trong vòng tròn, tên bước, phần phụ bên phải */
function StepHeading({ step, title, children }: { step: number; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <p className="flex items-center gap-2 text-sm font-medium">
        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-foreground text-[11px] font-semibold text-background tabular-nums">
          {step}
        </span>
        {title}
      </p>
      {children}
    </div>
  )
}

/** "Chọn nhanh top N": tự thêm N khung tốt nhất không trùng nhau; − / + để đổi N trong khoảng còn trống */
function QuickPick({ remaining, disabled, onSuggest }: { remaining: number; disabled: boolean; onSuggest: (count: number) => void }) {
  const t = useT()
  const [wanted, setWanted] = useState(DEFAULT_QUICK_PICK)
  const count = Math.max(1, Math.min(wanted, remaining))
  const off = disabled || remaining === 0
  const step = (delta: number) => setWanted(Math.max(1, Math.min(count + delta, remaining)))
  return (
    <div className="flex w-full min-w-0 items-center rounded-md border border-input bg-card shadow-xs">
      <button
        type="button"
        aria-label={t('best.quickPickLess')}
        disabled={off || count <= 1}
        onClick={() => step(-1)}
        className="grid size-8 shrink-0 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-40"
      >
        <Minus className="size-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        disabled={off}
        onClick={() => onSuggest(count)}
        className="inline-flex h-8 min-w-0 flex-1 items-center justify-center gap-1.5 border-x border-input px-2 text-sm font-medium whitespace-nowrap hover:bg-muted/50 disabled:opacity-50"
      >
        <Sparkles className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
        {t('best.quickPick', { count })}
      </button>
      <button
        type="button"
        aria-label={t('best.quickPickMore')}
        disabled={off || count >= remaining}
        onClick={() => step(1)}
        className="grid size-8 shrink-0 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-40"
      >
        <Plus className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}

/** Các khung đã chọn, mỗi khung một dòng gọn: thứ tự, ngày · giờ, số người rảnh, nút bỏ */
function SelectedRows({
  event,
  slots,
  disabled,
  onRemove,
}: {
  event: EventDetail
  slots: readonly SelectedFinalSlot[]
  disabled: boolean
  onRemove?: (id: string) => void
}) {
  const t = useT()
  const view = useTimeView()
  return (
    <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto overscroll-auto">
      {slots.map((slot, index) => {
        const display = describeRange(view, slot, event.timezone)
        const stats = getSlotAvailability(event, slot)
        return (
          <li key={slot.id} className="flex items-center gap-2 rounded-lg bg-muted/50 py-1 pr-1 pl-2">
            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-selection text-[11px] font-semibold text-background tabular-nums">
              {index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">
                <span className="font-medium tabular-nums">{display.time}</span>
                <span className="text-muted-foreground"> · {display.day}</span>
              </p>
              {stats.isLowAttendance && (
                <p className="flex items-center gap-1 text-xs font-medium text-highlight">
                  <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
                  {t('finalize.lowAttendance')}
                </p>
              )}
            </div>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {stats.availableCount}/{stats.total}
            </span>
            {onRemove && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={disabled}
                aria-label={t('finalize.removeSlot', { day: display.day, time: display.time })}
                onClick={() => onRemove(slot.id)}
                className="shrink-0 text-muted-foreground hover:text-destructive"
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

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

/** Vùng vừa kéo trên lưới: xem ngày, giờ, số người rảnh rồi bấm "Thêm khung". Một lớp nền nhạt, không viền */
function DraftPreview({ event, draft, disabled, onAdd }: {
  event: EventDetail
  draft: FinalSchedule
  disabled: boolean
  onAdd: () => void
}) {
  const t = useT()
  const view = useTimeView()
  const display = describeRange(view, draft, event.timezone)
  const stats = getSlotAvailability(event, draft)
  return (
    <div className="rounded-xl bg-selection/10 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs text-muted-foreground">{t('finalize.draftLabel')}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {t('finalize.availableCount', { available: stats.availableCount, total: stats.total })}
        </span>
      </div>
      <p className="mt-1 text-base font-semibold tabular-nums">{display.time}</p>
      <p className="text-xs text-muted-foreground">{display.day}</p>
      {stats.isLowAttendance && (
        <p className="mt-1 flex items-center gap-1 text-xs font-medium text-highlight">
          <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
          {t('finalize.lowAttendance')}
        </p>
      )}
      <Button type="button" size="sm" disabled={disabled} onClick={onAdd} className="mt-2.5 w-full">
        <Plus className="size-4" aria-hidden="true" />
        {t('finalize.addSlot')}
      </Button>
    </div>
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
  selectingGrid?: boolean
  /** Vùng vừa kéo trên lưới, chờ bấm "Thêm khung" */
  draft?: FinalSchedule | null
  onAddDraft?: () => void
  slotError?: SlotValidationError | null
  suggestStatus?: SuggestSlotsStatus | null
  onDurationChange: (minutes: number) => void
  onMustIncludeChange: (names: string[]) => void
  onHighlight: (slot: RankedTime | null) => void
  onPick?: (slot: RankedTime) => void
  onToggleSlot?: (slot: RankedTime) => void
  onChooseManually?: () => void
  onToggleGridSelect?: () => void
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
  selectingGrid = false,
  draft = null,
  onAddDraft,
  slotError = null,
  suggestStatus = null,
  onDurationChange,
  onMustIncludeChange,
  onHighlight,
  onPick,
  onToggleSlot,
  onChooseManually,
  onToggleGridSelect,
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
  const [showPeople, setShowPeople] = useState(() => mustInclude.length > 0)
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
            {/* Bước 1: chọn khung. Tick thẻ gợi ý, chọn nhanh top N, hoặc kéo trên lưới */}
            <StepHeading step={1} title={t('best.step1')}>
              <Badge
                variant={selectedCount > 0 ? 'default' : 'secondary'}
                className={cn(
                  'shrink-0 tabular-nums transition-colors',
                  selectedCount > 0 && 'border-brand/30 bg-brand-soft text-brand hover:bg-brand-soft',
                )}
              >
                {t('finalize.slotsCount', { count: selectedCount, max: MAX_FINAL_SLOTS })}
              </Badge>
            </StepHeading>
            <p className="mt-1 pl-7 text-xs leading-relaxed text-muted-foreground">
              {t('best.step1Hint', { max: MAX_FINAL_SLOTS })}
            </p>

      <div className="mt-3 shrink-0 space-y-2">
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
            {/* Ít dùng nên thu gọn; đang lọc theo ai thì mở sẵn để thấy */}
            <button
              type="button"
              aria-expanded={showPeople}
              onClick={() => setShowPeople((open) => !open)}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <ChevronRight className={cn('size-3.5 transition-transform', showPeople && 'rotate-90')} aria-hidden="true" />
              {t('best.mustInclude')}
              {mustInclude.length > 0 && <span className="font-medium text-brand tabular-nums">({mustInclude.length})</span>}
            </button>
            {showPeople && (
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
            )}
          </div>
        )}
      </div>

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
                        {/* Ô tick: nhìn là biết bấm vào để chọn / bỏ chọn */}
                        <span
                          aria-label={isSelected ? t('best.picked') : undefined}
                          className={cn(
                            'mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border transition-colors',
                            isSelected ? 'border-brand bg-brand text-primary-foreground' : 'border-foreground/30 bg-card',
                          )}
                        >
                          {isSelected && <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1.5 text-sm font-medium">
                            <span className="min-w-0 truncate">{display.day}</span>
                            {index === 0 && (
                              <span
                                className={cn(
                                  'inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-px text-[10px] font-semibold',
                                  christmas ? 'bg-festive-gold/20 text-amber-800 dark:text-amber-300' : 'bg-brand-soft text-brand',
                                )}
                              >
                                {christmas && <Star className="size-2.5 fill-current" aria-hidden="true" />}
                                {t('best.top')}
                              </span>
                            )}
                          </p>
                          <p className="text-sm text-muted-foreground tabular-nums">{display.time}</p>
                          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                            {everyone ? t('best.everyone') : t('best.missing', { names: slot.missing.join(', ') })}
                          </p>
                        </div>
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums',
                            everyone ? 'bg-brand-soft text-brand' : 'bg-muted text-muted-foreground',
                          )}
                        >
                          {slot.available.length}/{total}
                        </span>
                      </div>
                    </button>
                  </li>
                )
              })}
            </ol>
          </div>
        )}

        {/* Hai cách chọn thêm: tự chọn top N không trùng nhau, hoặc kéo trên lưới */}
        <div className="grid gap-2">
          {onSuggest && (
            <QuickPick remaining={remaining} disabled={disabled} onSuggest={onSuggest} />
          )}
          <Button
            type="button"
            size="sm"
            variant={selectingGrid ? 'default' : 'outline'}
            aria-pressed={selectingGrid}
            disabled={disabled}
            onClick={handleToggleGrid}
            className="w-full"
          >
            <MousePointerClick className="size-4" aria-hidden="true" />
            {selectingGrid ? t('best.dragGridOff') : t('best.dragGrid')}
          </Button>
        </div>

        {suggestStatus && (
          <p
            role="status"
            className={cn(
              'text-xs',
              suggestStatus.kind === 'invalidCount' || suggestStatus.kind === 'none' ? 'text-highlight' : 'text-muted-foreground',
            )}
          >
            {suggestStatus.kind === 'added' && t('finalize.suggestAdded', { count: suggestStatus.found })}
            {suggestStatus.kind === 'partial' &&
              t('finalize.suggestPartial', { found: suggestStatus.found, requested: suggestStatus.requested })}
            {suggestStatus.kind === 'none' && t('finalize.suggestNone')}
            {suggestStatus.kind === 'invalidCount' && t('finalize.errorSuggestCount', { max: Math.max(1, remaining) })}
          </p>
        )}

        {selectingGrid && (
          // Chỉ một dòng hướng dẫn, không khung; kéo xong thì hiện vùng đang chọn để xem lại trước khi thêm
          <div role="status" aria-label={t('best.manualActive')} className="space-y-2">
            <p className="text-xs leading-5 text-muted-foreground">{t('select.help')}</p>
            {event && draft && onAddDraft && (
              <DraftPreview event={event} draft={draft} disabled={disabled || remaining === 0} onAdd={onAddDraft} />
            )}
          </div>
        )}

        <SlotErrorAlert error={slotError} />
      </div>

      {/* Bước 2: các khung đã chọn, mỗi khung một dòng, bỏ được từng khung */}
      <div className="mt-4 border-t pt-3">
        <StepHeading step={2} title={t('best.step2', { count: selectedCount })} />
        {selectedCount === 0 ? (
          <p className="mt-1 pl-7 text-xs text-muted-foreground">{t('best.nothingSelected')}</p>
        ) : (
          event && <SelectedRows event={event} slots={selectedSlots} disabled={disabled} onRemove={onRemoveSlot} />
        )}
      </div>

      {/* Bước 3: chốt */}
      <div className="mt-4 border-t pt-3">
        <StepHeading step={3} title={t('best.step3')} />
        <div className="mt-2 flex items-center gap-2">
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
