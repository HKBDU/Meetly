import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { CalendarCheck2, Clock3, Copy, Globe2, Users, X, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { timeToMinutes } from '@/lib/date-time';
import { AddToCalendarActions } from '@/shared/components/AddToCalendarActions';
import { Button, Popover, PopoverContent, PopoverTrigger } from '@/shared/components/ui';
import { useTimeView } from '@/shared/grid/time-view';
import { useT } from '@/shared/i18n';
import type { EventDetail, FinalSlot } from '@/shared/types';
import { cn } from '@/lib/utils';
import { formatFinalSlot, getFinalSlotLabel, getFinalSlots, toTimedSchedule } from '../finalSlots';

interface FinalizedSchedulePopoverProps {
  event: EventDetail;
  activeSlot: FinalSlot;
  children: ReactNode;
}

/** Một ô thông tin trong lưới 2 cột: icon, nhãn nhỏ, giá trị */
function DetailItem({ icon: Icon, label, className, children }: { icon: LucideIcon; label: string; className?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 gap-2">
      <Icon className="mt-0.5 size-4 shrink-0 text-finalized" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className={cn('font-medium', className)}>{children}</dd>
      </div>
    </div>
  );
}

const MOBILE_MEDIA_QUERY = '(max-width: 639px)';
const HOVER_MEDIA_QUERY = '(hover: hover) and (pointer: fine)';

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia(query).matches,
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia(query);
    const updateMatches = (event: MediaQueryListEvent) => setMatches(event.matches);

    mediaQuery.addEventListener('change', updateMatches);
    return () => mediaQuery.removeEventListener('change', updateMatches);
  }, [query]);

  return matches;
}

export function FinalizedSchedulePopover({ event, activeSlot, children }: FinalizedSchedulePopoverProps) {
  const t = useT();
  const view = useTimeView();
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<number | null>(null);
  const openedByHover = useRef(false);
  const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);
  const canHover = useMediaQuery(HOVER_MEDIA_QUERY);

  function cancelClose() {
    if (closeTimer.current === null) return;
    window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }

  function openFromHover() {
    if (!canHover) return;
    cancelClose();
    if (!open) openedByHover.current = true;
    setOpen(true);
  }

  function closeFromHover(event: MouseEvent) {
    if (!canHover || !openedByHover.current) return;
    cancelClose();
    if (event.relatedTarget instanceof Element && event.relatedTarget.closest('[data-finalized-trigger]')) {
      setOpen(false);
      return;
    }
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
      closeTimer.current = null;
    }, 160);
  }

  useEffect(() => () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
  }, []);

  const slots = getFinalSlots(event);
  const slot = activeSlot;
  const slotLabel = getFinalSlotLabel(slot, slots);
  const schedule = toTimedSchedule(slot);
  const duration = schedule ? timeToMinutes(schedule.endTime) - timeToMinutes(schedule.startTime) : null;
  const display = formatFinalSlot(slot, event, view);

  async function copyTime() {
    try {
      await navigator.clipboard.writeText(
        `${event.title}: ${display.day}, ${display.time}${display.zone ? ` (${display.zone})` : ''}`,
      );
      toast.success(t('final.copied'));
    } catch {
      toast.error(t('final.copyFailed'));
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        cancelClose();
        if (nextOpen) openedByHover.current = false;
        setOpen(nextOpen);
      }}
    >
      <span
        data-finalized-trigger=""
        className="block h-full w-full"
        onMouseEnter={openFromHover}
        onMouseLeave={closeFromHover}
        onClickCapture={(event) => {
          if (!open || !openedByHover.current) return;
          cancelClose();
          openedByHover.current = false;
          event.preventDefault();
        }}
      >
        <PopoverTrigger asChild>{children}</PopoverTrigger>
      </span>
      <PopoverContent
        side={isMobile ? 'bottom' : 'right'}
        align={isMobile ? 'center' : 'start'}
        sideOffset={isMobile ? 8 : 4}
        collisionPadding={12}
        sticky="always"
        className="flex max-h-[var(--radix-popover-content-available-height)] w-[calc(100vw-1.5rem)] max-w-[22rem] flex-col overflow-hidden rounded-2xl border-finalized/30 p-0 shadow-xl sm:w-[min(22rem,calc(100vw-2rem))]"
        onOpenAutoFocus={(event) => { if (openedByHover.current) event.preventDefault(); }}
        onCloseAutoFocus={(event) => { if (openedByHover.current) event.preventDefault(); }}
        onMouseEnter={cancelClose}
        onMouseLeave={closeFromHover}
      >
        <div className="flex shrink-0 items-start gap-3 bg-finalized px-4 py-4 text-finalized-foreground">
          <span className="rounded-xl bg-finalized-foreground/15 p-2.5">
            <CalendarCheck2 className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-finalized-foreground/80">{slotLabel ?? t('final.title')}</p>
            <p className="mt-1 truncate font-semibold">{event.title}</p>
          </div>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={t('final.closeDetails')} className="text-finalized-foreground hover:bg-finalized-foreground/15 hover:text-finalized-foreground" onClick={() => setOpen(false)}>
            <X aria-hidden="true" />
          </Button>
        </div>
        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-4">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-3 text-sm">
            <DetailItem icon={CalendarCheck2} label={t('final.date')}>{display.day}</DetailItem>
            <DetailItem icon={Clock3} label={t('final.time')} className="tabular-nums">{display.time}</DetailItem>
            {display.zone && <DetailItem icon={Globe2} label={t('final.timezone')} className="break-all">{display.zone}</DetailItem>}
            <DetailItem icon={Users} label={t('final.meeting')}>
              {duration !== null && `${t('duration.minutes', { count: duration })} · `}
              {t('common.participants', { count: event.participants.length })}
            </DetailItem>
          </dl>
          <AddToCalendarActions
            event={event}
            activeSlot={slot}
            source="heatmap"
            showJoin={false}
            compact
            className="border-t border-border pt-3"
            extra={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="shrink-0 rounded-full"
                aria-label={t('final.copyTime')}
                title={t('final.copyTime')}
                onClick={() => void copyTime()}
              >
                <Copy aria-hidden="true" />
              </Button>
            }
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
