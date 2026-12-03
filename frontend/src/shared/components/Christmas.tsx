import { useEffect, useState, type CSSProperties } from 'react'

import { cn } from '@/lib/utils'
import { onCelebrate } from '@/shared/lib/celebrate'

/*
 * Trang trí mùa Giáng sinh. Chỉ render khi `useChristmas().active`; mọi thứ ở đây là trang trí
 * (aria-hidden, không bắt chuột). Màu lấy từ token --festive / --snow-* trong global.css.
 */

/** Mũ Noel đội lệch trên góc phải chữ M của logo; đặt trong một khung `relative` bọc logo */
export function SantaHat({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 32" aria-hidden="true" className={className}>
      <path d="M5 25 C8 10 18 3 30 4 C27 10 27 16 29 22 Z" fill="#d62839" />
      <path d="M16 8 C20 5 25 4 30 4 C28 7 27.5 10 27.6 13 C24 10 20 9 16 8 Z" fill="#b01e2f" />
      <rect x="2" y="21" width="30" height="8" rx="4" fill="#fff" stroke="#e7e5e4" strokeWidth="0.8" />
      <circle cx="32" cy="5" r="4.6" fill="#fff" stroke="#e7e5e4" strokeWidth="0.8" />
    </svg>
  )
}

const BULB_COLORS = ['#ff4d6d', '#ffc94d', '#3ddc84', '#5cc8ff']

/**
 * Dây đèn treo dưới header: mỗi đoạn dây võng xuống một bóng thủy tinh, cách nhau thưa.
 * Bóng nghiêng xen kẽ cho tự nhiên; quầng sáng sau bóng "thở" lệch pha nên trông như đèn chạy đuổi.
 */
export function ChristmasLights() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-full flex h-16 overflow-hidden">
      {Array.from({ length: 24 }, (_, index) => (
        <span key={index} className="relative h-16 w-[7.5rem] shrink-0" style={{ color: BULB_COLORS[index % BULB_COLORS.length] }}>
          <svg viewBox="0 0 120 30" className="absolute inset-x-0 top-0 h-[30px] w-full overflow-visible">
            <path d="M0 3 C28 3 36 21 60 21 C84 21 92 3 120 3" fill="none" stroke="var(--festive-wire)" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          <span
            className="absolute top-[20px] left-1/2 origin-top"
            style={{ transform: `translateX(-50%) rotate(${index % 2 ? 10 : -10}deg)` }}
          >
            <span
              className="xmas-halo absolute top-[-4px] left-1/2 size-8 -translate-x-1/2 rounded-full"
              style={{ animationDelay: `${-(index % 4) * 0.35}s` }}
            />
            <svg viewBox="0 0 12 20" className="xmas-bulb relative block h-5 w-3" style={{ animationDelay: `${-(index % 4) * 0.35}s` }}>
              <rect x="3.5" y="0" width="5" height="5" rx="1" fill="#57534e" />
              <path d="M6 4.5 C1.5 6.5 0.8 11.5 2.2 15 C3.4 18.6 8.6 18.6 9.8 15 C11.2 11.5 10.5 6.5 6 4.5 Z" fill="currentColor" />
              <ellipse cx="4.3" cy="10" rx="1.1" ry="2.4" fill="#fff" opacity="0.65" />
            </svg>
          </span>
        </span>
      ))}
    </div>
  )
}

/** Bông tuyết tinh thể sáu cánh: một cánh vẽ một lần rồi xoay 6 lần */
function SnowflakeSymbol() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true">
      <defs>
        <g id="meetly-snow-arm">
          <path d="M0 -8 V-44 M0 -33 L10 -42 M0 -33 L-10 -42 M0 -21 L7 -28 M0 -21 L-7 -28" />
          <path d="M0 -50 L3.5 -44 L0 -40 L-3.5 -44 Z" fill="currentColor" />
        </g>
        <symbol id="meetly-snowflake" viewBox="-52 -52 104 104">
          <g stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none">
            {[0, 60, 120, 180, 240, 300].map((angle) => (
              <use key={angle} href="#meetly-snow-arm" transform={`rotate(${angle})`} />
            ))}
            <polygon points="0,-9 7.8,-4.5 7.8,4.5 0,9 -7.8,4.5 -7.8,-4.5" />
          </g>
        </symbol>
      </defs>
    </svg>
  )
}

