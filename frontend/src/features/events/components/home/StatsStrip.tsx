import { useEffect, useRef, useState } from 'react'
import { CalendarPlus, Clock, Users, type LucideIcon } from 'lucide-react'

import { env } from '@/lib/env'
import { useLocale, useT, type MessageKey } from '@/shared/i18n'
import { useReducedMotion } from './demoPlayback'

interface PublicStats {
  events: number
  participants: number
  hours: number
}

/**
 * Gọi bằng `fetch` thường, không qua axios: trang chủ không được bật màn bảo trì chỉ vì
 * dải số liệu này lỗi (VD server Render đang ngủ). Lỗi thì trả `null` để `StatsStrip` gọi lại sau.
 */
async function loadStats(signal: AbortSignal): Promise<PublicStats | null> {
  try {
    const response = await fetch(`${env.apiBaseUrl}/api/v1/stats`, { signal })
    if (!response.ok) return null
    const body = (await response.json()) as { value?: PublicStats }
    return body.value ?? null
  } catch {
    return null
  }
}

const ITEMS: { key: keyof PublicStats; label: MessageKey; icon: LucideIcon }[] = [
  { key: 'events', label: 'home.statEvents', icon: CalendarPlus },
  { key: 'participants', label: 'home.statPeople', icon: Users },
  { key: 'hours', label: 'home.statHours', icon: Clock },
]

/** Số chữ số lúc đang nhảy, gần với độ lớn thật để thẻ không co giãn khi có số */
const SCRAMBLE_DIGITS: Record<keyof PublicStats, number> = { events: 3, participants: 3, hours: 4 }
const SCRAMBLE_MS = 70
/** Các số lần lượt dừng từ trái sang phải */
const SETTLE_STAGGER_MS = 280
/** Render free ngủ khi vắng khách: gọi lại vài lần trong lúc server thức dậy (~1 phút) */
const RETRY_MS = 8000
const MAX_ATTEMPTS = 8

function randomWithDigits(digits: number) {
  const min = 10 ** (digits - 1)
  return min + Math.floor(Math.random() * (10 ** digits - min))
}

/** Đợi `ms`, dừng sớm khi bị huỷ */
function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, ms)
    signal.addEventListener('abort', () => {
      window.clearTimeout(timer)
      resolve()
    })
  })
}

/**
 * Một con số trong dải: chưa có số thật thì nhảy ngẫu nhiên (màu nhạt); có số và `reveal` thì dừng ở số thật
 * sau `delay`. Lỗi hẳn thì hiện "—". Bật "giảm chuyển động" thì không nhảy, hiện "—" tới khi có số.
 */
function StatNumber({ value, digits, reveal, delay, failed }: {
  value: number | null
  digits: number
  reveal: boolean
  delay: number
  failed: boolean
}) {
  const { locale } = useLocale()
  const reducedMotion = useReducedMotion()
  const [scrambled, setScrambled] = useState(() => randomWithDigits(digits))
  const [settled, setSettled] = useState(false)
  const format = (number: number) => new Intl.NumberFormat(locale === 'vi' ? 'vi-VN' : 'en-US').format(number)

  useEffect(() => {
    if (settled || failed || reducedMotion) return
    const timer = window.setInterval(() => setScrambled(randomWithDigits(digits)), SCRAMBLE_MS)
    return () => window.clearInterval(timer)
  }, [settled, failed, reducedMotion, digits])

  useEffect(() => {
    if (!reveal || value === null || settled) return
    const timer = window.setTimeout(() => setSettled(true), delay)
    return () => window.clearTimeout(timer)
  }, [reveal, value, settled, delay])

  if (value !== null && (settled || reducedMotion)) {
    return <span className="inline-block duration-300 animate-in fade-in zoom-in-90 motion-reduce:animate-none">{format(value)}</span>
  }
  if (failed || reducedMotion) return <span className="text-muted-foreground">—</span>
  return <span className="text-foreground/35">{format(scrambled)}</span>
}

/**
 * Dải số liệu thật của Meetly trên trang chủ. Luôn hiện: lúc chưa có số (đang tải, server đang thức dậy) thì
 * các số nhảy ngẫu nhiên; có số và dải đã vào màn hình thì lần lượt dừng ở số thật.
 */
export function StatsStrip() {
  const t = useT()
  const ref = useRef<HTMLDListElement>(null)
  const [stats, setStats] = useState<PublicStats | null>(null)
  const [failed, setFailed] = useState(false)
  const [inView, setInView] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      for (let attempt = 1; attempt <= MAX_ATTEMPTS && !controller.signal.aborted; attempt++) {
        const result = await loadStats(controller.signal)
        if (result) {
          setStats(result)
          return
        }
        if (attempt < MAX_ATTEMPTS) await wait(RETRY_MS, controller.signal)
      }
      if (!controller.signal.aborted) setFailed(true)
    })()
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      setInView(true)
      observer.disconnect()
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const loading = !stats && !failed

  return (
    <dl
      ref={ref}
      aria-busy={loading}
      className="mt-16 grid grid-cols-3 divide-x rounded-2xl border bg-card/60 py-5 text-center shadow-soft backdrop-blur"
    >
      {ITEMS.map(({ key, label, icon: Icon }, index) => (
        <div key={key} className="flex flex-col items-center gap-1 px-2">
          <Icon className="size-4 text-brand" aria-hidden="true" />
          {/* dt phải đứng trước dd trong HTML; `order-last` đưa nhãn xuống dưới con số */}
          <dt className="order-last text-xs text-muted-foreground sm:text-sm">{t(label)}</dt>
          <dd className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
            {loading && <span className="sr-only">{t('common.loading')}</span>}
            <span aria-hidden={loading}>
              <StatNumber
                value={stats ? stats[key] : null}
                digits={SCRAMBLE_DIGITS[key]}
                reveal={inView}
                delay={index * SETTLE_STAGGER_MS}
                failed={failed}
              />
            </span>
          </dd>
        </div>
      ))}
    </dl>
  )
}
