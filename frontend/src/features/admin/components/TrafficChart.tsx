import { useMemo, useState, type PointerEvent } from 'react'

import { cn } from '@/lib/utils'
import { useT } from '@/shared/i18n'
import { formatAxisTime, formatCount, formatDateTime, niceMax } from '../format'

export interface ChartSeries {
  key: string
  label: string
  /** Lớp nền Tailwind của cột, VD `bg-chart-1`; dùng cho cả chú thích */
  swatch: string
  /** Màu tô SVG, VD `var(--chart-1)` */
  fill: string
}

export interface ChartPoint {
  at: string
  values: Record<string, number>
}

interface TrafficChartProps {
  points: ChartPoint[]
  series: ChartSeries[]
  /** Khoảng thời gian đang xem, để chọn cách ghi nhãn trục */
  hours: number
  label: string
  className?: string
}

const HEIGHT = 180
const GAP = 0.18

/**
 * Cột chồng theo thời gian, vẽ bằng SVG. Rê chuột hoặc chạm để xem số của từng mốc;
 * mỗi cột có `<title>` nên trình đọc màn hình đọc được, và bảng số liệu ở trang có cùng con số.
 */
export function TrafficChart({ points, series, hours, label, className }: TrafficChartProps) {
  const t = useT()
  const [active, setActive] = useState<number | null>(null)

  const totals = useMemo(
    () => points.map((point) => series.reduce((sum, item) => sum + (point.values[item.key] ?? 0), 0)),
    [points, series],
  )
  const max = niceMax(Math.max(0, ...totals))
  const count = Math.max(points.length, 1)
  const slot = 100 / count
  const ticks = [max, max / 2, 0]
  const labelEvery = Math.max(1, Math.ceil(count / 6))

  function onPointer(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const index = Math.floor(((event.clientX - box.left) / box.width) * count)
    setActive(index >= 0 && index < points.length ? index : null)
  }

  const activePoint = active === null ? null : points[active]

  return (
    <figure className={cn('flex flex-col gap-3', className)}>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="sr-only">{label}</span>
        {series.map((item) => (
          <span key={item.key} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={cn('size-2.5 rounded-[3px]', item.swatch)} />
            {item.label}
          </span>
        ))}
      </figcaption>

      <div className="grid grid-cols-[auto_1fr] gap-x-2">
        <div className="relative flex flex-col justify-between pb-5 text-right text-[11px] text-muted-foreground tabular-nums" style={{ height: HEIGHT + 20 }}>
          {ticks.map((tick) => (
            <span key={tick} className="-translate-y-1/2 first:translate-y-0 last:translate-y-0">
              {formatCount(tick)}
            </span>
          ))}
        </div>

        <div className="relative min-w-0">
          <div
            className="relative touch-none"
            style={{ height: HEIGHT }}
            onPointerMove={onPointer}
            onPointerDown={onPointer}
            onPointerLeave={() => setActive(null)}
          >
            <div aria-hidden="true" className="absolute inset-0 flex flex-col justify-between">
              {ticks.map((tick) => (
                <span key={tick} className={cn('h-px w-full', tick === 0 ? 'bg-border' : 'bg-border/50')} />
              ))}
            </div>
            <svg
              role="img"
              aria-label={label}
              viewBox={`0 0 100 ${HEIGHT}`}
              preserveAspectRatio="none"
              className="absolute inset-0 size-full overflow-visible"
            >
              {points.map((point, index) => {
                let y = HEIGHT
                const x = index * slot + (slot * GAP) / 2
                const width = Math.max(slot * (1 - GAP), 0.15)
                return (
                  <g key={point.at} opacity={active === null || active === index ? 1 : 0.45}>
                    <title>{`${formatDateTime(point.at)}: ${formatCount(totals[index])}`}</title>
                    {series.map((item) => {
                      const value = point.values[item.key] ?? 0
                      if (value <= 0) return null
                      const height = Math.max((value / max) * HEIGHT, 1)
                      y -= height
                      return <rect key={item.key} x={x} y={y} width={width} height={Math.max(height - 0.6, 0.6)} fill={item.fill} />
                    })}
                  </g>
                )
              })}
            </svg>

            {activePoint && active !== null && (
              <div
                role="status"
                className="pointer-events-none absolute top-1 z-10 min-w-40 rounded-xl border bg-popover px-3 py-2 text-xs shadow-lift"
                style={{
                  left: `${Math.min(Math.max(((active + 0.5) / count) * 100, 12), 88)}%`,
                  transform: 'translateX(-50%)',
                }}
              >
                <p className="font-medium">{formatDateTime(activePoint.at)}</p>
                <dl className="mt-1.5 grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5">
                  {series.map((item) => (
                    <div key={item.key} className="contents">
                      <dt className="flex items-center gap-1.5 text-muted-foreground">
                        <span aria-hidden="true" className={cn('size-2 rounded-[2px]', item.swatch)} />
                        {item.label}
                      </dt>
                      <dd className="text-right tabular-nums">{formatCount(activePoint.values[item.key] ?? 0)}</dd>
                    </div>
                  ))}
                  <dt className="text-muted-foreground">{t('admin.chart.total')}</dt>
                  <dd className="text-right font-medium tabular-nums">{formatCount(totals[active])}</dd>
                </dl>
              </div>
            )}
          </div>

          <div aria-hidden="true" className="relative mt-1.5 h-4 text-[11px] text-muted-foreground">
            {points.map((point, index) =>
              index % labelEvery === 0 ? (
                <span
                  key={point.at}
                  className="absolute -translate-x-1/2 whitespace-nowrap tabular-nums"
                  style={{ left: `${(index + 0.5) * slot}%` }}
                >
                  {formatAxisTime(point.at, hours)}
                </span>
              ) : null,
            )}
          </div>
        </div>
      </div>
    </figure>
  )
}
