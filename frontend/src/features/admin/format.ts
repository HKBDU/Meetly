import { dateFormatter } from '@/lib/date-time'
import { getLocale, t, type MessageKey } from '@/shared/i18n'

/** Các khoảng thời gian chọn được trên trang quản trị, khớp `AdminService.AllowedHours` bên BE */
export const HOUR_RANGES = [1, 6, 24, 72, 168, 336] as const
export type HourRange = (typeof HOUR_RANGES)[number]

export function formatCount(value: number): string {
  return new Intl.NumberFormat(getLocale() === 'vi' ? 'vi-VN' : 'en-US', {
    notation: value >= 100_000 ? 'compact' : 'standard',
    maximumFractionDigits: 1,
  }).format(value)
}

export function formatMs(value: number): string {
  if (value >= 1000) return `${(value / 1000).toFixed(value >= 10_000 ? 0 : 1)} s`
  return `${Math.round(value)} ms`
}

/** Phần trăm làm tròn một chữ số; 0 khi mẫu số bằng 0 */
export function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0
}

/** "15 phút", "2 giờ", "1 ngày"; dùng cho thời gian chặn */
export function formatMinutes(minutes: number): string {
  if (minutes % 1440 === 0) return t('admin.duration.days', { count: minutes / 1440 })
  if (minutes % 60 === 0) return t('admin.duration.hours', { count: minutes / 60 })
  return t('admin.duration.minutes', { count: minutes })
}

export function formatRange(hours: number): string {
  return hours % 24 === 0 ? t('admin.duration.days', { count: hours / 24 }) : t('admin.duration.hours', { count: hours })
}

/** "21 thg 12, 08:30" theo giờ máy người xem */
export function formatDateTime(iso: string): string {
  return dateFormatter({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))
}

/** Nhãn trục thời gian: chỉ giờ khi khoảng ≤ 24 giờ, kèm ngày khi dài hơn */
export function formatAxisTime(iso: string, hours: number): string {
  const options: Intl.DateTimeFormatOptions =
    hours <= 24 ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : { day: 'numeric', month: 'short' }
  return dateFormatter(options).format(new Date(iso))
}

/** "3 phút trước" / "in 2 hours"; dùng Intl nên tự theo ngôn ngữ */
export function formatRelative(iso: string, now = Date.now()): string {
  const seconds = Math.round((Date.parse(iso) - now) / 1000)
  const format = new Intl.RelativeTimeFormat(getLocale() === 'vi' ? 'vi-VN' : 'en-US', { numeric: 'auto' })
  const abs = Math.abs(seconds)
  if (abs < 60) return format.format(seconds, 'second')
  if (abs < 3600) return format.format(Math.round(seconds / 60), 'minute')
  if (abs < 86_400) return format.format(Math.round(seconds / 3600), 'hour')
  return format.format(Math.round(seconds / 86_400), 'day')
}

const RULE_KEYS: Record<string, MessageKey> = {
  'auth-bruteforce': 'admin.rule.authBruteForce',
  'code-enumeration': 'admin.rule.codeEnumeration',
  'rate-limited': 'admin.rule.rateLimited',
  scanner: 'admin.rule.scanner',
  'server-errors': 'admin.rule.serverErrors',
}

export function ruleLabel(rule: string): string {
  const key = RULE_KEYS[rule]
  return key ? t(key) : rule
}

/** Bỏ tiền tố "api/v1/" cho gọn; giữ method */
export function shortRoute(route: string): string {
  return route.replace(/\bapi\/v1\//, '')
}

/** Chia đều số lượng thành các mốc chia trục tròn số: 0, 50, 100... */
export function niceMax(value: number): number {
  if (value <= 0) return 1
  const magnitude = 10 ** Math.floor(Math.log10(value))
  const normalized = value / magnitude
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10
  return step * magnitude
}
