import { useMemo, useState } from 'react'
import { Check } from 'lucide-react'

import { cn } from '@/lib/utils'
import { formatDate, fromIsoDate } from '@/lib/date-time'
import { useT } from '@/shared/i18n'
import { useDragSelection } from '@/features/events/hooks/useDragSelection'
import { dayCellClass } from '../cellClass'
import { monthOf } from '../dates'
import { MonthGrid } from './MonthGrid'

interface DayAvailabilityCalendarProps {
  /** Các ngày của event, "YYYY-MM-DD" */
  eventDays: readonly string[]
  /** Ngày rảnh đang chọn */
  value: readonly string[]
  onChange: (next: string[]) => void
  locked: boolean
  /** Đang xem bản nháp nhập từ Google: ngày rảnh tô nhạt có sọc, giống lưới giờ */
  draft?: boolean
}

/**
 * Lịch cá nhân của event theo ngày, cùng giao diện với heatmap ở Overview: bấm hoặc kéo qua các ngày để
 * đánh dấu rảnh. Chỉ ngày của event bấm được.
 */
export function DayAvailabilityCalendar({ eventDays, value, onChange, locked, draft = false }: DayAvailabilityCalendarProps) {
  const t = useT()
  const daySet = useMemo(() => new Set(eventDays), [eventDays])
  const [month, setMonth] = useState(() => monthOf([...eventDays].sort()[0]))

  const drag = useDragSelection<string>({
    value,
    onChange,
    dataAttribute: 'data-date',
    parseKey: (raw) => raw,
    isSelectable: (key) => !locked && daySet.has(key),
  })
  const toggle = (date: string) => onChange(value.includes(date) ? value.filter((item) => item !== date) : [...value, date])

  return (
    <MonthGrid
      days={eventDays}
      month={month}
      onMonthChange={setMonth}
      caption={t('dayMode.pickHint')}
      tableProps={{ className: 'touch-pan-y select-none', onTouchMove: drag.onContainerTouchMove }}
      renderDay={(date) => {
        const free = value.includes(date)
        return (
          <button
            type="button"
            data-date={date}
            aria-pressed={free}
            aria-label={`${formatDate(date)}: ${free ? t('common.available') : t('actions.busy')}`}
            disabled={locked}
            onMouseDown={() => drag.onItemMouseDown(date)}
            onMouseEnter={() => drag.onItemMouseEnter(date)}
            onTouchStart={(event) => drag.onItemTouchStart(date, event)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                toggle(date)
              }
            }}
            className={cn(
              dayCellClass,
              'disabled:cursor-not-allowed',
              free
                ? draft
                  ? 'border-primary/60 bg-heat-3 bg-[repeating-linear-gradient(135deg,transparent_0_4px,rgb(255_255_255/0.35)_4px_8px)] text-stone-950'
                  : 'border-primary bg-primary text-primary-foreground shadow-soft'
                : 'border-dashed border-foreground/25 bg-card text-foreground',
              !locked && !free && 'hover:border-primary hover:bg-primary/10',
            )}
          >
            <span className="text-xs font-medium tabular-nums sm:text-sm">{fromIsoDate(date).getDate()}</span>
            <span className={cn('flex items-center gap-0.5 self-end text-[10px] font-semibold sm:text-xs', !free && 'text-muted-foreground')}>
              {free && <Check className="size-3" aria-hidden="true" />}
              <span className="hidden sm:inline">{free ? t('common.available') : t('actions.busy')}</span>
            </span>
          </button>
        )
      }}
      footer={
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={cn(
                'size-3 rounded',
                draft ? 'bg-heat-3 bg-[repeating-linear-gradient(135deg,transparent_0_2px,rgb(255_255_255/0.4)_2px_4px)]' : 'bg-primary',
              )}
              aria-hidden="true"
            />
            {t('common.available')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-3 rounded border border-dashed border-foreground/30" aria-hidden="true" />
            {t('actions.busy')}
          </span>
          {!locked && <span className="ml-auto">{t('dayMode.pickHint')}</span>}
        </div>
      }
    />
  )
}
