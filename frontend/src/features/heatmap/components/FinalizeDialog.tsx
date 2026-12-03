import { useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from 'react'
import { AlertTriangle, CalendarCheck2, Layers, ShieldCheck, X } from 'lucide-react'

import { cn } from '@/lib/utils'
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui'
import { describeRange, useTimeView } from '@/shared/grid/time-view'
import { useT } from '@/shared/i18n'
import type { FinalizeMode } from '@/shared/types'
import { MAX_FINAL_SLOTS } from '../constants'
import { getSlotAvailability, validateSelectedSlots } from '../selection'
import type { FinalizeDialogProps } from '../types'
import { SlotErrorAlert } from './ScheduleControls'

const MODES: readonly { value: FinalizeMode; icon: typeof CalendarCheck2 }[] = [
  { value: 'series', icon: Layers },
  { value: 'backup', icon: ShieldCheck },
]

export function FinalizeModeRadioGroup({
  labelId,
  mode,
  disabled,
  seriesLabel,
  seriesHint,
  backupLabel,
  backupHint,
  onModeChange,
}: {
  labelId: string
  mode: FinalizeMode
  disabled: boolean
  seriesLabel: string
  seriesHint: string
  backupLabel: string
  backupHint: string
  onModeChange: (mode: FinalizeMode) => void
}) {
  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (disabled || event.altKey || event.ctrlKey || event.metaKey) return
    let nextIndex: number | null = null
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (index + 1) % MODES.length
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (index - 1 + MODES.length) % MODES.length
    } else if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = MODES.length - 1
    }
    if (nextIndex === null) return

    event.preventDefault()
    const nextValue = MODES[nextIndex].value
    const radios = event.currentTarget
      .closest('[role="radiogroup"]')
      ?.querySelectorAll<HTMLElement>('[role="radio"]')
    radios?.[nextIndex]?.focus()
    if (nextValue !== mode) onModeChange(nextValue)
  }

  return (
    <div
      role="radiogroup"
      aria-labelledby={labelId}
      className="grid grid-cols-1 gap-2 sm:grid-cols-2"
    >
      {MODES.map(({ value, icon: Icon }, index) => {
        const active = mode === value
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            disabled={disabled}
            onClick={() => {
              if (!disabled && value !== mode) onModeChange(value)
            }}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              'flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors',
              'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              active
                ? 'border-primary bg-brand-soft/60 text-foreground'
                : 'border-border bg-card text-muted-foreground hover:border-foreground/25 hover:text-foreground',
            )}
          >
            <Icon className={cn('mt-0.5 size-4 shrink-0', active && 'text-primary')} aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-foreground">
                {value === 'series' ? seriesLabel : backupLabel}
              </span>
              <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">
                {value === 'series' ? seriesHint : backupHint}
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

export function FinalizeDialogPanel({
  event,
  slots,
  mode,
  mainSlotId,
  pending,
  onModeChange,
  onSelectMainSlot,
  onRemoveSlot,
  onClose,
  onConfirm,
  cancelButtonRef,
  inDialog = false,
}: Omit<FinalizeDialogProps, 'open'> & {
  cancelButtonRef?: RefObject<HTMLButtonElement | null>
  inDialog?: boolean
}) {
  const t = useT()
  const view = useTimeView()
  const validationError = validateSelectedSlots(event, slots)
  const canConfirm = !pending && validationError === null
  const Title = inDialog ? DialogTitle : 'h2'
  const Description = inDialog ? DialogDescription : 'p'
  const activeMainId =
    mainSlotId && slots.some((slot) => slot.id === mainSlotId) ? mainSlotId : (slots[0]?.id ?? null)

  const listRef = useRef<HTMLUListElement>(null)
  const indicatorRef = useRef<HTMLLIElement>(null)
  const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map())
  const hasPositionedRef = useRef(false)

  useLayoutEffect(() => {
    const list = listRef.current
    const indicator = indicatorRef.current
    if (!list || !indicator) return

    const sync = (animate: boolean) => {
      const target = mode === 'backup' && activeMainId ? itemRefs.current.get(activeMainId) : undefined
      if (!target) {
        hasPositionedRef.current = false
        indicator.style.opacity = '0'
        return
      }
      const shouldSnap = !animate || !hasPositionedRef.current
      if (shouldSnap) indicator.style.transition = 'none'
      indicator.style.transform = `translate3d(${target.offsetLeft}px, ${target.offsetTop}px, 0)`
      indicator.style.width = `${target.offsetWidth}px`
      indicator.style.height = `${target.offsetHeight}px`
      indicator.style.opacity = '1'
      if (shouldSnap) {
        void indicator.offsetHeight
        indicator.style.transition = ''
        hasPositionedRef.current = true
      }
    }

    sync(true)

    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => sync(false))
    observer.observe(list)
    return () => observer.disconnect()
  }, [mode, activeMainId, slots])

  const backupOrderById = new Map(
    slots.filter((slot) => slot.id !== activeMainId).map((slot, idx) => [slot.id, idx + 1]),
  )

  return (
    <>
      <DialogHeader className="gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <Title className={inDialog ? undefined : 'text-lg leading-none font-semibold'}>
            {t('finalize.title')}
          </Title>
          <Badge variant="secondary" className="tabular-nums">
            {t('finalize.slotsCount', { count: slots.length, max: MAX_FINAL_SLOTS })}
          </Badge>
        </div>
        <Description className="text-sm leading-5 text-muted-foreground">
          {t('finalize.description')}
        </Description>
      </DialogHeader>

      <div className="space-y-2">
        <p id="finalize-mode-label" className="text-xs font-medium text-muted-foreground">
          {t('finalize.modeLabel')}
        </p>
        <FinalizeModeRadioGroup
          labelId="finalize-mode-label"
          mode={mode}
          disabled={pending}
          seriesLabel={t('finalize.modeSeries')}
          seriesHint={t('finalize.modeSeriesHint')}
          backupLabel={t('finalize.modeBackup')}
          backupHint={t('finalize.modeBackupHint')}
          onModeChange={onModeChange}
        />
      </div>

      {mode === 'backup' && slots.length > 1 && (
        <p className="text-xs text-muted-foreground">{t('finalize.selectMainHint')}</p>
      )}

      {slots.length === 0 ? (
        <p role="status" className="rounded-xl bg-secondary px-3 py-4 text-center text-sm text-muted-foreground">
          {t('finalize.emptySlots')}
        </p>
      ) : (
        <ul
          ref={listRef}
          aria-label={t('finalize.selectedList')}
          className="relative flex max-h-[min(20rem,45vh)] flex-col gap-2 overflow-y-auto overscroll-contain pr-1"
        >
          {/* Khung viền xanh lá trượt mượt từ slot Main cũ sang slot Main mới */}
          <li
            ref={indicatorRef}
            aria-hidden="true"
            role="presentation"
            className="pointer-events-none absolute top-0 left-0 z-10 rounded-xl border-2 border-primary opacity-0 transition-[transform,height,width,opacity] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          />
          {slots.map((slot, index) => {
            const display = describeRange(view, slot, event.timezone)
            const stats = getSlotAvailability(event, slot)
            const isMain = mode === 'backup' && slot.id === activeMainId
            const roleLabel =
              mode === 'backup'
                ? isMain
                  ? t('finalize.roleMain')
                  : t('finalize.roleBackup', { count: backupOrderById.get(slot.id) ?? index })
                : t('finalize.roleSession', { count: index + 1 })
            const canSelectMain = mode === 'backup' && Boolean(onSelectMainSlot)

            const slotDetails = (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={isMain ? 'default' : 'outline'}
                    className="text-[11px]"
                  >
                    {roleLabel}
                  </Badge>
                  <span className="text-sm font-medium">{display.day}</span>
                </div>
                <p className="mt-1 text-base font-semibold tabular-nums">{display.time}</p>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="text-muted-foreground">{display.zone}</span>
                  <span className="font-medium text-foreground tabular-nums">
                    {stats.total === 0
                      ? `0/0 · ${t('finalize.noParticipants')}`
                      : t('finalize.availableCount', {
                          available: stats.availableCount,
                          total: stats.total,
                        })}
                  </span>
                  {stats.isLowAttendance && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-highlight/15 px-2 py-0.5 font-medium text-highlight">
                      <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
                      {t('finalize.lowAttendance')}
                    </span>
                  )}
                </div>
              </>
            )

            return (
              <li
                key={slot.id}
                ref={(el) => {
                  if (el) itemRefs.current.set(slot.id, el)
                  else itemRefs.current.delete(slot.id)
                }}
                data-main={isMain ? 'true' : undefined}
                className={cn(
                  'relative flex items-start justify-between gap-3 rounded-xl border border-transparent px-3 py-2.5 transition-colors duration-200',
                  isMain ? 'bg-brand-soft/45' : 'bg-secondary',
                  canSelectMain && !isMain && 'hover:bg-secondary/80',
                )}
              >
                {canSelectMain ? (
                  <button
                    type="button"
                    disabled={pending}
                    aria-pressed={isMain}
                    onClick={() => onSelectMainSlot?.(slot.id)}
                    className="min-w-0 flex-1 cursor-pointer rounded-lg text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed"
                  >
                    {slotDetails}
                  </button>
                ) : (
                  <div className="min-w-0 flex-1">{slotDetails}</div>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={pending}
                  aria-label={t('finalize.removeSlot', { day: display.day, time: display.time })}
                  onClick={() => onRemoveSlot(slot.id)}
                  className="relative z-20 shrink-0 text-muted-foreground hover:text-destructive"
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </li>
            )
          })}
        </ul>
      )}

      <SlotErrorAlert error={validationError !== 'empty' ? validationError : null} />

      <DialogFooter className="mt-1">
        <Button ref={cancelButtonRef} variant="outline" disabled={pending} onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button disabled={!canConfirm} onClick={onConfirm}>
          {pending ? t('finalize.confirming') : t('finalize.confirm')}
        </Button>
      </DialogFooter>
    </>
  )
}

export function FinalizeDialog({
  open,
  event,
  slots,
  mode,
  mainSlotId,
  pending,
  onModeChange,
  onSelectMainSlot,
  onRemoveSlot,
  onClose,
  onConfirm,
}: FinalizeDialogProps) {
  const cancelButton = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose()
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="gap-4 p-4 sm:max-w-lg sm:p-5"
        onOpenAutoFocus={(autoEvent) => {
          autoEvent.preventDefault()
          returnFocus.current =
            document.activeElement instanceof HTMLElement ? document.activeElement : null
          cancelButton.current?.focus()
        }}
        onCloseAutoFocus={(autoEvent) => {
          autoEvent.preventDefault()
          if (returnFocus.current?.isConnected) returnFocus.current.focus()
          else document.getElementById('event-title')?.focus()
        }}
        onEscapeKeyDown={(keyEvent) => {
          if (pending) keyEvent.preventDefault()
        }}
        onPointerDownOutside={(pointerEvent) => {
          if (pending) pointerEvent.preventDefault()
        }}
      >
        <FinalizeDialogPanel
          event={event}
          slots={slots}
          mode={mode}
          mainSlotId={mainSlotId}
          pending={pending}
          onModeChange={onModeChange}
          onSelectMainSlot={onSelectMainSlot}
          onRemoveSlot={onRemoveSlot}
          onClose={onClose}
          onConfirm={onConfirm}
          cancelButtonRef={cancelButton}
          inDialog
        />
      </DialogContent>
    </Dialog>
  )
}
