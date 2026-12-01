import { LoaderCircle } from 'lucide-react'

import { useRealtimeLost } from '@/shared/hooks/useRealtimeLost'
import { useT } from '@/shared/i18n'

/**
 * Nhãn nổi ở cuối màn khi mất cập nhật trực tiếp, cho các màn không có dòng trạng thái riêng
 * (màn tổng quan báo ngay trong `LiveActivity`). Tự ẩn khi nối lại; lúc đó dữ liệu cũng được tải lại.
 */
export function RealtimeStatus({ shortCode }: { shortCode: string }) {
  const t = useT()
  if (!useRealtimeLost(shortCode)) return null
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4 duration-300 animate-in fade-in slide-in-from-bottom-2"
    >
      <p className="flex items-center gap-2 rounded-full border bg-card/95 px-3.5 py-1.5 text-xs text-muted-foreground shadow-soft backdrop-blur sm:text-sm">
        <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        <span>
          <span className="font-medium text-foreground">{t('realtime.reconnecting')}</span> {t('realtime.reconnectingDesc')}
        </span>
      </p>
    </div>
  )
}
