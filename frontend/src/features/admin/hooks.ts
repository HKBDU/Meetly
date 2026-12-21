import { useSearchParams } from 'react-router-dom'

import { HOUR_RANGES, type HourRange } from './format'

/** Khoảng thời gian đang xem, giữ trên URL (`?h=24`) để tải lại hay gửi link vẫn đúng */
export function useHourRange(): [HourRange, (hours: HourRange) => void] {
  const [params, setParams] = useSearchParams()
  const raw = Number(params.get('h'))
  const hours = (HOUR_RANGES as readonly number[]).includes(raw) ? (raw as HourRange) : 24
  const setHours = (next: HourRange) =>
    setParams(
      (current) => {
        const copy = new URLSearchParams(current)
        if (next === 24) copy.delete('h')
        else copy.set('h', String(next))
        return copy
      },
      { replace: true },
    )
  return [hours, setHours]
}

/** Số liệu tự làm mới mỗi 15 giây khi tab đang mở */
export const LIVE_REFRESH_MS = 15_000
