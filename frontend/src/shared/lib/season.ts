import { useCallback, useSyncExternalStore } from 'react'

/**
 * Theme Giáng sinh: tự bật trong khung ngày dưới đây (giờ máy người dùng), hết khung thì web tự về theme mặc định.
 * Người dùng tắt/bật lại bằng nút "Noel" trên header (lưu localStorage). `?season=christmas` ép bật để xem trước
 * ngoài mùa, `?season=off` ép tắt; chỉ có tác dụng trong lượt tải trang đó.
 * Class `christmas` trên <html> được đặt sẵn bởi script trong index.html để không nháy; giữ hai nơi khớp nhau.
 */
export const CHRISTMAS_START = new Date(2026, 10, 30) // 30/11/2026, 00:00
export const CHRISTMAS_END = new Date(2026, 11, 26) // 26/12/2026, 00:00: từ lúc này tắt

const STORAGE_KEY = 'meetly-season'
const listeners = new Set<() => void>()

export function inChristmasWindow(now: Date = new Date()) {
  return now >= CHRISTMAS_START && now < CHRISTMAS_END
}

function urlOverride(): boolean | null {
  if (typeof window === 'undefined') return null
  const value = new URLSearchParams(window.location.search).get('season')
  return value === 'christmas' ? true : value === 'off' ? false : null
}

// Đọc một lần lúc tải: đổi trang trong SPA vẫn giữ lựa chọn từ link xem trước; bấm nút Noel thì bỏ ép
let override = urlOverride()
const previewing = override === true

function readActive(): boolean {
  if (override !== null) return override
  if (!inChristmasWindow()) return false
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

function apply() {
  document.documentElement.classList.toggle('christmas', readActive())
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * `available`: đang trong mùa (hoặc link xem trước) nên hiện nút bật/tắt; `active`: đang trang trí.
 */
export function useChristmas() {
  const active = useSyncExternalStore(subscribe, readActive, () => false)
  const available = previewing || inChristmasWindow()
  const toggle = useCallback(() => {
    if (override !== null) {
      override = !active
      apply()
      return
    }
    try {
      if (active) window.localStorage.setItem(STORAGE_KEY, 'off')
      else window.localStorage.removeItem(STORAGE_KEY)
    } catch {
      // localStorage bị chặn: chỉ đổi được khi không có ?season
    }
    apply()
  }, [active])
  return { active, available, toggle }
}
