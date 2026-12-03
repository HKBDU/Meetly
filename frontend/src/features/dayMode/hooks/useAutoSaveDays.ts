import { useCallback, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { trackEvent } from '@/lib/analytics'
import { saveAvailability } from '@/shared/api/events'
import { t } from '@/shared/i18n'
import { eventQueryKey, useDebouncedCallback } from '@/shared/hooks'
import { useParticipantStore } from '@/features/participants/store'
import { useDayVoteStore } from '../store'

/** Gộp nhiều lần bấm / kéo liên tiếp thành 1 lần lưu, giống lưới giờ */
const AUTO_SAVE_DEBOUNCE_MS = 600

/**
 * Tự lưu ngày rảnh của event theo ngày sau khi người dùng dừng thao tác.
 * Lần lưu thành công đầu tiên mở popup xin email, giống lưới giờ.
 */
export function useAutoSaveDays(shortCode: string, locked: boolean) {
  const [isSavePending, setIsSavePending] = useState(false)
  const queryClient = useQueryClient()

  const { mutate, isPending } = useMutation({
    // BE từ chối `timeSlots` khác rỗng với event theo ngày
    mutationFn: (availableDays: string[]) => saveAvailability(shortCode, { timeSlots: [], availableDays }),
    onSuccess: () => {
      // Chưa có realtime cho ngày rảnh: tải lại event để heatmap ở Overview có ngày vừa lưu
      void queryClient.invalidateQueries({ queryKey: eventQueryKey(shortCode) })
      const { hasSavedOnce, hasEmailSubscribed, markSavedOnce, openEmailDialog } = useParticipantStore.getState()
      toast.success(t('schedule.saved'), { id: 'auto-save-schedule', duration: 1500 })
      if (!hasSavedOnce) {
        markSavedOnce()
        trackEvent('save_availability', { granularity: 'days' })
        if (!hasEmailSubscribed) openEmailDialog()
      }
    },
    onError: (error) => {
      toast.error(error.message, { id: 'auto-save-schedule' })
    },
  })

  const saveNow = useCallback(() => {
    setIsSavePending(false)
    // Bản nháp nhập từ Google chưa được xác nhận thì không gửi BE; bấm Áp dụng sẽ lưu lại
    if (locked || useDayVoteStore.getState().draftFreeDays) return
    mutate(useDayVoteStore.getState().freeDays)
  }, [locked, mutate])

  const debouncedSaveNow = useDebouncedCallback(saveNow, AUTO_SAVE_DEBOUNCE_MS)

  const triggerAutoSave = useCallback(() => {
    // Sửa trên bản nháp không cần lưu
    if (useDayVoteStore.getState().draftFreeDays) return
    setIsSavePending(true)
    debouncedSaveNow()
  }, [debouncedSaveNow])

  return { triggerAutoSave, isSaving: isSavePending || isPending }
}
