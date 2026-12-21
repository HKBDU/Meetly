import { ToggleGroup, ToggleGroupItem } from '@/shared/components/ui'
import { useT } from '@/shared/i18n'
import { formatRange, HOUR_RANGES, type HourRange } from '../format'

export function RangePicker({ value, onChange }: { value: HourRange; onChange: (hours: HourRange) => void }) {
  const t = useT()
  return (
    <ToggleGroup
      type="single"
      size="sm"
      variant="outline"
      value={String(value)}
      onValueChange={(next) => next && onChange(Number(next) as HourRange)}
      aria-label={t('admin.range.label')}
    >
      {HOUR_RANGES.map((hours) => (
        <ToggleGroupItem key={hours} value={String(hours)} className="px-2.5 text-xs tabular-nums">
          {formatRange(hours)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
