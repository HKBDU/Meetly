const TONES = ['bg-sky-500', 'bg-violet-500', 'bg-amber-500', 'bg-rose-500', 'bg-indigo-500', 'bg-orange-500', 'bg-teal-500', 'bg-fuchsia-500']

/** Màu nền avatar của một người: mỗi tên luôn ra cùng một màu ở mọi chỗ trong app */
export function avatarTone(name: string) {
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0
  return TONES[Math.abs(hash) % TONES.length]
}
