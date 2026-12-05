import { useEffect, useId, useState, type CSSProperties } from 'react'
import { toast } from 'sonner'

import { cn } from '@/lib/utils'
import { useT, type MessageKey } from '@/shared/i18n'
import { celebrate, onCelebrate } from '@/shared/lib/celebrate'
import { tetCountdownMessage, todayIso } from '@/shared/lib/tet'
import { flakeStyle, makeFlakes, seeded, swayStyle } from './seasonParticles'

/*
 * Trang trí mùa Tết (hoa mai, đèn lồng, lì xì, bánh chưng). Chỉ render khi `useSeason().active === 'tet'`;
 * phần trang trí đều aria-hidden và không bắt chuột. Màu lấy từ token --festive / --festive-gold / --mai-*
 * trong global.css. Tất cả hình vẽ bằng SVG ở đây, không dùng ảnh ngoài.
 */

const BRANCH = '#6b3f22'
const LEAF = '#65a30d'

/** Một bông mai 5 cánh, tâm (x, y), `scale` = 1 thì đường kính ~20 đơn vị; dùng bên trong một <svg> */
function Blossom({ x, y, scale = 1, rotate = 0 }: { x: number; y: number; scale?: number; rotate?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`}>
      {[0, 72, 144, 216, 288].map((angle) => (
        <g key={angle} transform={`rotate(${angle})`}>
          <ellipse cx="0" cy="-5.4" rx="4.4" ry="5.6" fill="var(--mai-petal)" stroke="var(--mai-edge)" strokeWidth="0.5" />
          <ellipse cx="0" cy="-6.2" rx="2.2" ry="3" fill="var(--mai-light)" opacity="0.75" />
        </g>
      ))}
      {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
        <g key={angle} transform={`rotate(${angle})`}>
          <path d="M0 -1.6 V-4.6" stroke="var(--mai-stamen)" strokeWidth="0.45" />
          <circle cx="0" cy="-4.8" r="0.6" fill="var(--mai-stamen)" />
        </g>
      ))}
      <circle r="2" fill="var(--mai-center)" />
    </g>
  )
}

/** Một bông mai đứng riêng (rơi, điểm nhấn cạnh chữ, góc icon) */
export function MaiBlossom({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="-11 -11 22 22" aria-hidden="true" className={className} style={style}>
      <Blossom x={0} y={0} />
    </svg>
  )
}

/** Cành mai nhỏ cài lên logo, góc thẻ, góc lưới; đặt trong khung `relative` */
export function MaiSprig({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 36" aria-hidden="true" className={cn('pointer-events-none', className)}>
      <g fill="none" stroke={BRANCH} strokeLinecap="round">
        <path d="M2 34 C9 28 15 22 23 18 C29 15 36 10 44 4" strokeWidth="2.2" />
        <path d="M20 20 C20 15 22 11 26 8" strokeWidth="1.3" />
        <path d="M33 12 C36 13 39 16 41 21" strokeWidth="1.2" />
      </g>
      <ellipse cx="28" cy="8.5" rx="1.3" ry="2.8" transform="rotate(40 28 8.5)" fill={LEAF} />
      <ellipse cx="38" cy="18" rx="1.2" ry="2.6" transform="rotate(-35 38 18)" fill={LEAF} />
      <circle cx="13" cy="26" r="1.4" fill="var(--mai-edge)" />
      <circle cx="26.5" cy="7" r="1.5" fill="var(--mai-edge)" />
      <Blossom x={23} y={17} scale={0.62} rotate={12} />
      <Blossom x={43} y={5} scale={0.5} rotate={-20} />
      <Blossom x={41} y={22} scale={0.42} rotate={30} />
    </svg>
  )
}

/** Đèn lồng đỏ có chóp vàng và tua rua; cao gấp ~1.8 lần rộng */
function Lantern({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 22 40" className={className} style={style}>
      <path d="M11 0 V4.5" stroke="var(--festive-gold)" strokeWidth="1" />
      <rect x="6" y="4" width="10" height="3.2" rx="1" fill="var(--festive-gold)" />
      <path d="M11 7 C2.5 7 0.6 12.5 0.6 16.5 C0.6 20.5 2.5 26 11 26 C19.5 26 21.4 20.5 21.4 16.5 C21.4 12.5 19.5 7 11 7 Z" fill="var(--lantern)" />
      <path d="M11 7 C5.5 9 5.5 24 11 26 M11 7 C16.5 9 16.5 24 11 26 M11 7 V26" fill="none" stroke="var(--lantern-rib)" strokeWidth="0.8" />
      <ellipse cx="5.6" cy="13.5" rx="1.5" ry="3.4" fill="#fff" opacity="0.35" />
      <rect x="6" y="25.4" width="10" height="2.6" rx="1" fill="var(--festive-gold)" />
      <g stroke="var(--festive-gold)" strokeWidth="0.9" strokeLinecap="round">
        <path d="M11 28 V31" />
        <path d="M11 31 L8.6 39 M11 31 L10.2 39.5 M11 31 L11.8 39.5 M11 31 L13.4 39" />
      </g>
    </svg>
  )
}

/**
 * Dây đèn lồng treo dưới header, cùng nhịp với dây đèn Giáng sinh: đoạn chẵn treo một đèn lồng đung đưa,
 * đoạn lẻ cài một bông mai lên chỗ dây võng.
 */
export function TetLanterns() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-full flex h-16 overflow-hidden">
      {Array.from({ length: 24 }, (_, index) => (
        <span key={index} className="relative h-16 w-[7.5rem] shrink-0">
          <svg viewBox="0 0 120 30" className="absolute inset-x-0 top-0 h-[30px] w-full overflow-visible">
            <path d="M0 3 C28 3 36 21 60 21 C84 21 92 3 120 3" fill="none" stroke="var(--festive-wire)" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          {index % 2 === 0 ? (
            <span
              className="tet-swing absolute top-[19px] left-1/2 -ml-[11px] origin-top"
              style={{ animationDelay: `${-(index % 6) * 0.45}s` }}
            >
              <span className="tet-glow absolute top-[8px] left-1/2 size-9 -translate-x-1/2 rounded-full" />
              <Lantern className="relative block h-10 w-[22px]" />
            </span>
          ) : (
            <MaiBlossom className="absolute top-[13px] left-1/2 size-4 -translate-x-1/2" style={{ rotate: `${index * 23}deg` }} />
          )}
        </span>
      ))}
    </div>
  )
}

/** Một cánh mai rời */
function Petal({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="-5 -7 10 14" className={className} style={style}>
      <path d="M0 -6.5 C4.6 -5 4.6 3 0 6.5 C-4.6 3 -4.6 -5 0 -6.5 Z" fill="var(--mai-petal)" stroke="var(--mai-edge)" strokeWidth="0.5" />
      <ellipse cx="0" cy="-1.5" rx="1.6" ry="3" fill="var(--mai-light)" opacity="0.7" />
    </svg>
  )
}

// Cánh rời rơi dày làm nền, vài bông nguyên rơi chậm làm điểm nhấn (thưa hơn tuyết)
const PETALS = makeFlakes(28, 110, [8, 14], [10, 22])
const BLOOMS = makeFlakes(9, 140, [16, 26], [15, 25])

/** Hoa mai rơi phủ cả màn hình, nằm sau nội dung; tắt hẳn khi người dùng bật "giảm chuyển động" */
export function MaiPetalfall() {
  return (
    <div aria-hidden="true" className="petalfall pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="mai-petals">
        {PETALS.map((flake, index) => (
          <span key={index} className="snow-fall" style={flakeStyle(flake)}>
            <Petal className="snow-sway mai-tumble block" style={swayStyle(flake)} />
          </span>
        ))}
      </div>
      <div className="mai-blooms">
        {BLOOMS.map((flake, index) => (
          <span key={index} className="snow-fall" style={flakeStyle(flake)}>
            <MaiBlossom className="snow-sway mai-tumble block drop-shadow-[0_1px_2px_rgb(180_83_9/0.35)]" style={swayStyle(flake)} />
          </span>
        ))}
      </div>
    </div>
  )
}

const CONFETTI_COLORS = ['var(--festive)', 'var(--festive-gold)', 'var(--lantern)', 'var(--mai-petal)']
const BURST_CONFETTI = Array.from({ length: 44 }, (_, index) => ({
  left: seeded(index, 171) * 100,
  size: 6 + seeded(index, 172) * 6,
  fall: 1.9 + seeded(index, 173) * 1.5,
  delay: seeded(index, 174) * 0.9,
  sway: 12 + seeded(index, 175) * 30,
  color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
}))
const BURST_BLOOMS = Array.from({ length: 10 }, (_, index) => ({
  left: 4 + seeded(index, 181) * 92,
  size: 18 + seeded(index, 182) * 12,
  fall: 2.4 + seeded(index, 183) * 1.2,
  delay: seeded(index, 184) * 0.7,
  sway: 14 + seeded(index, 185) * 20,
}))
const BURST_MS = 4400

/** Pháo giấy đỏ vàng và hoa mai rơi một lần (gọi bằng `celebrate`), mount ở layout gốc khi theme Tết bật */
export function TetBurst() {
  const [run, setRun] = useState(0)

  useEffect(() => {
    // Đang rơi thì bỏ qua lần gọi trùng (VD người chốt vừa nhận phản hồi API vừa nhận tin realtime)
    return onCelebrate(() => setRun((current) => current || Date.now()))
  }, [])

  useEffect(() => {
    if (!run) return
    const timer = window.setTimeout(() => setRun(0), BURST_MS)
    return () => window.clearTimeout(timer)
  }, [run])

  if (!run) return null
  return (
    <div key={run} aria-hidden="true" className="tet-burst pointer-events-none fixed inset-0 z-[60] overflow-hidden">
      {BURST_CONFETTI.map((piece, index) => (
        <span
          key={`c${index}`}
          className="snow-burst-fall"
          style={{ left: `${piece.left}%`, animationDuration: `${piece.fall}s`, animationDelay: `${piece.delay}s` }}
        >
          <span
            className="snow-sway tet-confetti block rounded-[1px]"
            style={{
              width: piece.size,
              height: piece.size * 0.45,
              background: piece.color,
              animationDuration: '1.4s, 0.9s',
              '--sway': `${piece.sway}px`,
            } as CSSProperties}
          />
        </span>
      ))}
      {BURST_BLOOMS.map((bloom, index) => (
        <span
          key={`b${index}`}
          className="snow-burst-fall"
          style={{ left: `${bloom.left}%`, animationDuration: `${bloom.fall}s`, animationDelay: `${bloom.delay}s` }}
        >
          <MaiBlossom
            className="snow-sway mai-tumble block"
            style={{ width: bloom.size, height: bloom.size, animationDuration: '2s, 4s', '--sway': `${bloom.sway}px` } as CSSProperties}
          />
        </span>
      ))}
    </div>
  )
}

/** Chậu mai đứng trên mép thẻ demo ở trang chủ, có treo hai bao lì xì */
export function MaiPot({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 90 100" aria-hidden="true" className={cn('tet-sway pointer-events-none absolute drop-shadow-[0_8px_10px_rgb(0_0_0/0.2)]', className)}>
      <g fill="none" stroke={BRANCH} strokeLinecap="round">
        <path d="M45 72 C44 60 40 52 34 44 C28 36 22 30 13 26" strokeWidth="3" />
        <path d="M45 72 C47 58 52 48 60 40 C66 34 72 30 81 28" strokeWidth="3" />
        <path d="M41 54 C42 42 44 30 46 15" strokeWidth="2.2" />
        <path d="M53 48 C58 40 60 31 58 19" strokeWidth="1.8" />
        <path d="M31 41 C27 35 25 28 26 19" strokeWidth="1.6" />
        <path d="M66 35 C69 41 70 46 69 52" strokeWidth="1.3" />
      </g>
      <ellipse cx="36" cy="30" rx="1.4" ry="3" transform="rotate(-30 36 30)" fill={LEAF} />
      <ellipse cx="62" cy="27" rx="1.4" ry="3" transform="rotate(35 62 27)" fill={LEAF} />
      <ellipse cx="20" cy="31" rx="1.3" ry="2.8" transform="rotate(60 20 31)" fill={LEAF} />
      {/* Bao lì xì treo trên cành */}
      <g>
        <path d="M33 45 V49" stroke="var(--festive-gold)" strokeWidth="0.7" />
        <rect x="29.5" y="49" width="7" height="10" rx="1" fill="var(--lantern)" />
        <circle cx="33" cy="54" r="1.6" fill="var(--festive-gold)" />
      </g>
      <g>
        <path d="M68 50 V53" stroke="var(--festive-gold)" strokeWidth="0.7" />
        <rect x="64.5" y="53" width="7" height="10" rx="1" fill="var(--lantern)" />
        <circle cx="68" cy="58" r="1.6" fill="var(--festive-gold)" />
      </g>
      <Blossom x={13} y={26} scale={0.62} rotate={10} />
      <Blossom x={22} y={33} scale={0.5} rotate={40} />
      <Blossom x={26} y={19} scale={0.58} rotate={-15} />
      <Blossom x={34} y={40} scale={0.5} rotate={25} />
      <Blossom x={46} y={15} scale={0.7} rotate={5} />
      <Blossom x={43} y={29} scale={0.55} rotate={50} />
      <Blossom x={58} y={19} scale={0.62} rotate={-30} />
      <Blossom x={58} y={35} scale={0.5} rotate={15} />
      <Blossom x={71} y={31} scale={0.55} rotate={60} />
      <Blossom x={81} y={28} scale={0.6} rotate={-5} />
      <Blossom x={51} y={44} scale={0.45} rotate={35} />
      <circle cx="69" cy="52" r="1.5" fill="var(--mai-edge)" />
      <circle cx="40" cy="22" r="1.4" fill="var(--mai-edge)" />
      {/* Chậu */}
      <path d="M22 74 H68 L63 98 H27 Z" fill="var(--lantern)" />
      <rect x="26" y="83" width="38" height="3" fill="var(--festive-gold)" opacity="0.75" />
      <rect x="18" y="69" width="54" height="7" rx="2" fill="var(--festive-gold)" />
    </svg>
  )
}

/**
 * Chiếu hoa (chiếu cói) trải dọc mép trên của một khung: mặt chiếu nằm trên mép, phần trước rủ xuống như khăn
 * trải bàn, có các dải hoa văn đỏ xanh. Hoa văn vẽ bằng pattern lặp nên chiếu dài theo khung mà không bị méo.
 * Đặt trong khung `relative`, dưới chậu mai và bánh chưng; cao 30px, mép khung nằm ở y = 9.
 */
export function ChieuMat({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg aria-hidden="true" className={cn('pointer-events-none absolute h-[30px] drop-shadow-[0_3px_4px_rgb(0_0_0/0.18)]', className)}>
      <defs>
        <pattern id={`${id}-weave`} width="3" height="4" patternUnits="userSpaceOnUse">
          <path d="M1.5 0 V4" stroke="#b98a45" strokeWidth="0.6" opacity="0.55" />
        </pattern>
        <pattern id={`${id}-flower`} x="2" y="15" width="9" height="7" patternUnits="userSpaceOnUse">
          <path d="M1.5 3.5 L4.5 1 L7.5 3.5 L4.5 6 Z" fill="var(--lantern)" />
        </pattern>
      </defs>
      {/* Mặt chiếu nằm trên mép khung */}
      <rect y="2" width="100%" height="7" fill="#f0d9a0" />
      <rect y="1.4" width="100%" height="1.2" fill="#8a5a2b" />
      <rect y="5" width="100%" height="1.1" fill="var(--lantern)" opacity="0.8" />
      {/* Phần rủ xuống mặt trước */}
      <rect y="9" width="100%" height="19" fill="#e4c17c" />
      <rect y="9" width="100%" height="19" fill={`url(#${id}-weave)`} />
      <rect y="11.4" width="100%" height="2.2" fill="var(--lantern)" />
      <rect y="14.3" width="100%" height="0.8" fill="#2f7d3a" />
      <rect y="15" width="100%" height="7" fill={`url(#${id}-flower)`} />
      <rect y="22" width="100%" height="0.8" fill="#2f7d3a" />
      <rect y="23.4" width="100%" height="2.2" fill="var(--lantern)" />
      <rect y="27" width="100%" height="1.2" fill="#a8783a" />
      <rect y="9" width="100%" height="0.8" fill="#fff3d0" opacity="0.8" />
      {/* Viền bọc hai đầu chiếu */}
      <rect y="1.4" width="2" height="26.8" fill="#8a5a2b" />
      <rect x="100%" y="1.4" width="2" height="26.8" fill="#8a5a2b" transform="translate(-2 0)" />
    </svg>
  )
}

/** Bánh chưng buộc lạt, nhìn chéo thấy mặt trước, mặt trên và mặt bên */
export function BanhChung({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 50" aria-hidden="true" className={cn('tet-sway pointer-events-none absolute drop-shadow-[0_6px_8px_rgb(0_0_0/0.22)]', className)}>
      <path d="M4 10 L12 3 H58 L50 10 Z" fill="#4f9a47" />
      <path d="M50 10 L58 3 V41 L50 48 Z" fill="#2e6b2b" />
      <rect x="4" y="10" width="46" height="38" rx="2" fill="#3f8239" />
      <path d="M8 14 H46 V44 H8 Z" fill="none" stroke="#2e6b2b" strokeWidth="0.8" opacity="0.7" />
      <g stroke="#ecdcaa" strokeWidth="2.2" strokeLinecap="round">
        <path d="M19 10 V48 M35 10 V48" />
        <path d="M4 23 H50 M4 35 H50" />
        <path d="M19 10 L27 3 M35 10 L43 3" />
        <path d="M50 23 L58 16 M50 35 L58 28" />
      </g>
    </svg>
  )
}

/** Bao lì xì nhỏ làm icon cho nút trên header */
function EnvelopeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <rect x="5" y="2" width="14" height="20" rx="2.5" fill="var(--lantern)" />
      <path d="M5 6 Q12 12 19 6" fill="none" stroke="var(--festive-gold)" strokeWidth="1.3" />
      <circle cx="12" cy="13.5" r="3" fill="var(--festive-gold)" />
      <circle cx="12" cy="13.5" r="1.1" fill="var(--lantern)" />
    </svg>
  )
}

