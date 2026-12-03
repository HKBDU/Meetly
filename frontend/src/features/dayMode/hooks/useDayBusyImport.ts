import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { trackEvent } from '@/lib/analytics'
import { invalidateGoogleToken, preloadGoogleIdentity } from '@/lib/google'
import { t } from '@/shared/i18n'
import type { EventDetail } from '@/shared/types'
import {
  buildFreeBusyWindow,
  FREEBUSY_SCOPE,
  GoogleBusyError,
  queryFreeBusy,
  type GoogleTokenProvider,
} from '@/features/participants/googleFreeBusy'
import { ERROR_MESSAGE, tokenErrorMessage } from '@/features/participants/hooks/useGoogleBusyImport'
import { busyToFreeDays } from '../busyDays'
import { useDayVoteStore } from '../store'

interface UseDayBusyImportOptions {
  event: EventDetail
  locked: boolean
  /** `null` thì chưa cấu hình Google, nút nhập bị ẩn */
  getAccessToken: GoogleTokenProvider | null
}

/**
 * "Nhập từ Google Calendar" cho event theo ngày: xin quyền xem giờ bận, hỏi Google rồi mở bản nháp ngày rảnh.
 * Giống lưới giờ, không gửi gì lên Meetly cho tới khi người dùng bấm Áp dụng.
 */
export function useDayBusyImport({ event, locked, getAccessToken }: UseDayBusyImportOptions) {
  const [isImporting, setIsImporting] = useState(false)
  const latestRef = useRef({ event, locked })
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    latestRef.current = { event, locked }
  }, [event, locked])

  // Rời màn lịch giữa chừng thì bỏ kết quả
  useEffect(() => () => abortRef.current?.abort(), [])

  const importFromGoogle = useCallback(async () => {
    if (!getAccessToken || abortRef.current) return
    const controller = new AbortController()
    abortRef.current = controller
    setIsImporting(true)
    try {
      let accessToken: string
      try {
        accessToken = await getAccessToken(FREEBUSY_SCOPE)
      } catch (error) {
        const message = tokenErrorMessage(error)
        if (message && !controller.signal.aborted) toast.error(t(message))
        return
      }

      // Khung hỏi Google: các ngày của event, nới thêm 1 ngày mỗi bên để khỏi lệch múi giờ
      const range = buildFreeBusyWindow(latestRef.current.event)
      if (!range) return
      const busy = await queryFreeBusy(accessToken, range, controller.signal)

      // Trong lúc chờ Google, event có thể đã bị chốt hoặc đổi ngày
      const { event: current, locked: nowLocked } = latestRef.current
      if (controller.signal.aborted || nowLocked) return
      useDayVoteStore.getState().startDraft(busyToFreeDays({ busy, days: current.availableDates, timeZone: current.timezone }))
      trackEvent('import_google_busy', { granularity: 'days' })
    } catch (error) {
      if (controller.signal.aborted) return
      const kind = error instanceof GoogleBusyError ? error.kind : 'unknown'
      // Token bị Google từ chối (hết hạn, bị thu hồi): bỏ đi để lần bấm sau xin token mới
      if (kind === 'unauthorized') invalidateGoogleToken(FREEBUSY_SCOPE)
      toast.error(t(ERROR_MESSAGE[kind]))
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
        setIsImporting(false)
      }
    }
  }, [getAccessToken])

  /** Gọi khi người dùng sắp bấm (hover/focus) để script Google sẵn sàng, tránh popup bị chặn */
  const prepareImport = useCallback(() => {
    if (getAccessToken) preloadGoogleIdentity()
  }, [getAccessToken])

  return { canImport: getAccessToken !== null, isImporting, importFromGoogle, prepareImport }
}
