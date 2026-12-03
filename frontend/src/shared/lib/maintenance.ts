/**
 * Lịch bảo trì đã báo trước: dải thông báo trên header hiện từ lúc deploy tới khi bảo trì xong.
 * Mốc giờ ghi theo giờ Việt Nam (UTC+7); người dùng ở múi giờ khác sẽ thấy giờ quy đổi theo máy họ.
 * Hết khung thì dải tự ẩn; muốn báo đợt sau chỉ cần sửa hai mốc này.
 */
export const MAINTENANCE_START = new Date('2026-12-04T00:00:00+07:00')
export const MAINTENANCE_END = new Date('2026-12-04T07:00:00+07:00')

export type MaintenancePhase = 'upcoming' | 'ongoing' | 'over'

export function maintenancePhase(
  now: Date = new Date(),
  start: Date = MAINTENANCE_START,
  end: Date = MAINTENANCE_END,
): MaintenancePhase {
  if (now >= end) return 'over'
  return now >= start ? 'ongoing' : 'upcoming'
}

/** Số ms tới mốc kế tiếp làm đổi `maintenancePhase`; `null` khi đã xong */
export function msUntilNextPhase(
  now: Date = new Date(),
  start: Date = MAINTENANCE_START,
  end: Date = MAINTENANCE_END,
): number | null {
  const phase = maintenancePhase(now, start, end)
  if (phase === 'over') return null
  return (phase === 'upcoming' ? start : end).getTime() - now.getTime()
}
