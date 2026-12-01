import { useEffect, useState, useSyncExternalStore } from 'react'

import { isEventHubLive, subscribeEventHubLive } from '@/lib/signalr'

/** Rớt ngắn hơn mức này thì không báo, tránh nháy khi mạng chập chờn */
const REPORT_AFTER_MS = 3000

/**
 * `true` khi event đã mất cập nhật trực tiếp quá 3 giây (đang mở kết nối hoặc đang thử lại),
 * để giao diện báo lịch có thể chưa mới. Về `false` ngay khi nối lại.
 */
export function useRealtimeLost(shortCode: string): boolean {
  const live = useSyncExternalStore(subscribeEventHubLive, () => isEventHubLive(shortCode), () => true)
  const [overdue, setOverdue] = useState(false)

  useEffect(() => {
    if (live) return
    const timer = window.setTimeout(() => setOverdue(true), REPORT_AFTER_MS)
    return () => {
      window.clearTimeout(timer)
      setOverdue(false)
    }
  }, [live])

  return !live && overdue
}
