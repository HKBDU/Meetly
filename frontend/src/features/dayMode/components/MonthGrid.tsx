import { useMemo, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

import { cn } from '@/lib/utils'
import { fromIsoDate, toIsoDate } from '@/lib/date-time'
import { WEEKDAYS_MONDAY_FIRST } from '@/shared/constants'
import { Button } from '@/shared/components/ui/button'
import { intlLocale, useLocale, useT } from '@/shared/i18n'
import { monthOf } from '../dates'

const monthIndex = (date: Date) => date.getFullYear() * 12 + date.getMonth()

/** Các tuần của tháng, bắt đầu từ thứ Hai; ô ngoài tháng là `null` */
function monthWeeks(month: Date): (string | null)[][] {
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const lead = (new Date(month.getFullYear(), month.getMonth(), 1).getDay() + 6) % 7
  const cells: (string | null)[] = Array.from({ length: lead }, () => null)
  for (let day = 1; day <= daysInMonth; day++) cells.push(toIsoDate(new Date(month.getFullYear(), month.getMonth(), day)))
  while (cells.length % 7 !== 0) cells.push(null)
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7))
}

interface MonthGridProps {
  /** Các ngày của event, "YYYY-MM-DD"; chỉ những ngày này được `renderDay` vẽ */
  days: readonly string[]
  month: Date
  onMonthChange: (month: Date) => void
  caption: string
  /** Ô của một ngày thuộc event */
  renderDay: (date: string) => ReactNode
  /** Bọc bảng, VD để gắn handler vuốt chọn */
  tableProps?: React.HTMLAttributes<HTMLTableElement>
  footer?: ReactNode
}

/**
 * Lịch tháng dùng chung cho heatmap ngày và lịch cá nhân: ngày ngoài event chỉ còn số mờ để giữ đúng cột thứ,
 * chuyển tháng trong khoảng các tháng có ngày của event.
 */
export function MonthGrid({ days, month, onMonthChange, caption, renderDay, tableProps, footer }: MonthGridProps) {
  const t = useT()
  const { locale } = useLocale()
  const daySet = useMemo(() => new Set(days), [days])
  const sorted = useMemo(() => [...days].sort(), [days])
  const weeks = useMemo(() => monthWeeks(month), [month])

  if (sorted.length === 0) return <p className="rounded-xl bg-muted p-6 text-muted-foreground">{t('heatmap.noDates')}</p>

  const firstMonth = monthOf(sorted[0])
  const lastMonth = monthOf(sorted[sorted.length - 1])
  const spansMonths = monthIndex(lastMonth) > monthIndex(firstMonth)
  const shift = (diff: number) => onMonthChange(new Date(month.getFullYear(), month.getMonth() + diff, 1))

  return (
    <div className="rounded-2xl border bg-card p-3 shadow-soft sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('days.prevMonth')}
          disabled={monthIndex(month) <= monthIndex(firstMonth)}
          onClick={() => shift(-1)}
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
          onClick={() => shift(1)}
          className={cn(!spansMonths && 'invisible')}
        >
          <ChevronRight />
        </Button>
      </div>

      <table {...tableProps} className={cn('w-full table-fixed border-separate border-spacing-1 sm:border-spacing-1.5', tableProps?.className)}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {WEEKDAYS_MONDAY_FIRST.map((day) => (
              <th key={day.value} scope="col" className="pb-1 text-center text-[11px] font-medium text-muted-foreground">
                <span aria-hidden="true">{day.shortLabel}</span>
                <span className="sr-only">{day.label}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, row) => (
            <tr key={row}>
              {week.map((date, column) => (
                <td key={date ?? `empty-${row}-${column}`} className="p-0">
                  {date &&
                    (daySet.has(date) ? (
                      renderDay(date)
                    ) : (
                      <span className="grid h-12 place-items-center text-xs text-muted-foreground/35 tabular-nums sm:h-16">
                        {fromIsoDate(date).getDate()}
                      </span>
                    ))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {footer}
    </div>
  )
}