/** Số giả ngẫu nhiên cố định theo chỉ số: tuyết giống nhau mỗi lần render, không nháy khi re-render */
function seeded(index: number, salt: number) {
  const x = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453
  return x - Math.floor(x)
}

type Flake = { left: number; size: number; fall: number; delay: number; sway: number; swayTime: number; opacity: number; blur: number }

function makeFlakes(count: number, salt: number, size: [number, number], fall: [number, number]): Flake[] {
  return Array.from({ length: count }, (_, index) => {
    const depth = seeded(index, salt + 2) // 0 = xa (nhỏ, chậm, mờ), 1 = gần (to, nhanh, rõ)
    return {
      left: seeded(index, salt + 1) * 100,
      size: size[0] + depth * (size[1] - size[0]),
      fall: fall[1] - depth * (fall[1] - fall[0]),
      delay: -seeded(index, salt + 3) * fall[1],
      sway: 12 + seeded(index, salt + 4) * 28,
      swayTime: 3 + seeded(index, salt + 5) * 3,
      opacity: 0.45 + depth * 0.5,
      blur: depth < 0.3 ? 1 : 0,
    }
  })
}

// Hạt tuyết tròn mềm làm nền, vài bông tinh thể lớn rơi chậm làm điểm nhấn
const DOTS = makeFlakes(42, 10, [3, 8], [9, 20])
const CRYSTALS = makeFlakes(9, 40, [16, 30], [16, 26])

function flakeStyle(flake: Flake): CSSProperties {
  return {
    left: `${flake.left}%`,
    opacity: flake.opacity,
    animationDuration: `${flake.fall}s`,
    animationDelay: `${flake.delay}s`,
  }
}

function swayStyle(flake: Flake): CSSProperties {
  return {
    width: flake.size,
    height: flake.size,
    animationDuration: `${flake.swayTime}s, ${flake.fall * 1.5}s`,
    filter: flake.blur ? `blur(${flake.blur}px)` : undefined,
    '--sway': `${flake.sway}px`,
  } as CSSProperties
}

/**
 * Tuyết rơi phủ cả màn hình, nằm sau nội dung (sau card, chữ, header). Mỗi bông có lớp ngoài rơi thẳng và lớp trong đung đưa
 * qua lại (bông tinh thể thì xoay chậm). Tắt hẳn khi người dùng bật "giảm chuyển động".
 */
export function Snowfall() {
  return (
    <div aria-hidden="true" className="snowfall pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <SnowflakeSymbol />
      {DOTS.map((flake, index) => (
        <span key={`d${index}`} className="snow-fall snow-dot-wrap" style={flakeStyle(flake)}>
          <span className="snow-sway snow-dot" style={swayStyle(flake)} />
        </span>
      ))}
      {CRYSTALS.map((flake, index) => (
        <span key={`c${index}`} className="snow-fall snow-crystal-wrap" style={flakeStyle(flake)}>
          <svg className="snow-sway snow-crystal" style={swayStyle(flake)}>
            <use href="#meetly-snowflake" />
          </svg>
        </span>
      ))}
    </div>
  )
}

const SNOW_CAP =
  'M2 22 C2 12 14 8 28 9 C44 2 70 4 86 10 C110 3 140 4 160 10 C190 1 230 2 256 9 C286 3 320 4 344 10 ' +
  'C374 2 410 3 436 9 C462 4 494 4 514 10 C540 2 576 3 600 9 C622 5 650 6 660 11 C670 13 671 18 670 22 ' +
  'C660 25 646 22 636 24 C628 26 626 34 620 34 C614 34 613 26 604 25 C560 22 520 26 480 24 ' +
  'C470 24 468 31 462 31 C456 31 456 24 446 24 C380 22 320 26 260 24 C252 24 250 36 243 36 ' +
  'C236 36 236 25 226 24 C170 22 120 26 70 24 C62 24 60 30 55 30 C50 30 50 24 42 24 C24 23 8 26 2 22 Z'

