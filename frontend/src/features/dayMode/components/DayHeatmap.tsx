import { useMemo } from 'react'
import { Check } from 'lucide-react'

import { cn } from '@/lib/utils'
import { formatDate, fromIsoDate } from '@/lib/date-time'
import { useT } from '@/shared/i18n'
import type { DayHeatmapCell } from '@/shared/types'
import { AVAILABILITY_LEVELS } from '@/features/heatmap/constants'
import { getAvailabilityClass, getAvailabilityLevel, getAvailabilityLevelClass } from '@/features/heatmap/availability'
import { dayCellClass } from '../cellClass'
import { MonthGrid } from './MonthGrid'

export type InspectMode = 'hover' | 'focus' | 'pin'

interface DayHeatmapProps {
  cells: readonly DayHeatmapCell[]
  total: number
  month: Date
  onMonthChange: (month: Date) => void
  /** Dải đang rê chuột trong danh sách gợi ý */
  highlighted: ReadonlySet<string>
  /** Dải tốt nhất, khoanh nét đứt để người tham gia cũng thấy */
  best: ReadonlySet<string>
  inspected: string | null
  onInspect: (date: string, mode: InspectMode) => void
  onInspectEnd: () => void
  /** Admin đang chọn ngày để chốt: bấm vào ngày là chọn / bỏ chọn */
  selecting?: boolean
  selected?: ReadonlySet<string>
  onToggle?: (date: string) => void
  /** Ngày đã chốt */
  finalized?: ReadonlySet<string>
}

const NONE: ReadonlySet<string> = new Set()

/** Heatmap dạng lịch tháng: mỗi ngày của event đậm theo số người rảnh */
export function DayHeatmap({
  cells,
  total,
  month,
  onMonthChange,
  highlighted,
  best,
  inspected,
  onInspect,
  onInspectEnd,
  selecting = false,
  selected = NONE,
  onToggle,
  finalized = NONE,
}: DayHeatmapProps) {
  const t = useT()
  const byDate = useMemo(() => new Map(cells.map((cell) => [cell.date, cell])), [cells])
  const days = useMemo(() => cells.map((cell) => cell.date), [cells])

  return (
    <section className="min-w-0" aria-labelledby="heatmap-heading">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="heatmap-heading" className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
          {t('heatmap.title')}
        </h2>
        <div className="flex items-center gap-1 text-xs text-muted-foreground" aria-label={t('heatmap.scale')}>
          <span className="mr-1">{t('heatmap.less')}</span>
          {AVAILABILITY_LEVELS.map((level) => (
            <span key={level} className={`h-4 w-4 rounded-sm border border-border ${getAvailabilityLevelClass(level)}`} />
          ))}
          <span className="ml-1">{t('heatmap.more')}</span>
        </div>
      </div>
      {total === 0 && <p className="mb-3 text-sm text-muted-foreground">{t('heatmap.noParticipants')}</p>}

      <MonthGrid
        days={days}
        month={month}
        onMonthChange={onMonthChange}
        caption={t('dayMode.heatmapCaption')}
        renderDay={(date) => {
          const cell = byDate.get(date)!
          const level = getAvailabilityLevel(cell.count, total)
          const isFinal = finalized.has(date)
          const isSelected = selecting && selected.has(date)
          const strong = level >= 4
          // Chữ đủ tương phản trên nền xanh: nền đậm nhất ở theme sáng dùng chữ trắng, còn lại chữ tối
          const strongText = level === 5 ? 'text-white dark:text-stone-950' : 'text-stone-950'
          const label = t('dayMode.cellLabel', { day: formatDate(date), count: cell.count, total })
          return (
            <button
              type="button"
              aria-pressed={selecting ? isSelected : inspected === date}
              aria-label={isFinal ? `${label} · ${t('dayMode.finalized')}` : label}
              onPointerEnter={(event) => event.pointerType !== 'touch' && onInspect(date, 'hover')}
              onPointerLeave={onInspectEnd}
              onFocus={() => onInspect(date, 'focus')}
              onClick={() => (selecting && onToggle ? onToggle(date) : onInspect(date, 'pin'))}
              className={cn(
                dayCellClass,
                'border-border/60',
                isFinal ? 'bg-finalized text-finalized-foreground' : getAvailabilityClass(cell.count, total),
                !isFinal && (strong ? strongText : 'text-foreground'),
                !selecting && best.has(date) && 'outline-2 outline-offset-1 outline-primary/70 outline-dashed',
                highlighted.has(date) && 'ring-2 ring-primary ring-offset-2 ring-offset-card',
                isSelected && 'ring-[3px] ring-primary ring-offset-2 ring-offset-card',
                !selecting && inspected === date && 'ring-2 ring-foreground ring-offset-2 ring-offset-card',
              )}
            >
              <span className="flex items-center justify-between gap-1">
                <span className="text-xs font-medium tabular-nums sm:text-sm">{fromIsoDate(date).getDate()}</span>
                {isSelected && (
                  <span className="grid size-4 place-items-center rounded-full bg-primary text-primary-foreground sm:size-5" aria-hidden="true">
                    <Check className="size-2.5 sm:size-3" />
                  </span>
                )}
              </span>
              <span
                className={cn(
                  'self-end text-[10px] font-semibold tabular-nums sm:text-xs',
                  isFinal || strong ? 'opacity-80' : 'text-muted-foreground',
                )}
              >
                {isFinal ? <span className="hidden sm:inline">{t('dayMode.finalized')} · </span> : null}
                {cell.count}/{total}
              </span>
            </button>
          )
        }}
      />
    </section>
  )
}
