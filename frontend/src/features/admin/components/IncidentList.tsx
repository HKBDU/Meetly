import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { toast } from 'sonner'

import { cn } from '@/lib/utils'
import { Button } from '@/shared/components/ui'
import { useT } from '@/shared/i18n'
import { adminErrorMessage, adminKeys, adminRequests, type Incident } from '../api'
import { formatDateTime, formatMinutes, formatRelative, ruleLabel } from '../format'
import { SeverityLabel } from './Bits'
import { IpLink } from './TrafficParts'

export function IncidentList({ incidents, compact = false }: { incidents: Incident[]; compact?: boolean }) {
  const t = useT()
  const queryClient = useQueryClient()
  const acknowledge = useMutation({
    mutationFn: adminRequests.acknowledge,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: adminKeys.all }),
    onError: (error) => toast.error(adminErrorMessage(error)),
  })

  return (
    <ol className="flex flex-col">
      {incidents.map((incident) => {
        const done = incident.acknowledgedAt !== null
        return (
          <li key={incident.id} className={cn('flex gap-3 border-b border-border/60 py-3 last:border-0', done && 'opacity-60')}>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <SeverityLabel severity={incident.severity} />
                <span className="text-sm font-medium">{ruleLabel(incident.rule)}</span>
                {incident.ip ? <IpLink ip={incident.ip} /> : <span className="text-xs text-muted-foreground">{t('admin.incidents.system')}</span>}
              </div>
              <p className="text-sm text-muted-foreground">{incident.detail}</p>
              <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                <time dateTime={incident.createdAt} title={formatDateTime(incident.createdAt)}>
                  {formatRelative(incident.createdAt)}
                </time>
                <span>
                  {incident.blockedMinutes !== null
                    ? t('admin.incidents.blockedFor', { duration: formatMinutes(incident.blockedMinutes) })
                    : t('admin.incidents.alertOnly')}
                </span>
              </p>
            </div>
            {!compact && !done && (
              <Button
                variant="ghost"
                size="sm"
                className="self-start"
                disabled={acknowledge.isPending}
                onClick={() => acknowledge.mutate(incident.id)}
              >
                <Check aria-hidden="true" />
                {t('admin.incidents.acknowledge')}
              </Button>
            )}
          </li>
        )
      })}
    </ol>
  )
}
