import { createContext, useContext, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { DayButton, type DayButtonProps } from 'react-day-picker'
import { vi as viLocale } from 'react-day-picker/locale'

import { cn } from '@/lib/utils'
import { fromIsoDate, toIsoDate } from '@/lib/date-time'
import { Button } from '@/shared/components/ui/button'
import { Calendar } from '@/shared/components/ui/calendar'
import { intlLocale, useLocale, useT } from '@/shared/i18n'
import { useDragSelection } from '@/features/events/hooks/useDragSelection'

const monthStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1)
const monthIndex = (date: Date) => date.getFullYear() * 12 + date.getMonth()

interface DayCellContext {
  drag: ReturnType<typeof useDragSelection<string>>
  locked: boolean
  toggle: (date: string) => void
}

/** Qua context để `FreeDayButton` khai báo ngoài component, không bị mount lại mỗi lần render */
const DayCell = createContext<DayCellContext | null>(null)

/** Ô ngày: ngày rảnh tô màu chính, ngày thuộc event nhưng chưa chọn có viền, ngày ngoài event mờ và không bấm được */
function FreeDayButton({ day, modifiers, className, ...props }: DayButtonProps) {
  const cell = useContext(DayCell)
  const key = toIsoDate(day.date)
  const outside = Boolean(modifiers.disabled)
  const interactive = Boolean(cell) && !outside && !cell?.locked

  return (
    <DayButton
      {...props}
      day={day}
      modifiers={modifiers}
      data-date={key}
      aria-pressed={outside ? undefined : Boolean(modifiers.selected)}
      className={cn(
        'mx-auto grid aspect-square w-full max-w-11 place-items-center rounded-xl text-sm tabular-nums transition-colors duration-200',
        'focus-visible:ring-4 focus-visible:ring-primary/20 focus-visible:outline-none',
        outside
          ? 'cursor-default text-muted-foreground/35'
          : modifiers.selected
            ? 'bg-primary font-medium text-primary-foreground shadow-soft'
            : 'border border-dashed border-foreground/20 text-foreground',
        interactive && !modifiers.selected && 'hover:border-primary hover:bg-primary/10',
        !outside && cell?.locked && 'cursor-not-allowed',
        className,
      )}
      onMouseDown={(event) => {
        props.onMouseDown?.(event)
        if (interactive) cell?.drag.onItemMouseDown(key)
      }}
      onMouseEnter={(event) => {
        props.onMouseEnter?.(event)
        if (interactive) cell?.drag.onItemMouseEnter(key)
      }}
      onTouchStart={(event) => {
        props.onTouchStart?.(event)
        if (interactive) cell?.drag.onItemTouchStart(key, event)
      }}
      onKeyDown={(event) => {
        props.onKeyDown?.(event)
        if (interactive && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault()
          cell?.toggle(key)
        }
      }}
    />
  )
}

interface DayAvailabilityCalendarProps {
  /** Các ngày của event, "YYYY-MM-DD" */
  eventDays: readonly string[]
  /** Ngày rảnh đang chọn */
  value: readonly string[]
  onChange: (next: string[]) => void
  locked: boolean
}

/** Lịch tháng để người tham gia bấm hoặc kéo qua các ngày rảnh; chỉ ngày của event bấm được */
export function DayAvailabilityCalendar({ eventDays, value, onChange, locked }: DayAvailabilityCalendarProps) {
  const t = useT()
  const { locale } = useLocale()
  const daySet = useMemo(() => new Set(eventDays), [eventDays])
  const sortedDays = useMemo(() => [...eventDays].sort(), [eventDays])
  const firstMonth = useMemo(() => monthStart(fromIsoDate(sortedDays[0])), [sortedDays])
  const lastMonth = useMemo(() => monthStart(fromIsoDate(sortedDays[sortedDays.length - 1])), [sortedDays])
  const [month, setMonth] = useState(firstMonth)
  const selected = useMemo(() => value.map(fromIsoDate), [value])

  const drag = useDragSelection<string>({
    value,
    onChange,
    dataAttribute: 'data-date',
    parseKey: (raw) => raw,
    isSelectable: (key) => !locked && daySet.has(key),
  })
  const cell = useMemo<DayCellContext>(
    () => ({
      drag,
      locked,
      toggle: (date) => onChange(value.includes(date) ? value.filter((item) => item !== date) : [...value, date]),
    }),
    [drag, locked, onChange, value],
  )

  const shiftMonth = (diff: number) => setMonth((current) => new Date(current.getFullYear(), current.getMonth() + diff, 1))
  const spansMonths = monthIndex(lastMonth) > monthIndex(firstMonth)

  return (
    <div className="rounded-2xl border bg-card p-3 shadow-soft sm:p-5">
      <div className="mb-2 flex items-center justify-between">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('days.prevMonth')}
          disabled={monthIndex(month) <= monthIndex(firstMonth)}
          onClick={() => shiftMonth(-1)}
          className={cn(!spansMonths && 'invisible')}
        >
          <ChevronLeft />
        </Button>
        <span className="text-sm font-medium" aria-live="polite">
          {month.toLocaleDateString(intlLocale(locale), { month: 'long', year: 'numeric' })}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('days.nextMonth')}
          disabled={monthIndex(month) >= monthIndex(lastMonth)}
          onClick={() => shiftMonth(1)}
          className={cn(!spansMonths && 'invisible')}
        >
          <ChevronRight />
        </Button>
      </div>
      <DayCell.Provider value={cell}>
        <div className="touch-pan-y select-none" onTouchMove={drag.onContainerTouchMove}>
          <Calendar
            mode="multiple"
            locale={locale === 'vi' ? viLocale : undefined}
            month={month}
            onMonthChange={setMonth}
            selected={selected}
            onSelect={() => undefined}
            disabled={(date) => !daySet.has(toIsoDate(date))}
            hideNavigation
            showOutsideDays={false}
            weekStartsOn={1}
            components={{ DayButton: FreeDayButton }}
            classNames={{
              root: 'w-full',
              months: 'w-full',
              month: 'w-full',
              month_caption: 'hidden',
              month_grid: 'w-full border-separate border-spacing-1',
              weekday: 'pb-2 text-center text-[11px] font-medium text-muted-foreground',
              day: 'p-0 text-center',
            }}
          />
        </div>
      </DayCell.Provider>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded bg-primary" aria-hidden="true" />
          {t('common.available')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded border border-dashed border-foreground/30" aria-hidden="true" />
          {t('actions.busy')}
        </span>
        {!locked && <span className="ml-auto">{t('dayMode.pickHint')}</span>}
      </div>
    </div>
  )
}