const WISHES: MessageKey[] = ['tet.wish1', 'tet.wish2', 'tet.wish3', 'tet.wish4', 'tet.wish5', 'tet.wish6', 'tet.wish7', 'tet.wish8']

/** Nút "Nhận lì xì" trên header: mỗi lần bấm mở một lời chúc ngẫu nhiên (không trùng lần trước) kèm pháo giấy */
export function LuckyEnvelopeButton({ className }: { className?: string }) {
  const t = useT()
  const [last, setLast] = useState(-1)

  function open() {
    let next = Math.floor(Math.random() * WISHES.length)
    if (next === last) next = (next + 1) % WISHES.length
    setLast(next)
    toast(t('tet.luckyTitle'), { description: t(WISHES[next]) })
    celebrate()
  }

  return (
    <button
      type="button"
      onClick={open}
      aria-label={t('tet.luckyOpen')}
      title={t('tet.luckyOpen')}
      className={cn(
        'tet-envelope grid size-8 place-items-center rounded-full transition-colors hover:bg-festive-soft focus-visible:outline-2 focus-visible:outline-ring',
        className,
      )}
    >
      <EnvelopeIcon className="size-5" />
    </button>
  )
}

/** Nhãn đếm ngược tới Tết ở đầu trang chủ */
export function TetCountdown({ className }: { className?: string }) {
  const t = useT()
  const [today, setToday] = useState(todayIso)

  // Trang để mở qua nửa đêm thì cập nhật số ngày
  useEffect(() => {
    const now = new Date()
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime()
    const timer = window.setTimeout(() => setToday(todayIso()), midnight + 1000)
    return () => window.clearTimeout(timer)
  }, [today])

  const { key, count } = tetCountdownMessage(today)
  return (
    <p
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-festive/25 bg-festive-soft px-3 py-1 text-xs font-medium text-festive',
        className,
      )}
    >
      <MaiBlossom className="size-4 shrink-0" />
      {t(key, count === undefined ? undefined : { count })}
    </p>
  )
}
