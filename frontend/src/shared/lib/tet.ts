import type { MessageKey } from '@/shared/i18n'
import { daysBetween, upcomingLunarNewYear } from '@/shared/grid/holidays'

/** Ngày hôm nay theo giờ máy, dạng "YYYY-MM-DD" */
export function todayIso() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/** Câu đếm ngược tới Tết theo ngày trên máy: còn N ngày / đêm giao thừa / chúc mừng năm mới (mùng 1 trở đi) */
export function tetCountdownMessage(today: string): { key: MessageKey; count?: number } {
  const tet = upcomingLunarNewYear(today)
  if (!tet) return { key: 'tet.happy' }
  const days = daysBetween(today, tet)
  if (days > 1) return { key: 'tet.countdown', count: days }
  if (days === 1) return { key: 'tet.eve' }
  return { key: 'tet.happy' }
}
