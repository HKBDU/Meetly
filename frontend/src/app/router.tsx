import { createBrowserRouter } from 'react-router-dom'

import { RootLayout } from '@/app/RootLayout'
import { RouteError } from '@/app/RouteError'
import { PageLoader } from '@/shared/components/MeetlyLoader'
import { HomePage } from '@/features/events/pages/HomePage'

/** Mỗi route tải code riêng: trang chủ không kéo theo SignalR, heatmap, calendar */
export const router = createBrowserRouter([
  {
    // Trang quản trị: khung riêng, không header/footer, theme mùa hay màn bảo trì của trang người dùng
    path: '/admin',
    errorElement: <RouteError />,
    hydrateFallbackElement: <PageLoader />,
    lazy: async () => ({ Component: (await import('@/features/admin/AdminLayout')).AdminLayout }),
    children: [
      { index: true, lazy: async () => ({ Component: (await import('@/features/admin/pages/OverviewPage')).OverviewPage }) },
      { path: 'traffic', lazy: async () => ({ Component: (await import('@/features/admin/pages/TrafficPage')).TrafficPage }) },
      { path: 'ips', lazy: async () => ({ Component: (await import('@/features/admin/pages/IpsPage')).IpsPage }) },
      { path: 'ips/:ip', lazy: async () => ({ Component: (await import('@/features/admin/pages/IpDetailPage')).IpDetailPage }) },
      { path: 'incidents', lazy: async () => ({ Component: (await import('@/features/admin/pages/IncidentsPage')).IncidentsPage }) },
      { path: 'events', lazy: async () => ({ Component: (await import('@/features/admin/pages/EventsPage')).EventsPage }) },
      { path: 'settings', lazy: async () => ({ Component: (await import('@/features/admin/pages/SettingsPage')).SettingsPage }) },
    ],
  },
  {
    element: <RootLayout />,
    errorElement: <RouteError />,
    hydrateFallbackElement: null,
    children: [
      { path: '/', element: <HomePage /> },
      {
        path: '/create',
        lazy: async () => ({ Component: (await import('@/features/events/pages/NewEventPage')).NewEventPage }),
      },
      {
        // Mỗi màn của event có URL riêng nên nút Back và deep link hoạt động
        path: '/e/:shortCode',
        lazy: async () => ({ Component: (await import('@/features/participants/pages/EventLayout')).EventLayout }),
        children: [
          {
            index: true,
            lazy: async () => ({ Component: (await import('@/features/participants/pages/OverviewPage')).OverviewPage }),
          },
          {
            path: 'share',
            lazy: async () => ({ Component: (await import('@/features/participants/pages/SharePage')).SharePage }),
          },
          {
            path: 'me',
            lazy: async () => ({ Component: (await import('@/features/participants/pages/MySchedulePage')).MySchedulePage }),
          },
        ],
      },
      {
        path: '/privacy',
        lazy: async () => ({ Component: (await import('@/features/legal/LegalPage')).PrivacyPage }),
      },
      {
        path: '/terms',
        lazy: async () => ({ Component: (await import('@/features/legal/LegalPage')).TermsPage }),
      },
      {
        path: '*',
        lazy: async () => ({ Component: (await import('@/app/NotFoundPage')).NotFoundPage }),
      },
    ],
  },
])
