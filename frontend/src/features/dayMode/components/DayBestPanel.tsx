import { useState, type ReactNode } from 'react'
import { Check, Sparkles, X } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/shared/components/ui/button'
import { useT } from '@/shared/i18n'
import type { Participant } from '@/shared/types'
import { describeDayRange } from '../dates'
import { dayRangeKey, type RankedDayRange } from '../daySuggestions'

const PARTICIPANTS_COLLAPSED = 6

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
  /** Chốt nhanh một gợi ý */
  onPick: (range: RankedDayRange) => void
  /** Tự bấm chọn ngày trên lịch (chọn được nhiều ngày rời nhau) */
  onChooseManually: () => void
}

/** Danh sách dải ngày liên tiếp tốt nhất, lọc theo số ngày và người bắt buộc */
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
  onPick,
  onChooseManually,
}: DayBestPanelProps) {
  const t = useT()
  const [showAllPeople, setShowAllPeople] = useState(false)
  const total = participants.length
  const visiblePeople = showAllPeople ? participants : participants.slice(0, PARTICIPANTS_COLLAPSED)
  const hiddenCount = participants.length - visiblePeople.length

  const toggle = (name: string) =>
    onMustIncludeChange(mustInclude.includes(name) ? mustInclude.filter((item) => item !== name) : [...mustInclude, name])

  return (
    <section aria-labelledby="best-days-heading" className="rounded-2xl border bg-card p-4 shadow-soft sm:p-5 lg:flex lg:max-h-full lg:min-h-0 lg:flex-col lg:overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="best-days-heading" className="flex items-center gap-2 font-medium whitespace-nowrap">
          <Sparkles className="size-4 text-brand" aria-hidden="true" />
          {t('dayMode.bestTitle')}
        </h2>
        <div className="flex gap-1" role="group" aria-label={t('dayMode.lengthLabel')}>
          {lengthOptions.map((days) => (
            <Chip key={days} active={length === days} onClick={() => onLengthChange(days)} label={t('common.days', { count: days })}>
              {t('dayMode.lengthChip', { count: days })}
            </Chip>
          ))}
        </div>
      </div>

      {participants.length > 0 && (
        <div className="mt-4">
          <p className="text-xs text-muted-foreground">{t('best.mustInclude')}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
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
        </div>
      )}

      {ranges.length === 0 ? (
        <p role="status" className="mt-5 rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
          {total === 0 ? t('best.noOne') : mustInclude.length > 0 ? t('dayMode.noneForSelected') : t('dayMode.noneForLength')}
        </p>
      ) : (
        <>
          {ranges[0].missing.length > 0 && <p className="mt-4 text-xs text-muted-foreground">{t('dayMode.closest')}</p>}
          {/* Mobile: thẻ cuộn ngang; desktop: danh sách dọc */}
          <ol
            aria-label={t('dayMode.ranked')}
            className="-mx-4 mt-3 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-1 sm:-mx-5 sm:px-5 lg:mx-0 lg:grid lg:min-h-28 lg:snap-none lg:overflow-x-visible lg:overflow-y-auto lg:overscroll-contain lg:px-0 lg:pb-0"
          >
            {ranges.map((range, index) => {
              const key = dayRangeKey(range)
              const everyone = range.missing.length === 0
              return (
                <li
                  key={key}
                  tabIndex={0}
                  className={cn(
                    'w-64 shrink-0 snap-start rounded-xl border p-3 transition-colors duration-200 lg:w-auto',
                    'focus-visible:ring-4 focus-visible:ring-primary/20 focus-visible:outline-none',
                    highlightedKey === key ? 'border-primary/50 bg-brand-soft' : 'bg-card hover:border-foreground/20',
                  )}
                  onMouseEnter={() => onHighlight(range)}
                  onMouseLeave={() => onHighlight(null)}
                  onFocus={() => onHighlight(range)}
                  onBlur={() => onHighlight(null)}
                  onClick={() => onHighlight(range)}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        'grid size-6 shrink-0 place-items-center rounded-full text-xs font-medium tabular-nums',
                        index === 0 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{describeDayRange(range)}</p>
                      <p className="text-sm text-muted-foreground">{t('common.days', { count: range.days.length })}</p>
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
                  <div className="mt-2 flex items-end justify-between gap-2 pl-9">
                    <p className="line-clamp-2 min-w-0 text-xs text-muted-foreground">
                      {everyone ? t('best.everyone') : t('best.missing', { names: range.missing.join(', ') })}
                    </p>
                    <Button
                      type="button"
                      size="xs"
                      variant={index === 0 ? 'default' : 'outline'}
                      disabled={disabled}
                      onClick={(event) => {
                        event.stopPropagation()
                        onPick(range)
                      }}
                    >
                      {t('best.pick')}
                    </Button>
                  </div>
                </li>
              )
            })}
          </ol>
        </>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={onChooseManually}
        className="mt-4 text-left text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
      >
        {t('dayMode.chooseManually')}
      </button>
    </section>
  )
}
