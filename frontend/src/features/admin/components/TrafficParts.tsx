import { Link } from 'react-router-dom'

import { useT } from '@/shared/i18n'
import type { RouteSummary } from '../api'
import { formatCount, formatMs, percent, shortRoute } from '../format'
import { Table } from './Bits'

export function RoutesTable({ routes }: { routes: RouteSummary[] }) {
  const t = useT()
  return (
    <Table head={[t('admin.routes.route'), t('admin.routes.requests'), t('admin.routes.errors'), t('admin.routes.avg'), t('admin.routes.max')]}>
      {routes.map((route) => (
        <tr key={route.route}>
          <td className="max-w-[22rem] truncate py-2 pr-4 font-mono text-xs" title={route.route}>
            {shortRoute(route.route)}
          </td>
          <td className="py-2 pr-4 tabular-nums">{formatCount(route.count)}</td>
          <td className={`py-2 pr-4 tabular-nums ${percent(route.errors, route.count) >= 20 ? 'text-destructive' : ''}`}>
            {formatCount(route.errors)} <span className="text-muted-foreground">({percent(route.errors, route.count)}%)</span>
          </td>
          <td className="py-2 pr-4 tabular-nums">{formatMs(route.avgMs)}</td>
          <td className="py-2 tabular-nums">{formatMs(route.maxMs)}</td>
        </tr>
      ))}
    </Table>
  )
}

export function IpLink({ ip }: { ip: string }) {
  return (
    <Link to={`/admin/ips/${encodeURIComponent(ip)}`} className="font-mono text-xs underline-offset-4 hover:underline">
      {ip}
    </Link>
  )
}
