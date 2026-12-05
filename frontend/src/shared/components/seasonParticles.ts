import type { CSSProperties } from 'react'

/*
 * Hạt rơi dùng chung cho hiệu ứng theo mùa (tuyết Giáng sinh, hoa mai Tết). Lớp ngoài rơi thẳng (`snow-fall`),
 * lớp trong đung đưa ngang theo `--sway` (`snow-sway`); keyframes nằm trong global.css.
 */

/** Số giả ngẫu nhiên cố định theo chỉ số: hạt giống nhau mỗi lần render, không nháy khi re-render */
export function seeded(index: number, salt: number) {
  const x = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453
  return x - Math.floor(x)
}

export type Flake = { left: number; size: number; fall: number; delay: number; sway: number; swayTime: number; opacity: number; blur: number }

export function makeFlakes(count: number, salt: number, size: [number, number], fall: [number, number]): Flake[] {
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

export function flakeStyle(flake: Flake): CSSProperties {
  return {
    left: `${flake.left}%`,
    opacity: flake.opacity,
    animationDuration: `${flake.fall}s`,
    animationDelay: `${flake.delay}s`,
  }
}

export function swayStyle(flake: Flake): CSSProperties {
  return {
    width: flake.size,
    height: flake.size,
    animationDuration: `${flake.swayTime}s, ${flake.fall * 1.5}s`,
    filter: flake.blur ? `blur(${flake.blur}px)` : undefined,
    '--sway': `${flake.sway}px`,
  } as CSSProperties
}
