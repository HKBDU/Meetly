import { useCallback, useSyncExternalStore } from 'react'

import type { MessageKey } from '@/shared/i18n'

/**
 * Theme theo mùa (Giáng sinh, Tết): mỗi mùa tự bật trong khung ngày của nó (giờ máy người dùng), hết khung thì
 * web tự về theme mặc định. Người dùng tắt/bật lại bằng nút trên header (lưu localStorage, riêng từng mùa).
 * `?season=christmas` / `?season=tet` ép bật để xem trước ngoài mùa, `?season=off` ép tắt; chỉ có tác dụng trong
 * lượt tải trang đó. Class cùng tên mùa trên <html> được đặt sẵn bởi script trong index.html để không nháy;
 * giữ hai nơi khớp nhau.
 */
export type Season = 'christmas' | 'tet'

export const SEASON_WINDOWS: Record<Season, { start: Date; end: Date }> = {
  // 30/11/2026 → hết 25/12/2026
  christmas: { start: new Date(2026, 10, 30), end: new Date(2026, 11, 26) },
  // 18/01/2027 → hết rằm tháng Giêng Đinh Mùi (20/02/2027)
  tet: { start: new Date(2027, 0, 18), end: new Date(2027, 1, 21) },
}

const SEASONS = Object.keys(SEASON_WINDOWS) as Season[]

/** Christmas giữ khoá cũ để ai đã tắt Noel thì vẫn tắt */
const STORAGE_KEYS: Record<Season, string> = { christmas: 'meetly-season', tet: 'meetly-season-tet' }

const listeners = new Set<() => void>()

/** Mùa đang trong khung ngày, `null` nếu ngoài mọi mùa */
export function seasonAt(now: Date = new Date()): Season | null {
  return SEASONS.find((season) => now >= SEASON_WINDOWS[season].start && now < SEASON_WINDOWS[season].end) ?? null
}

function isSeason(value: string | null): value is Season {
  return value !== null && (SEASONS as string[]).includes(value)
}

function urlOverride(): Season | 'off' | null {
  if (typeof window === 'undefined') return null
  const value = new URLSearchParams(window.location.search).get('season')
  return isSeason(value) || value === 'off' ? value : null
}

// Đọc một lần lúc tải: đổi trang trong SPA vẫn giữ lựa chọn từ link xem trước; bấm nút trên header thì bỏ ép
let override = urlOverride()
const previewSeason = isSeason(override) ? override : null

/** Mùa được hiện nút bật/tắt: mùa xem trước qua link, nếu không thì mùa theo lịch */
function currentSeason(): Season | null {
  return previewSeason ?? seasonAt()
}

function readActive(): Season | null {
  const season = currentSeason()
  if (!season) return null
  if (override !== null) return override === 'off' ? null : season
  try {
    return window.localStorage.getItem(STORAGE_KEYS[season]) === 'off' ? null : season
  } catch {
    return season
  }
}

function apply() {
  const active = readActive()
  SEASONS.forEach((season) => document.documentElement.classList.toggle(season, active === season))
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * `season`: mùa hiện tại (có nút bật/tắt trên header), `null` ngoài mùa; `active`: mùa đang trang trí,
 * `null` khi ngoài mùa hoặc người dùng đã tắt.
 */
export function useSeason() {
  const active = useSyncExternalStore(subscribe, readActive, () => null)
  const season = currentSeason()
  const toggle = useCallback(() => {
    if (!season) return
    if (override !== null) {
      override = active ? 'off' : season
      apply()
      return
    }
    try {
      if (active) window.localStorage.setItem(STORAGE_KEYS[season], 'off')
      else window.localStorage.removeItem(STORAGE_KEYS[season])
    } catch {
      // localStorage bị chặn: chỉ đổi được khi không có ?season
    }
    apply()
  }, [active, season])
  return { season, active, toggle }
}

const FINALIZE_SUCCESS: Record<Season | 'none', MessageKey> = {
  none: 'finalize.success',
  christmas: 'finalize.successXmas',
  tet: 'finalize.successTet',
}

/** Câu báo chốt lịch thành công, kèm lời chúc khi đang trong theme mùa */
export function finalizeSuccessKey(season: Season | null): MessageKey {
  return FINALIZE_SUCCESS[season ?? 'none']
}
