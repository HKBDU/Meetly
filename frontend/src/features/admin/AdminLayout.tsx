import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Languages, LogOut, Moon, Sun } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'

import { cn } from '@/lib/utils'
import { Button } from '@/shared/components/ui'
import { useLocale, useT, type MessageKey } from '@/shared/i18n'
import { useTheme } from '@/shared/lib/theme'
import { adminKeys, adminRequests } from './api'
import { LIVE_REFRESH_MS } from './hooks'
import { AdminLogin } from './pages/AdminLogin'
import { isSessionValid, useAdminSession } from './store'

const NAV: { to: string; label: MessageKey; end?: boolean }[] = [
  { to: '/admin', label: 'admin.nav.overview', end: true },
  { to: '/admin/traffic', label: 'admin.nav.traffic' },
  { to: '/admin/ips', label: 'admin.nav.ips' },
  { to: '/admin/incidents', label: 'admin.nav.incidents' },
  { to: '/admin/events', label: 'admin.nav.events' },
  { to: '/admin/settings', label: 'admin.nav.settings' },
]

/** Không cho máy tìm kiếm lập chỉ mục trang quản trị */
function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow'
    document.head.appendChild(meta)
    const title = document.title
    document.title = 'Meetly Admin'
    return () => {
      meta.remove()
      document.title = title
    }
  }, [])
}

export function AdminLayout() {
  useNoIndex()
  const token = useAdminSession((s) => s.token)
  const expiresAt = useAdminSession((s) => s.expiresAt)
  const signOut = useAdminSession((s) => s.signOut)
  const signedIn = isSessionValid(token, expiresAt)

  // Hết hạn token thì đăng xuất đúng lúc, không chờ request kế tiếp báo 401
  useEffect(() => {
    if (!signedIn || !expiresAt) return
    const timer = window.setTimeout(signOut, Math.max(Date.parse(expiresAt) - Date.now() - 30_000, 0))
    return () => window.clearTimeout(timer)
  }, [signedIn, expiresAt, signOut])

  return (
    <div className="app-event-background min-h-dvh">
      {signedIn ? <SignedIn onSignOut={signOut} /> : <AdminLogin />}
    </div>
  )
}

function SignedIn({ onSignOut }: { onSignOut: () => void }) {
  const t = useT()
  const { theme, toggle } = useTheme()
  const { locale, toggle: toggleLocale } = useLocale()
  // Số sự cố chưa xử lý hiện cạnh tab Sự cố
  const open = useQuery({
    queryKey: adminKeys.incidents(true),
    queryFn: () => adminRequests.incidents(true),
    refetchInterval: LIVE_REFRESH_MS,
  })
  const openCount = open.data?.length ?? 0

  return (
    <>
      <header className="surface-glass sticky top-0 z-30 border-b border-border/60">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
            <img src="/meetly-logo.png" alt="" aria-hidden="true" className="h-6 w-7 object-contain" />
            Meetly
            <span className="font-normal text-muted-foreground">{t('admin.title')}</span>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon-sm" onClick={toggleLocale} aria-label={t('admin.switchLanguage')}>
              <Languages aria-hidden="true" />
              <span className="sr-only">{locale}</span>
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={toggle} aria-label={t('admin.switchTheme')}>
              {theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
            </Button>
            <Button variant="ghost" size="sm" onClick={onSignOut}>
              <LogOut aria-hidden="true" />
              <span className="hidden sm:inline">{t('admin.signOut')}</span>
            </Button>
          </div>
        </div>
        <nav aria-label={t('admin.title')} className="mx-auto w-full max-w-6xl overflow-x-auto px-4">
          <ul className="flex gap-1">
            {NAV.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'relative inline-flex h-10 items-center gap-1.5 px-3 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground',
                      'after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full',
                      isActive && 'font-medium text-foreground after:bg-brand',
                    )
                  }
                >
                  {t(item.label)}
                  {item.to === '/admin/incidents' && openCount > 0 && (
                    <span className="rounded-full bg-destructive px-1.5 text-[11px] leading-4 font-semibold text-white tabular-nums">
                      {openCount > 99 ? '99+' : openCount}
                    </span>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </>
  )
}
