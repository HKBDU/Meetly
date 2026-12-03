const listeners = new Set<() => void>()

/**
 * Một đợt tuyết rơi ngắn phủ màn hình, dùng cho khoảnh khắc vui (VD vừa chốt lịch). Chỉ có tác dụng khi
 * `SnowBurst` đang được mount, tức là theme Giáng sinh đang bật; gọi lúc khác thì không làm gì.
 */
export function celebrateWithSnow() {
  listeners.forEach((listener) => listener())
}

export function onCelebrate(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
