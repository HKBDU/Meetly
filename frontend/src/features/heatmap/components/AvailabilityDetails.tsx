import { MousePointerClick, Star, X } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Button, Card, ScrollArea } from '@/shared/components/ui';
import { useT } from '@/shared/i18n';
import { avatarTone } from '@/shared/lib/avatarTone';
import type { Participant } from '@/shared/types';
import type { AvailabilityDetailsProps } from '../types';

/**
 * Khung chi tiết cạnh heatmap: ô đang xem có ai rảnh, ai không. Luôn hiện (chưa chọn ô thì là lời
 * hướng dẫn) để cột bên phải không nhảy khi rê chuột qua lưới. Tên lấy từ lưới hiện tại nên tự đổi
 * khi có người lưu lịch.
 */
export function AvailabilityDetails({
  details,
  participants,
  highlighted,
  onMouseEnter,
  onMouseLeave,
  onClose,
  emptyTitle,
  emptyHint,
}: AvailabilityDetailsProps) {
  const t = useT();

  if (!details) {
    return (
      <Card id="availability-details" aria-label={t('details.label')} className="min-w-0 gap-0 py-0 shadow-sm">
        <div className="flex items-start gap-3 p-5">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
            <MousePointerClick className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold">{emptyTitle ?? t('details.emptyTitle')}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">{emptyHint ?? t('details.emptyHint')}</p>
          </div>
        </div>
      </Card>
    );
  }

  const free = new Set(details.availableNames);
  const available = participants.filter((person) => free.has(person.username));
  const busy = participants.filter((person) => !free.has(person.username));
  const total = participants.length;
  const share = total === 0 ? 0 : available.length / total;

  return (
    <Card
      id="availability-details"
      aria-label={t('details.label')}
      className="min-w-0 gap-0 py-0 shadow-sm lg:min-h-0"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div className="flex items-start justify-between gap-3 px-5 pt-4">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium tracking-wide text-muted-foreground uppercase">{details.dayLabel}</p>
          <p className="text-base font-semibold tabular-nums">
            {/* Event theo ngày không có giờ: chỉ hiện ngày ở dòng chính */}
            {details.endTime ? `${details.startTime} – ${details.endTime}` : details.startTime}
          </p>
        </div>
        {onClose && (
          <Button type="button" variant="ghost" size="icon-sm" className="-mr-2 shrink-0" aria-label={t('details.close')} onClick={onClose}>
            <X aria-hidden="true" />
          </Button>
        )}
      </div>

      <div className="px-5 pt-3">
        <p className="flex items-baseline gap-1.5">
          <span className="text-2xl font-semibold tabular-nums">
            {available.length}
            <span className="text-base font-medium text-muted-foreground">/{total}</span>
          </span>
          <span className="text-sm text-muted-foreground">{t('details.peopleFree')}</span>
        </p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${share * 100}%` }} />
        </div>
        {total > 0 && (share === 1 || share === 0) && (
          <p className={cn('mt-2 text-xs font-medium', share === 1 ? 'text-brand' : 'text-muted-foreground')}>
            {t(share === 1 ? 'details.everyone' : 'details.nobody')}
          </p>
        )}
      </div>

      <ScrollArea className="mt-4 max-h-[min(18rem,35vh)] border-t lg:min-h-0 lg:flex-1 [&_[data-slot=scroll-area-viewport]]:max-h-[min(18rem,35vh)]">
        <div className="space-y-4 px-5 py-4">
          <PeopleGroup
            headingId="available-participants-heading"
            label={t('common.available')}
            people={available}
            highlighted={highlighted}
            tone="free"
          />
          <PeopleGroup
            headingId="unavailable-participants-heading"
            label={t('details.unavailable')}
            people={busy}
            highlighted={highlighted}
            tone="busy"
          />
        </div>
      </ScrollArea>
    </Card>
  );
}

function PeopleGroup({
  headingId,
  label,
  people,
  highlighted,
  tone,
}: {
  headingId: string;
  label: string;
  people: Participant[];
  highlighted: string[];
  tone: 'free' | 'busy';
}) {
  const t = useT();
  if (people.length === 0) return null;
  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId} className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        <span className={cn('size-2 rounded-full', tone === 'free' ? 'bg-brand' : 'bg-muted-foreground/40')} aria-hidden="true" />
        {label}
        <span className="font-medium tabular-nums">{people.length}</span>
      </h3>
      <ul className="mt-2 space-y-1.5">
        {people.map(({ username }) => (
          <li key={username} className="flex min-w-0 items-center gap-2.5 text-sm">
            <span
              aria-hidden="true"
              className={cn(
                'grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold text-white uppercase',
                avatarTone(username),
                tone === 'busy' && 'opacity-40 grayscale',
              )}
            >
              {username.trim().charAt(0)}
            </span>
            <span className={cn('truncate', tone === 'busy' && 'text-muted-foreground')}>{username}</span>
            {highlighted.includes(username) && (
              <Star className="size-3.5 shrink-0 fill-highlight/60 text-highlight" aria-label={t('best.mustInclude')} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
