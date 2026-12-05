const listeners = new Set<() => void>()

/**
 * Một đợt hiệu ứng ngắn phủ màn hình cho khoảnh khắc vui (VD vừa chốt lịch): tuyết mùa Giáng sinh, pháo giấy
 * và hoa mai mùa Tết. Chỉ có tác dụng khi lớp hiệu ứng của mùa đang được mount (theme mùa đang bật);
 * gọi lúc khác thì không làm gì.
 */
export function celebrate() {
  listeners.forEach((listener) => listener())
}

export function onCelebrate(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
