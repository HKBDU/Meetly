import { CalendarCheck2 } from 'lucide-react'

import { cn } from '@/lib/utils'
import { useT } from '@/shared/i18n'

export function FinalSlotBadge({ time, label, cellCount }: {
  time: string
  label?: string
  cellCount: number
}) {
  const t = useT()

  return (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-x-1 top-0 z-30 flex items-start gap-1 overflow-hidden rounded-md bg-gradient-to-b from-finalized/90 to-finalized px-1.5 text-left text-[10px] leading-tight font-semibold text-finalized-foreground shadow-sm sm:gap-2 sm:px-2 sm:text-xs',
        cellCount === 1 ? 'items-center py-0.5' : 'py-1',
      )}
      style={{ height: `calc(${cellCount} * 1.25rem)` }}
    >
      <CalendarCheck2 className="mt-px size-3.5 shrink-0 sm:mt-0.5 sm:size-4" />
      <span className="min-w-0">
        <span className="block truncate">{label ? `${label} · ${time}` : time}</span>
        {cellCount >= 3 && (
          <span className="hidden text-finalized-foreground/80 sm:block">{t('info.finalized')}</span>
        )}
      </span>
    </span>
  )
}
