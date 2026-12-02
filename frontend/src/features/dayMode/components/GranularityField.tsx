import { CalendarDays, Clock } from 'lucide-react'

import { cn } from '@/lib/utils'
import { FieldError } from '@/shared/components/ui/field'
import { useT } from '@/shared/i18n'
import type { EventGranularity } from '@/shared/types'

interface GranularityFieldProps {
  value: EventGranularity
  onChange: (value: EventGranularity) => void
  /** Theo ngày chỉ dùng được với ngày cụ thể */
  daysAllowed: boolean
  error?: string
}

/** Chọn người tham gia tô khung giờ hay chỉ bấm chọn cả ngày */
export function GranularityField({ value, onChange, daysAllowed, error }: GranularityFieldProps) {
  const t = useT()
  const options = [
    { value: 'hours', icon: Clock, title: t('dayMode.hours'), hint: t('dayMode.hoursHint'), disabled: false },
    { value: 'days', icon: CalendarDays, title: t('dayMode.days'), hint: t('dayMode.daysHint'), disabled: !daysAllowed },
  ] as const

  return (
    <div className="grid gap-3">
      <div role="radiogroup" aria-label={t('dayMode.label')} className="grid gap-2 sm:grid-cols-2">
        {options.map((option) => {
          const checked = value === option.value
          const Icon = option.icon
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={checked}
              disabled={option.disabled}
              onClick={() => onChange(option.value)}
              className={cn(
                'flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all duration-200',
                'focus-visible:ring-4 focus-visible:ring-primary/20 focus-visible:outline-none',
                'disabled:cursor-not-allowed disabled:opacity-50',
                checked ? 'border-primary bg-primary/5 shadow-soft' : 'bg-card hover:border-foreground/25',
              )}
            >
              <span
                className={cn(
                  'grid size-8 shrink-0 place-items-center rounded-lg',
                  checked ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{option.title}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{option.hint}</span>
              </span>
            </button>
          )
        })}
      </div>
      {!daysAllowed && <p className="text-xs text-muted-foreground">{t('dayMode.datesOnly')}</p>}
      {error && <FieldError>{error}</FieldError>}
    </div>
  )
}
