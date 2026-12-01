import { timeToMinutes } from '@/lib/date-time'
import { SLOT_MINUTES } from '@/shared/constants'
import type { DayOfWeek, EventDetail, HeatmapCellData } from '@/shared/types'

/** Một khoảng rảnh như BE lưu (giờ "HH:mm" theo múi giờ của event) */
export interface AvailabilitySlot {
  specificDate: string | null
  dayOfWeek: DayOfWeek | null
  startTime: string
  endTime: string
}

/** Lịch rảnh mới của một người, thay hẳn lịch cũ; người mới vào event có lịch rỗng */
export interface AvailabilityChange {
  username: string
  revision: number
  timeSlots: AvailabilitySlot[]
}

export interface AvailabilityChangedPayload {
  shortCode: string
  revision: number
  changes: AvailabilityChange[]
}

/** Cùng thứ tự với BE (`HeatmapBuilder`, InvariantCulture): theo chữ cái, không theo mã ký tự ("host" trước "Người") */
const byName = new Intl.Collator('en').compare

const sameColumn = (slot: AvailabilitySlot, cell: HeatmapCellData) =>
  (slot.specificDate ?? null) === (cell.specificDate ?? null) && (slot.dayOfWeek ?? null) === (cell.dayOfWeek ?? null)

/**
 * Thay lịch của những người trong `changes` trên lưới heatmap, dựng y như BE (`HeatmapBuilder`):
 * ô 15 phút, một khoảng rảnh phải phủ trọn ô mới tính, ô cuối có thể ngắn hơn khi giờ kết thúc lẻ.
 * Ô không đổi giữ nguyên object để React không vẽ lại.
 */
export function applyAvailabilityChanges(
  grid: HeatmapCellData[],
  changes: AvailabilityChange[],
  dailyEndTime: string,
): HeatmapCellData[] {
  const changed = new Set(changes.map((change) => change.username))
  const dayEnd = timeToMinutes(dailyEndTime)
  const ranges = changes.map((change) => ({
    username: change.username,
    slots: change.timeSlots.map((slot) => ({ slot, start: timeToMinutes(slot.startTime), end: timeToMinutes(slot.endTime) })),
  }))

  return grid.map((cell) => {
    const cellStart = timeToMinutes(cell.startTime)
    const cellEnd = Math.min(cellStart + SLOT_MINUTES, dayEnd)
    const kept = cell.participants.filter((name) => !changed.has(name))
    const added = ranges
      .filter(({ slots }) => slots.some(({ slot, start, end }) => sameColumn(slot, cell) && start <= cellStart && end >= cellEnd))
      .map(({ username }) => username)

    const unchanged =
      kept.length + added.length === cell.participants.length && added.every((name) => cell.participants.includes(name))
    if (unchanged) return cell
    const participants = [...kept, ...added].sort(byName)
    return { ...cell, participants, count: participants.length }
  })
}

/**
 * Lọc các thay đổi còn mới so với dữ liệu đang có. Mỗi người so với revision lần cuối áp lịch của họ,
 * hoặc với revision của lần tải event gần nhất: nhờ vậy bản tin đến trễ hay sai thứ tự (nhiều instance
 * server) không ghi đè lịch mới hơn, mà cũng không bị bỏ chỉ vì revision chung đã vượt qua.
 */
export function freshChanges(event: EventDetail, changes: AvailabilityChange[]): AvailabilityChange[] {
  const snapshot = event.snapshotRevision ?? event.revision
  return changes.filter((change) => change.revision > (event.liveRevisions?.[change.username] ?? snapshot))
}
