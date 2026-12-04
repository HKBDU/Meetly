import { useRef } from 'react'
import { TriangleAlert } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui'
import { useT } from '@/shared/i18n'
import { LOW_ATTENDANCE_THRESHOLD, MAX_FINAL_SLOTS } from '@/features/heatmap/constants'
import { describeDayRange, type DayRange } from '../dates'

export interface DayRangeSummary extends DayRange {
  days: number
  /** Số người rảnh trọn cả dải */
  available: number
}

interface DayFinalizeDialogProps {
  open: boolean
  ranges: DayRangeSummary[]
  total: number
  pending: boolean
  onClose: () => void
  onConfirm: () => void
}

/** Xác nhận chốt các dải ngày; mỗi dải liền nhau là một khung gửi BE */
export function DayFinalizeDialog({ open, ranges, total, pending, onClose, onConfirm }: DayFinalizeDialogProps) {
  const t = useT()
  const cancelButton = useRef<HTMLButtonElement>(null)
  const tooMany = ranges.length > MAX_FINAL_SLOTS

  return (
    <Dialog
      open={open && ranges.length > 0}
      onOpenChange={(next) => {
        if (!next && !pending) onClose()
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="gap-3 p-4 sm:max-w-sm sm:p-5"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          cancelButton.current?.focus()
        }}
        onEscapeKeyDown={(event) => {
          if (pending) event.preventDefault()
        }}
        onPointerDownOutside={(event) => {
          if (pending) event.preventDefault()
        }}
      >
        <DialogHeader className="gap-1.5">
          <DialogTitle>{t('dayMode.finalizeTitle')}</DialogTitle>
          <DialogDescription className="leading-5 text-muted-foreground">{t('finalize.description')}</DialogDescription>
        </DialogHeader>

        <ul className="grid max-h-64 gap-2 overflow-y-auto">
          {ranges.map((range, index) => {
            const low = total > 0 && range.available < total * LOW_ATTENDANCE_THRESHOLD
            return (
              <li key={`${range.startDate}|${range.endDate}`} className="rounded-lg bg-secondary px-3 py-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    {ranges.length > 1 && (
                      <p className="text-xs font-medium text-muted-foreground">{t('dayMode.session', { index: index + 1 })}</p>
                    )}
                    <p className="text-sm font-semibold">{describeDayRange(range)}</p>
                    <p className="text-xs text-muted-foreground">{t('common.days', { count: range.days })}</p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums',
                      range.available === total && total > 0 ? 'bg-brand-soft text-brand' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {range.available}/{total}
                  </span>
                </div>
                {low && (
                  <p className="mt-1.5 flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                    <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                    {t('dayMode.lowAvailability')}
                  </p>
                )}
              </li>
            )
          })}
        </ul>

        {tooMany && (
          <p role="alert" className="text-sm text-destructive">
            {t('dayMode.tooManyRanges', { max: MAX_FINAL_SLOTS })}
          </p>
        )}

        <DialogFooter className="mt-1">
          <Button ref={cancelButton} variant="outline" disabled={pending} onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={pending || tooMany} onClick={onConfirm}>
            {pending ? t('finalize.confirming') : t('dayMode.finalizeConfirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
