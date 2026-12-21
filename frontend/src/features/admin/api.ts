import axios, { isAxiosError } from 'axios'

import { getApiErrorMessage } from '@/lib/axios'
import { env } from '@/lib/env'
import { t } from '@/shared/i18n'
import { useAdminSession } from './store'

/**
 * Gọi `/api/v1/admin/*`. Dùng axios riêng, không dùng `api` của người tham gia: token khác,
 * và 401 ở đây chỉ đăng xuất khỏi trang quản trị chứ không đụng phiên event.
 */
export const adminApi = axios.create({
  baseURL: `${env.apiBaseUrl}/api/v1/admin`,
  headers: { 'Content-Type': 'application/json' },
})

adminApi.interceptors.request.use((config) => {
  const token = useAdminSession.getState().token
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

adminApi.interceptors.response.use(
  (response) => {
    const body = response.data as { value?: unknown; Value?: unknown } | undefined
    response.data = body && typeof body === 'object' && ('value' in body || 'Value' in body) ? (body.value ?? body.Value ?? null) : body
    return response
  },
  (error) => {
    if (isAxiosError(error) && error.response?.status === 401 && !error.config?.url?.endsWith('auth/login')) {
      useAdminSession.getState().signOut()
    }
    return Promise.reject(error)
  },
)

/** Câu lỗi để hiện cho admin: sai mật khẩu, chưa cấu hình, hay lỗi chung theo mã HTTP */
export function adminErrorMessage(error: unknown): string {
  if (isAxiosError(error)) {
    const status = error.response?.status
    if (status === 401) return t('admin.error.unauthorized')
    if (status === 503) return t('admin.error.notConfigured')
    if (status === 422) {
      const message = (error.response?.data as { message?: string; Message?: string } | undefined)
      return message?.message ?? message?.Message ?? t('api.invalid')
    }
  }
  return getApiErrorMessage(error, t('admin.error.generic'))
}

export type SecurityMode = 'Observe' | 'Enforce'
export type IpStatus = 'blocked' | 'allowed' | 'none'
export type Severity = 'info' | 'warning' | 'critical'

export interface TrafficTotals {
  requests: number
  success: number
  clientErrors: number
  serverErrors: number
  blocked: number
  avgMs: number
}

export interface TrafficPoint {
  at: string
  success: number
  clientErrors: number
  serverErrors: number
}

export interface RouteSummary {
  route: string
  count: number
  errors: number
  avgMs: number
  maxMs: number
}

export interface IpSummary {
  ip: string
  requests: number
  clientErrors: number
  unauthorized: number
  notFound: number
  rateLimited: number
  blocked: number
  distinctCodes: number
  lastSeen: string
  status: IpStatus
}

export interface Incident {
  id: string
  ip: string | null
  rule: string
  severity: Severity
  detail: string
  blockedMinutes: number | null
  createdAt: string
  acknowledgedAt: string | null
}

export interface IpRule {
  id: string
  value: string
  kind: 'block' | 'allow'
  source: 'manual' | 'auto'
  reason: string
  createdAt: string
  expiresAt: string | null
}

export interface EventCounts {
  total: number
  open: number
  finalized: number
  createdLast24h: number
  createdLast7d: number
  participants: number
}

export interface Overview {
  mode: SecurityMode
  discordConfigured: boolean
  /** Đa số request đến từ IP nội bộ: máy chủ đang thấy IP của proxy, chưa phải IP thật của người dùng */
  proxySuspected: boolean
  /** IP của admin đang xem, đúng như máy chủ thấy */
  yourIp: string | null
  hours: number
  bucketMinutes: number
  totals: TrafficTotals
  traffic: TrafficPoint[]
  topRoutes: RouteSummary[]
  topIps: IpSummary[]
  activeBlocks: number
  openIncidents: number
  incidentsInWindow: number
  recentIncidents: Incident[]
  events: EventCounts
}

export interface IpDetail {
  ip: string
  status: IpStatus
  totals: IpSummary | null
  activity: { at: string; requests: number; clientErrors: number; blocked: number }[]
  incidents: Incident[]
  rules: IpRule[]
}

export interface SecuritySettings {
  mode: SecurityMode
  authFailures: number
  authWindowMinutes: number
  notFound: number
  notFoundWindowMinutes: number
  distinctCodes: number
  distinctCodesWindowMinutes: number
  rateLimited: number
  rateLimitedWindowMinutes: number
  detectScanners: boolean
  serverErrorsPerMinute: number
  alertCooldownMinutes: number
  blockMinutes: number[]
  notifyWarnings: boolean
  dailyDigest: boolean
}

export interface SettingsResponse {
  settings: SecuritySettings
  discordConfigured: boolean
}

export interface AdminEvent {
  shortCode: string
  title: string
  type: 'dates' | 'weekdays'
  granularity: 'hours' | 'days'
  status: 'open' | 'finalized' | 'closed'
  participants: number
  createdAt: string
  updatedAt: string | null
  url: string
}

export interface AdminEventsPage {
  items: AdminEvent[]
  total: number
  nextCursor: string | null
  prevCursor: string | null
  pageSize: number
}
export type EventDirection = 'next' | 'prev'

export interface NewIpRule {
  value: string
  kind: 'block' | 'allow'
  reason?: string
  /** Bỏ trống là vô thời hạn */
  minutes: number | null
}

const get = async <T>(url: string, params?: Record<string, unknown>) => (await adminApi.get<T>(url, { params })).data

export const adminRequests = {
  login: async (password: string) =>
    (await adminApi.post<{ accessToken: string; expiresAt: string }>('auth/login', { password })).data,
  overview: (hours: number) => get<Overview>('overview', { hours }),
  routes: (hours: number) => get<RouteSummary[]>('routes', { hours }),
  ips: (hours: number, q: string) => get<IpSummary[]>('ips', { hours, q: q || undefined }),
  ip: (ip: string) => get<IpDetail>(`ips/${encodeURIComponent(ip)}`),
  unblock: async (ip: string) => (await adminApi.post<{ updated: number }>(`ips/${encodeURIComponent(ip)}/unblock`)).data,
  rules: () => get<IpRule[]>('ip-rules'),
  addRule: async (rule: NewIpRule) => (await adminApi.post<IpRule>('ip-rules', rule)).data,
  deleteRule: async (id: string) => {
    await adminApi.delete(`ip-rules/${id}`)
  },
  incidents: (open: boolean) => get<Incident[]>('incidents', { open }),
  acknowledge: async (id: string) => {
    await adminApi.post(`incidents/${id}/ack`)
  },
  acknowledgeAll: async () => {
    await adminApi.post('incidents/ack-all')
  },
  settings: () => get<SettingsResponse>('settings'),
  saveSettings: async (settings: SecuritySettings) => (await adminApi.put<SettingsResponse>('settings', settings)).data,
  testDiscord: async () => {
    await adminApi.post('discord/test')
  },
  events: (q: string, status: string, pageSize: number, cursor: string | null, dir: EventDirection) =>
    get<AdminEventsPage>('events', {
      q: q || undefined,
      status: status === 'all' ? undefined : status,
      pageSize,
      cursor: cursor || undefined,
      dir: cursor ? dir : undefined,
    }),
  deleteEvents: async (codes: string[]) => {
    const { data } = await adminApi.post<{ value: { deleted: number } }>('events/delete', { codes })
    return data.value.deleted
  },
}

export const adminKeys = {
  all: ['admin'] as const,
  overview: (hours: number) => ['admin', 'overview', hours] as const,
  routes: (hours: number) => ['admin', 'routes', hours] as const,
  ips: (hours: number, q: string) => ['admin', 'ips', hours, q] as const,
  ip: (ip: string) => ['admin', 'ip', ip] as const,
  rules: ['admin', 'rules'] as const,
  incidents: (open: boolean) => ['admin', 'incidents', open] as const,
  settings: ['admin', 'settings'] as const,
  events: (q: string, status: string, pageSize: number, cursor: string | null, dir: EventDirection) =>
    ['admin', 'events', q, status, pageSize, cursor ?? 'first', dir] as const,
}
