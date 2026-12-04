import type { EventDetail } from '@/shared/types'

/** Event theo ngày: người tham gia chỉ chọn ngày rảnh. BE bản cũ không gửi `granularity` nên mặc định là theo giờ */
export const isDayEvent = (event: Pick<EventDetail, 'granularity'>) => event.granularity === 'days'
