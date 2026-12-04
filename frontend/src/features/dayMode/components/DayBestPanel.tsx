import { useState, type ReactNode } from 'react'
import { AlertTriangle, Check, ChevronRight, MousePointerClick, Sparkles, X } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Badge, Button } from '@/shared/components/ui'
import { useT } from '@/shared/i18n'
import type { Participant } from '@/shared/types'
import { LOW_ATTENDANCE_THRESHOLD, MAX_FINAL_SLOTS } from '@/features/heatmap/constants'
import { describeDayRange, type DayRange } from '../dates'
import { dayRangeKey, type RankedDayRange } from '../daySuggestions'

const PARTICIPANTS_COLLAPSED = 6

/** Một dải đã chọn kèm số ngày và số người rảnh trọn cả dải */
export interface SelectedDayRange extends DayRange {
  days: number
  available: number
}

function Chip({ active, onClick, children, label }: { active: boolean; onClick: () => void; children: ReactNode; label?: string }) {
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

/** Tiêu đề một bước, giống panel chốt giờ */
function StepHeading({ step, title, children }: { step: number; title: string; children?: ReactNode }) {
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

interface DayBestPanelProps {
  ranges: RankedDayRange[]
  participants: Participant[]
  length: number
  lengthOptions: readonly number[]
  mustInclude: string[]
  highlightedKey: string | null
  onLengthChange: (days: number) => void
  onMustIncludeChange: (names: string[]) => void
  onHighlight: (range: RankedDayRange | null) => void
  disabled: boolean
  /** Các ngày đang chọn để chốt */
  selectedDays: readonly string[]
  /** Các ngày đang chọn gộp thành dải liền nhau */
  selected: readonly SelectedDayRange[]
  /** Đang cho bấm / kéo chọn ngày trên lịch */
  selecting: boolean
  onToggleSelecting: () => void
  /** Tick hoặc bỏ tick một dải gợi ý */
  onToggleRange: (range: DayRange) => void
  onRemoveRange: (range: DayRange) => void
  onConfirm: () => void
  onCancel: () => void
}

/**
 * Chốt ngày cho cả nhóm theo 3 bước, giống panel chốt giờ:
 * 1. tick dải gợi ý hoặc chọn trên lịch, 2. xem lại các dải đã chọn, 3. chốt.
 */
export function DayBestPanel({
  ranges,
  participants,
  length,
  lengthOptions,
  mustInclude,
  highlightedKey,
  onLengthChange,
  onMustIncludeChange,
  onHighlight,
  disabled,
  selectedDays,
  selected,
  selecting,
  onToggleSelecting,
  onToggleRange,
  onRemoveRange,
  onConfirm,
  onCancel,
}: DayBestPanelProps) {
  const t = useT()
  const [showAllPeople, setShowAllPeople] = useState(false)
  const [showPeople, setShowPeople] = useState(() => mustInclude.length > 0)
  const total = participants.length
  const visiblePeople = showAllPeople ? participants : participants.slice(0, PARTICIPANTS_COLLAPSED)
  const hiddenCount = participants.length - visiblePeople.length
  const chosen = new Set(selectedDays)
  const tooMany = selected.length > MAX_FINAL_SLOTS

  const toggle = (name: string) =>
    onMustIncludeChange(mustInclude.includes(name) ? mustInclude.filter((item) => item !== name) : [...mustInclude, name])

  return (
    <section aria-labelledby="best-days-heading" className="rounded-2xl border bg-card p-4 shadow-soft sm:p-5">
      <h2 id="best-days-heading" className="flex items-center gap-2 font-medium">
        <Sparkles className="size-4 text-brand" aria-hidden="true" />
        {t('dayMode.bestTitle')}
      </h2>

      {/* Bước 1: chọn dải ngày */}
      <div className="mt-4">
        <StepHeading step={1} title={t('dayMode.step1')}>
          <Badge
            variant={selected.length > 0 ? 'default' : 'secondary'}
            className={cn('shrink-0 tabular-nums', selected.length > 0 && 'border-brand/30 bg-brand-soft text-brand hover:bg-brand-soft')}
          >
            {t('dayMode.rangesCount', { count: selected.length, max: MAX_FINAL_SLOTS })}
          </Badge>
        </StepHeading>
        <p className="mt-1 pl-7 text-xs leading-relaxed text-muted-foreground">{t('dayMode.step1Hint', { max: MAX_FINAL_SLOTS })}</p>
      </div>

      <div className="mt-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">{t('dayMode.lengthLabel')}</span>
          <div className="flex flex-wrap gap-1" role="group" aria-label={t('dayMode.lengthLabel')}>
            {lengthOptions.map((days) => (
              <Chip key={days} active={length === days} onClick={() => onLengthChange(days)} label={t('common.days', { count: days })}>
                {t('dayMode.lengthChip', { count: days })}
              </Chip>
            ))}
          </div>
        </div>

        {participants.length > 0 && (
          <div>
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
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {visiblePeople.map((person) => {
                  const active = mustInclude.includes(person.username)
                  return (
                    <Chip key={person.username} active={active} onClick={() => toggle(person.username)}>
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

      {ranges.length === 0 ? (
        <p role="status" className="mt-3 rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
          {total === 0 ? t('best.noOne') : mustInclude.length > 0 ? t('dayMode.noneForSelected') : t('dayMode.noneForLength')}
        </p>
      ) : (
        <>
          {ranges[0].missing.length > 0 && <p className="mt-3 text-xs text-muted-foreground">{t('dayMode.closest')}</p>}
          {/* Mobile: thẻ cuộn ngang; desktop: danh sách dọc */}
          <ol
            aria-label={t('dayMode.ranked')}
            className="-mx-4 mt-3 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-1 sm:-mx-5 sm:px-5 lg:mx-0 lg:grid lg:max-h-64 lg:content-start lg:snap-none lg:overflow-x-visible lg:overflow-y-auto lg:px-0 lg:pr-1 lg:pb-0"
          >
            {ranges.map((range, index) => {
              const key = dayRangeKey(range)
              const everyone = range.missing.length === 0
              const isSelected = range.days.every((day) => chosen.has(day))
              return (
                <li key={key} className="w-64 shrink-0 snap-start lg:w-auto">
                  <button
                    type="button"
                    disabled={disabled}
                    aria-pressed={isSelected}
                    className={cn(
                      'w-full rounded-xl border p-3 text-left transition-colors duration-200',
                      'focus-visible:ring-4 focus-visible:ring-primary/20 focus-visible:outline-none disabled:opacity-50',
                      isSelected
                        ? 'border-brand bg-brand-soft/60 ring-1 ring-brand/30'
                        : highlightedKey === key
                          ? 'border-primary/50 bg-brand-soft'
                          : 'bg-card hover:border-foreground/25 hover:bg-muted/30',
                    )}
                    onMouseEnter={() => onHighlight(range)}
                    onMouseLeave={() => onHighlight(null)}
                    onFocus={() => onHighlight(range)}
                    onBlur={() => onHighlight(null)}
                    onClick={() => onToggleRange(range)}
                  >
                    <div className="flex items-start gap-3">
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
                          <span className="truncate">{describeDayRange(range)}</span>
                          {index === 0 && (
                            <span className="shrink-0 rounded-full bg-brand-soft px-1.5 py-px text-[10px] font-semibold text-brand">
                              {t('best.top')}
                            </span>
                          )}
                        </p>
                        <p className="text-sm text-muted-foreground">{t('common.days', { count: range.days.length })}</p>
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                          {everyone ? t('best.everyone') : t('best.missing', { names: range.missing.join(', ') })}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums',
                          everyone ? 'bg-brand-soft text-brand' : 'bg-muted text-muted-foreground',
                        )}
                      >
                        {range.available.length}/{total}
                      </span>
                    </div>
                  </button>
                </li>
              )
            })}
          </ol>
        </>
      )}

      <Button
        type="button"
        size="sm"
        variant={selecting ? 'default' : 'outline'}
        aria-pressed={selecting}
        disabled={disabled}
        onClick={onToggleSelecting}
        className="mt-3 w-full"
      >
        <MousePointerClick className="size-4" aria-hidden="true" />
        {selecting ? t('dayMode.pickOnCalendarOff') : t('dayMode.pickOnCalendar')}
      </Button>
      {selecting && (
        <p role="status" className="mt-2 rounded-xl border border-selection/40 bg-selection/5 p-3 text-xs leading-5 text-muted-foreground">
          {t('dayMode.pickInstructions')}
        </p>
      )}

      {/* Bước 2: các dải đã chọn */}
      <div className="mt-4 border-t pt-3">
        <StepHeading step={2} title={t('best.step2', { count: selected.length })} />
        {selected.length === 0 ? (
          <p className="mt-1 pl-7 text-xs text-muted-foreground">{t('dayMode.nothingPicked')}</p>
        ) : (
          <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
            {selected.map((range, index) => {
              const low = total > 0 && range.available < total * LOW_ATTENDANCE_THRESHOLD
              const label = describeDayRange(range)
              return (
                <li key={`${range.startDate}|${range.endDate}`} className="flex items-center gap-2 rounded-lg bg-muted/50 py-1 pr-1 pl-2">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-selection text-[11px] font-semibold text-background tabular-nums">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">
                      <span className="font-medium">{label}</span>
                      <span className="text-muted-foreground"> · {t('common.days', { count: range.days })}</span>
                    </p>
                    {low && (
                      <p className="flex items-center gap-1 text-xs font-medium text-highlight">
                        <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
                        {t('finalize.lowAttendance')}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {range.available}/{total}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={disabled}
                    aria-label={t('dayMode.removeRange', { range: label })}
                    onClick={() => onRemoveRange(range)}
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
        {tooMany && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {t('dayMode.tooManyRanges', { max: MAX_FINAL_SLOTS })}
          </p>
        )}
      </div>

      {/* Bước 3: chốt */}
      <div className="mt-4 border-t pt-3">
        <StepHeading step={3} title={t('best.step3')} />
        <div className="mt-2 flex items-center gap-2">
          <Button type="button" className="min-w-0 flex-1" disabled={disabled || selected.length === 0 || tooMany} onClick={onConfirm}>
            {selected.length > 0 ? t('finalize.confirmTriggerCount', { count: selected.length }) : t('finalize.confirmTrigger')}
          </Button>
          {(selected.length > 0 || selecting) && (
            <Button type="button" variant="outline" disabled={disabled} onClick={onCancel}>
              {t('finalize.clearAll')}
            </Button>
          )}
        </div>
      </div>
    </section>
  )
}
