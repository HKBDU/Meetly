import { useState } from 'react'
import { Check, Sparkles, X } from 'lucide-react'

import { cn } from '@/lib/utils'
import { describeRange, useTimeView } from '@/shared/grid/time-view'
import { Button } from '@/shared/components/ui/button'
import { useT, type Translate } from '@/shared/i18n'
import { useChristmas } from '@/shared/lib/season'
import type { Participant } from '@/shared/types'
import { DURATION_OPTIONS } from '../constants'
import { rankedKey, type RankedTime } from '../suggestions'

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

interface BestTimesPanelProps {
  times: RankedTime[]
  participants: Participant[]
  duration: number
  mustInclude: string[]
  highlightedKey: string | null
  disabled: boolean
  onDurationChange: (minutes: number) => void
  onMustIncludeChange: (names: string[]) => void
  onHighlight: (slot: RankedTime | null) => void
  onPick: (slot: RankedTime) => void
  onChooseManually: () => void
}

/** Danh sách khung giờ tốt nhất, xếp hạng, chốt bằng một cú bấm */
export function BestTimesPanel({
  times,
  participants,
  duration,
  mustInclude,
  highlightedKey,
  disabled,
  onDurationChange,
  onMustIncludeChange,
  onHighlight,
  onPick,
  onChooseManually,
}: BestTimesPanelProps) {
  const t = useT()
  const view = useTimeView()
  const christmas = useChristmas().active
  const [showAllPeople, setShowAllPeople] = useState(false)
  const total = participants.length
  const visiblePeople = showAllPeople ? participants : participants.slice(0, PARTICIPANTS_COLLAPSED)
  const hiddenCount = participants.length - visiblePeople.length

  const toggle = (name: string) =>
    onMustIncludeChange(mustInclude.includes(name) ? mustInclude.filter((item) => item !== name) : [...mustInclude, name])

  return (
    // Desktop: khung nằm trong cột dính có chiều cao giới hạn; tiêu đề và bộ lọc đứng yên, chỉ danh sách khung giờ cuộn
    <section aria-labelledby="best-times-heading" className="rounded-2xl border bg-card p-4 shadow-soft sm:p-5 lg:flex lg:max-h-full lg:min-h-0 lg:flex-col lg:overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="best-times-heading" className="flex items-center gap-2 font-medium whitespace-nowrap">
          <Sparkles className="size-4 text-brand" aria-hidden="true" />
          {t('best.title')}
        </h2>
        <div className="flex gap-1" role="group" aria-label={t('best.length')}>
          {DURATION_OPTIONS.map((minutes) => (
            <Chip key={minutes} active={duration === minutes} onClick={() => onDurationChange(minutes)} label={t('duration.longMinutes', { count: minutes })}>
              {durationLabel(t, minutes)}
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

      {times.length === 0 ? (
        <p role="status" className="mt-5 rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
          {total === 0
            ? t('best.noOne')
            : mustInclude.length > 0
              ? t('best.noneForSelected')
              : t('best.noneForLength')}
        </p>
      ) : (
        <>
          {times[0].missing.length > 0 && (
            <p className="mt-4 text-xs text-muted-foreground">{t('best.closest')}</p>
          )}
          {/* Mobile: thẻ cuộn ngang; desktop: danh sách dọc */}
          <ol
            aria-label={t('best.ranked')}
            className="-mx-4 mt-3 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-1 sm:-mx-5 sm:px-5 lg:mx-0 lg:grid lg:min-h-28 lg:snap-none lg:overflow-x-visible lg:overflow-y-auto lg:overscroll-contain lg:px-0 lg:pb-0"
          >
            {times.map((slot, index) => {
              const key = rankedKey(slot)
              const display = describeRange(view, slot)
              const everyone = slot.missing.length === 0
              const highlighted = highlightedKey === key
              return (
                <li
                  key={key}
                  className={cn(
                    'w-64 shrink-0 snap-start rounded-xl border p-3 transition-colors duration-200 lg:w-auto',
                    highlighted ? 'border-primary/50 bg-brand-soft' : 'bg-card hover:border-foreground/20',
                  )}
                  onMouseEnter={() => onHighlight(slot)}
                  onMouseLeave={() => onHighlight(null)}
                  onFocus={() => onHighlight(slot)}
                  onClick={() => onHighlight(slot)}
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
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums',
                        everyone ? 'bg-brand-soft text-brand' : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {slot.available.length}/{total}
                    </span>
                  </div>
                  <div className="mt-2 flex items-end justify-between gap-2 pl-9">
                    <p className="line-clamp-2 min-w-0 text-xs text-muted-foreground">
                      {everyone ? t('best.everyone') : t('best.missing', { names: slot.missing.join(', ') })}
                    </p>
                    <Button
                      type="button"
                      size="xs"
                      variant={index === 0 ? 'default' : 'outline'}
                      disabled={disabled}
                      onClick={(event) => {
                        event.stopPropagation()
                        onPick(slot)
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
        className="mt-4 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
      >
        {t('best.manual')}
      </button>
    </section>
  )
}
