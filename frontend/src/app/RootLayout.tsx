import { Outlet, ScrollRestoration, useMatch, useNavigation } from 'react-router-dom'

import { Snowfall, SnowBurst } from '@/shared/components/Christmas'
import { MaiPetalfall, TetBurst } from '@/shared/components/Tet'
import { AppFooter, AppHeader } from '@/shared/layouts'
import { useSeason } from '@/shared/lib/season'
import { useServerStatus } from '@/shared/lib/serverStatus'
import { MaintenancePage } from './MaintenancePage'

/** Khung chung của mọi trang: nền ô vuông, header, nội dung, footer */
export function RootLayout() {
  // Đang tải code của route kế tiếp (các trang được lazy load)
  const navigating = useNavigation().state === 'loading'
  // API lỗi 5xx hoặc mất kết nối: thay nội dung trang bằng màn bảo trì, giữ header/footer
  const serverDown = useServerStatus((state) => state.down)
  // Tuyết / hoa mai rơi khắp web trừ trang sự kiện, để không rối mắt khi kéo chọn giờ trên lưới
  const season = useSeason().active
  const inEvent = useMatch('/e/:shortCode/*')
  const falling = !inEvent
  return (
    // `isolate` tạo stacking context riêng: tuyết (-z-10) nằm trên nền trang nhưng dưới mọi nội dung
    <div className="app-event-background isolate flex flex-col">
      {navigating && (
        <div aria-hidden="true" className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden">
          <div className="meetly-route-progress h-full w-full bg-brand" />
        </div>
      )}
      {season === 'christmas' && falling && <Snowfall />}
      {season === 'christmas' && <SnowBurst />}
      {season === 'tet' && falling && <MaiPetalfall />}
      {season === 'tet' && <TetBurst />}
      <AppHeader />
      {/* `main` cao tối thiểu 1 viewport nên footer chỉ lộ khi cuộn */}
      <main className="min-h-dvh">
        {serverDown ? <MaintenancePage /> : <Outlet />}
      </main>
      <AppFooter />
      {/* Sang trang mới thì về đầu trang (VD bấm link Điều khoản ở footer) */}
      <ScrollRestoration />
    </div>
  )
}
