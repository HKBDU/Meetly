import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCheck } from 'lucide-react'
import { toast } from 'sonner'

import { Button, ToggleGroup, ToggleGroupItem } from '@/shared/components/ui'
import { useT } from '@/shared/i18n'
import { adminErrorMessage, adminKeys, adminRequests } from '../api'
import { IncidentList } from '../components/IncidentList'
import { Note } from '../components/Bits'
import { LIVE_REFRESH_MS } from '../hooks'

export function IncidentsPage() {
  const t = useT()
  const queryClient = useQueryClient()
  const [onlyOpen, setOnlyOpen] = useState(true)
  const incidents = useQuery({
    queryKey: adminKeys.incidents(onlyOpen),
    queryFn: () => adminRequests.incidents(onlyOpen),
    refetchInterval: LIVE_REFRESH_MS,
  })
  const acknowledgeAll = useMutation({
    mutationFn: adminRequests.acknowledgeAll,
    onSuccess: () => {
      toast.success(t('admin.incidents.allAcknowledged'))
      void queryClient.invalidateQueries({ queryKey: adminKeys.all })
    },
    onError: (error) => toast.error(adminErrorMessage(error)),
  })
  const hasOpen = incidents.data?.some((incident) => incident.acknowledgedAt === null) ?? false

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('admin.incidents.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('admin.incidents.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={onlyOpen ? 'open' : 'all'}
            onValueChange={(value) => value && setOnlyOpen(value === 'open')}
            aria-label={t('admin.incidents.filter')}
          >
            <ToggleGroupItem value="open" className="px-3 text-xs">{t('admin.incidents.open')}</ToggleGroupItem>
            <ToggleGroupItem value="all" className="px-3 text-xs">{t('admin.incidents.all')}</ToggleGroupItem>
          </ToggleGroup>
          <Button variant="outline" size="sm" disabled={!hasOpen || acknowledgeAll.isPending} onClick={() => acknowledgeAll.mutate()}>
            <CheckCheck aria-hidden="true" />
            {t('admin.incidents.acknowledgeAll')}
          </Button>
        </div>
      </div>

      {incidents.isPending && <Note>{t('common.loading')}</Note>}
      {incidents.error && <Note tone="error">{adminErrorMessage(incidents.error)}</Note>}
      {incidents.data &&
        (incidents.data.length === 0 ? (
          <Note>{onlyOpen ? t('admin.incidents.noneOpen') : t('admin.incidents.empty')}</Note>
        ) : (
          <IncidentList incidents={incidents.data} />
        ))}
    </div>
  )
}
