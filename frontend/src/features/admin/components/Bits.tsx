import type { ReactNode } from 'react'
import { Ban, ShieldCheck } from 'lucide-react'

import { cn } from '@/lib/utils'
import { PageLoader } from '@/shared/components/MeetlyLoader'
import { useT, type MessageKey } from '@/shared/i18n'
import type { IpStatus, Severity } from '../api'

/** Một con số chính kèm nhãn và dòng phụ; không viền thẻ để trang đỡ rối */
export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'danger' | 'warning' }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'text-2xl font-semibold tracking-tight tabular-nums',
          tone === 'danger' && 'text-destructive',
          tone === 'warning' && 'text-highlight',
        )}
      >
        {value}
      </dd>
      {hint && <dd className="text-xs text-muted-foreground">{hint}</dd>}
    </div>
  )
}

export function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('flex min-w-0 flex-col gap-4', className)}>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

/** Loader logo Meetly; `section` gọn hơn cho một khu trong trang */
export function Loading({ section = false }: { section?: boolean }) {
  return <PageLoader className={section ? 'min-h-40' : 'min-h-[45dvh]'} />
}

export function IpStatusBadge({ status }: { status: IpStatus }) {
  const t = useT()
  if (status === 'none') return null
  return status === 'blocked' ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 whitespace-nowrap py-0.5 text-xs font-medium text-destructive">
      <Ban className="size-3" aria-hidden="true" />
      {t('admin.ip.statusBlocked')}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 whitespace-nowrap py-0.5 text-xs font-medium text-brand">
      <ShieldCheck className="size-3" aria-hidden="true" />
      {t('admin.ip.statusAllowed')}
    </span>
  )
}

const SEVERITY_STYLE: Record<Severity, string> = {
  critical: 'bg-destructive',
  warning: 'bg-highlight',
  info: 'bg-finalized',
}

export function SeverityLabel({ severity }: { severity: Severity }) {
  const t = useT()
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium">
      <span aria-hidden="true" className={cn('size-2 rounded-full', SEVERITY_STYLE[severity])} />
      {t(`admin.severity.${severity}` as MessageKey)}
    </span>
  )
}

/** Trạng thái rỗng / lỗi / đang tải gọn trong một dòng chữ */
export function Note({ children, tone }: { children: ReactNode; tone?: 'error' }) {
  return (
    <p role={tone === 'error' ? 'alert' : undefined} className={cn('py-6 text-sm text-muted-foreground', tone === 'error' && 'text-destructive')}>
      {children}
    </p>
  )
}

/** Bảng cuộn ngang trên màn hẹp; tiêu đề cột nhỏ, dòng phân cách mảnh */
export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={cn('-mx-4 overflow-x-auto px-4', className)}>
      <table className="w-full min-w-[36rem] border-collapse text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            {head.map((cell, index) => (
              <th key={index} scope="col" className="py-2 pr-4 font-medium last:pr-0">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-border/60 [&>tr:last-child]:border-0">{children}</tbody>
      </table>
    </div>
  )
}
