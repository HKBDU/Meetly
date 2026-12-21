import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

/**
 * Phiên đăng nhập trang quản trị. Lưu ở sessionStorage: đóng tab là phải đăng nhập lại,
 * và token admin không nằm chung chỗ với phiên của người tham gia event.
 */
interface AdminSessionState {
  token: string | null
  expiresAt: string | null
  signIn: (token: string, expiresAt: string) => void
  signOut: () => void
}

export const useAdminSession = create<AdminSessionState>()(
  persist(
    (set) => ({
      token: null,
      expiresAt: null,
      signIn: (token, expiresAt) => set({ token, expiresAt }),
      signOut: () => set({ token: null, expiresAt: null }),
    }),
    {
      name: 'meetly-admin-session',
      version: 1,
      storage: createJSONStorage(() => sessionStorage),
    },
  ),
)

/** Token còn hạn (trừ hao 30 giây) thì coi như đã đăng nhập */
export function isSessionValid(token: string | null, expiresAt: string | null, now = Date.now()): boolean {
  if (!token || !expiresAt) return false
  const expires = Date.parse(expiresAt)
  return Number.isFinite(expires) && expires - 30_000 > now
}
