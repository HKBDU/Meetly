import { useEffect, useState } from 'react'
import { Wrench, X } from 'lucide-react'
import MarqueeImport from 'react-fast-marquee'

import { useLocale, useT, intlLocale } from '@/shared/i18n'
import {
  MAINTENANCE_END,
  MAINTENANCE_START,
  maintenancePhase,
  msUntilNextPhase,
  type MaintenancePhase,
} from '@/shared/lib/maintenance'

// The package ships CommonJS with a nested default export in Vite's browser bundle.
const Marquee = (MarqueeImport as unknown as { default?: typeof MarqueeImport }).default ?? MarqueeImport

/** Khoá ẩn gắn với đợt bảo trì và giai đoạn: tắt lúc "sắp bảo trì" thì lúc "đang bảo trì" vẫn hiện lại */
const dismissKey = (phase: MaintenancePhase) => `meetly-maintenance-dismissed:${MAINTENANCE_START.toISOString()}:${phase}`

function readDismissed(phase: MaintenancePhase) {
  try {
    return window.localStorage.getItem(dismissKey(phase)) === '1'
  } catch {
    return false
  }
}

/** Giai đoạn hiện tại, tự cập nhật đúng lúc bắt đầu và kết thúc bảo trì */
function useMaintenancePhase() {
  const [phase, setPhase] = useState(() => maintenancePhase())
  useEffect(() => {
    const wait = msUntilNextPhase()
    if (wait === null) return
    const timer = window.setTimeout(() => setPhase(maintenancePhase()), wait + 500)
    return () => window.clearTimeout(timer)
  }, [phase])
  return phase
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return reduced
}

/** Dải thông báo chạy chữ trên cùng header, báo trước và trong lúc bảo trì hệ thống */
export function MaintenanceBanner() {
  const t = useT()
  const { locale } = useLocale()
  const phase = useMaintenancePhase()
  const reducedMotion = usePrefersReducedMotion()
  const [dismissed, setDismissed] = useState<MaintenancePhase | null>(null)

  if (phase === 'over' || dismissed === phase || readDismissed(phase)) return null

  const time = new Intl.DateTimeFormat(intlLocale(locale), { hour: '2-digit', minute: '2-digit', hour12: false })
  const date = new Intl.DateTimeFormat(intlLocale(locale), { day: '2-digit', month: '2-digit', year: 'numeric' })
  const message = t(phase === 'upcoming' ? 'maintenance.upcoming' : 'maintenance.ongoing', {
    start: time.format(MAINTENANCE_START),
    end: time.format(MAINTENANCE_END),
    date: date.format(phase === 'upcoming' ? MAINTENANCE_START : MAINTENANCE_END),
  })

  const dismiss = () => {
    setDismissed(phase)
    try {
      window.localStorage.setItem(dismissKey(phase), '1')
    } catch {
      // Không lưu được thì chỉ ẩn trong lượt xem này
    }
  }

  return (
    <div
      role="status"
      className="flex items-center gap-2 border-b border-amber-300/70 bg-amber-100 text-amber-950 dark:border-amber-400/25 dark:bg-amber-950 dark:text-amber-100"
    >
      <span className="flex shrink-0 items-center gap-1.5 py-1.5 pl-3 text-xs font-semibold sm:pl-4">
        <Wrench aria-hidden="true" className="size-3.5" />
        <span className="hidden sm:inline">{t('maintenance.label')}</span>
      </span>
      {/* Đọc cho trình đọc màn hình một lần; bản chạy chữ bên dưới lặp nội dung nên ẩn khỏi trợ năng */}
      <span className="sr-only">{message}</span>
      <div aria-hidden="true" className="min-w-0 flex-1 py-1.5 text-xs sm:text-[13px]">
        {reducedMotion ? (
          <p className="line-clamp-2">{message}</p>
        ) : (
          <Marquee autoFill pauseOnHover speed={40} gradient={false}>
            <span className="pr-16">{message}</span>
          </Marquee>
        )}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label={t('maintenance.dismiss')}
        title={t('maintenance.dismiss')}
        className="mr-1.5 shrink-0 rounded-md p-1 transition-colors hover:bg-amber-200/80 focus-visible:outline-2 focus-visible:outline-amber-600 dark:hover:bg-amber-400/15 sm:mr-2.5"
      >
        <X aria-hidden="true" className="size-3.5" />
      </button>
    </div>
  )
}