/**
 * Lớp tuyết đọng trên mép trên của một khung: đặt trong khung `relative`, phủ nhô ra hai góc,
 * có vài giọt tuyết rủ xuống. Mép thẻ nằm ở y = 14 trong hình (cao 40px).
 */
export function SnowCap({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 672 40"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={cn('pointer-events-none absolute -top-[14px] -left-1 h-10 w-[calc(100%+0.5rem)]', className)}
    >
      <path d={SNOW_CAP} transform="translate(0 2.5)" fill="var(--snow-cap-shade)" />
      <path d={SNOW_CAP} fill="var(--snow-cap)" />
      <path d="M40 8 C60 4 76 6 84 9 M180 6 C200 3 230 4 246 8 M380 5 C400 3 420 4 430 7 M540 5 C560 3 584 4 596 8" fill="none" stroke="#fff" strokeOpacity="0.9" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

/**
 * Mô hình 3D nhỏ (cây thông, người tuyết) đứng trên lớp tuyết đọng của một khung; đặt trong khung
 * `relative` cùng SnowCap, chỉnh vị trí ngang và độ cao bằng `className`.
 * Ảnh từ Microsoft Fluent Emoji (MIT, xem public/christmas/LICENSE-fluent-emoji.txt).
 */
export function CapFigure({ src, className }: { src: string; className?: string }) {
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      width={256}
      height={256}
      className={`xmas-sway pointer-events-none absolute drop-shadow-[0_8px_10px_rgb(0_0_0/0.2)] ${className ?? ''}`}
    />
  )
}


const BURST_DOTS = Array.from({ length: 34 }, (_, index) => ({
  left: seeded(index, 71) * 100,
  size: 4 + seeded(index, 72) * 8,
  fall: 1.8 + seeded(index, 73) * 1.4,
  delay: seeded(index, 74) * 0.9,
  sway: 10 + seeded(index, 75) * 24,
}))
const BURST_CRYSTALS = Array.from({ length: 10 }, (_, index) => ({
  left: 4 + seeded(index, 81) * 92,
  size: 16 + seeded(index, 82) * 14,
  fall: 2.4 + seeded(index, 83) * 1.2,
  delay: seeded(index, 84) * 0.7,
  sway: 14 + seeded(index, 85) * 20,
}))
const BURST_MS = 4200

/** Lớp tuyết một lần (gọi bằng `celebrateWithSnow`), mount ở layout gốc khi theme Giáng sinh bật; tự gỡ sau vài giây */
export function SnowBurst() {
  const [run, setRun] = useState(0)

  useEffect(() => {
    // Đang rơi thì bỏ qua lần gọi trùng (người chốt vừa nhận phản hồi API vừa nhận tin realtime)
    return onCelebrate(() => setRun((current) => current || Date.now()))
  }, [])

  useEffect(() => {
    if (!run) return
    const timer = window.setTimeout(() => setRun(0), BURST_MS)
    return () => window.clearTimeout(timer)
  }, [run])

  if (!run) return null
  return (
    <div key={run} aria-hidden="true" className="snow-burst pointer-events-none fixed inset-0 z-[60] overflow-hidden">
      <SnowflakeSymbol />
      {BURST_DOTS.map((flake, index) => (
        <span
          key={`d${index}`}
          className="snow-burst-fall"
          style={{ left: `${flake.left}%`, animationDuration: `${flake.fall}s`, animationDelay: `${flake.delay}s` }}
        >
          <span
            className="snow-sway snow-dot"
            style={{ width: flake.size, height: flake.size, animationDuration: '1.6s', '--sway': `${flake.sway}px` } as CSSProperties}
          />
        </span>
      ))}
      {BURST_CRYSTALS.map((flake, index) => (
        <span
          key={`c${index}`}
          className="snow-burst-fall"
          style={{ left: `${flake.left}%`, animationDuration: `${flake.fall}s`, animationDelay: `${flake.delay}s` }}
        >
          <svg
            className="snow-sway snow-crystal"
            style={{ width: flake.size, height: flake.size, animationDuration: '2s, 4s', '--sway': `${flake.sway}px` } as CSSProperties}
          >
            <use href="#meetly-snowflake" />
          </svg>
        </span>
      ))}
    </div>
  )
}
