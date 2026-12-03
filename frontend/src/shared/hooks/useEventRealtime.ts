import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { celebrateWithSnow } from '@/shared/lib/celebrate'
import { t } from '@/shared/i18n'
import { onEventHubResync } from '@/lib/signalr'
import { useEventHubConnection } from '@/shared/hooks/useEventHubConnection'
import { eventQueryKey, patchEventCache } from '@/shared/hooks/useEventQuery'
import {
  applyAvailabilityChanges,
  freshChanges,
  type AvailabilityChangedPayload,
} from '@/shared/lib/availabilityChanges'
import { diffActivity, useEventActivity } from '@/shared/lib/eventActivity'
import type {
  DayHeatmapCell,
  DayOfWeek,
  EventDetail,
  EventType,
  HeatmapCellData,
  Participant,
} from '@/shared/types'

interface RealtimePayload {
  shortCode: string
  revision: number
}

/**
 * Gửi cả lưới. Event theo giờ giờ dùng `AvailabilityChanged` (giữ lại để không hỏng trong lúc deploy);
 * event theo ngày vẫn dùng bản tin này, kèm `dayHeatmap`.
 */
export interface HeatmapUpdatedPayload extends RealtimePayload {
  heatmapGrid: HeatmapCellData[]
  /** Có khi BE gộp broadcast; đổi khi có người mới tham gia */
  participants?: Participant[]
  /** Event theo ngày: cả heatmap ngày sau lần lưu mới nhất */
  dayHeatmap?: DayHeatmapCell[]
}

export interface EventUpdatedPayload extends RealtimePayload {
  title: string
  eventType: EventType
  availableDates: string[]
  availableWeekdays: DayOfWeek[]
  dailyStartTime: string
  dailyEndTime: string
  heatmapGrid?: HeatmapCellData[]
}

export interface EventFinalizedPayload extends RealtimePayload, Pick<EventDetail, 'finalSlots' | 'finalSchedule'> {
  status: 2
  meetingUrl?: string | null
}

export interface MeetingUrlUpdatedPayload extends RealtimePayload {
  meetingUrl: string | null
}

/** Chỉ nhận payload của đúng event và mới hơn bản đang có (bỏ bản đến trễ/đến lặp) */
export function shouldApplyRealtimePayload(
  currentRevision: number,
  shortCode: string,
  payload: RealtimePayload,
): boolean {
  return (
    payload.shortCode.toUpperCase() === shortCode.toUpperCase() &&
    Number.isFinite(payload.revision) &&
    payload.revision > currentRevision
  )
}

/**
 * Lắng nghe SignalR của event và ghi thẳng vào cache `useEventQuery`, nên mọi
 * màn đang mở (overview, lịch cá nhân) cùng thấy dữ liệu mới. Gọi 1 lần ở layout của event.
 */
export function useEventRealtime(shortCode: string, accessToken: string | undefined) {
  const queryClient = useQueryClient()
  const connection = useEventHubConnection(shortCode, accessToken)

  useEffect(() => {
    if (!connection) return

    function apply(payload: RealtimePayload, update: (event: EventDetail) => EventDetail) {
      const current = queryClient.getQueryData<EventDetail>(eventQueryKey(shortCode))
      if (!current || !shouldApplyRealtimePayload(current.revision, shortCode, payload)) return false
      patchEventCache(queryClient, shortCode, (event) => ({ ...update(event), revision: payload.revision }))
      // Một payload khác có thể đến trước MeetingUrlUpdated; GET khôi phục các trường đã lỡ.
      if (payload.revision > current.revision + 1) {
        void queryClient.invalidateQueries({ queryKey: eventQueryKey(shortCode) })
      }
      return true
    }

    const onHeatmapUpdated = (payload: HeatmapUpdatedPayload) => {
      // Chụp lưới trước khi ghi đè để biết ai vừa đổi lịch (hiện "Minh vừa cập nhật" trên trang)
      const before = queryClient.getQueryData<EventDetail>(eventQueryKey(shortCode))
      const applied = apply(payload, (event) => ({
        ...event,
        heatmapGrid: payload.heatmapGrid,
        participants: payload.participants ?? event.participants,
        dayHeatmap: payload.dayHeatmap ?? event.dayHeatmap,
        // Cả lưới mới: lưới lại khớp hẳn với server ở revision này
        snapshotRevision: undefined,
        liveRevisions: undefined,
      }))
      if (applied && before) {
        const activity = diffActivity(before, payload)
        if (activity.length > 0) useEventActivity.getState().push(shortCode, activity)
      }
    }

    const onEventUpdated = (payload: EventUpdatedPayload) => {
      const applied = apply(payload, (event) => ({
        ...event,
        title: payload.title,
        eventType: payload.eventType,
        availableDates: payload.availableDates,
        availableWeekdays: payload.availableWeekdays,
        dailyStartTime: payload.dailyStartTime,
        dailyEndTime: payload.dailyEndTime,
        heatmapGrid: payload.heatmapGrid ?? event.heatmapGrid,
        ...(payload.heatmapGrid && { snapshotRevision: undefined, liveRevisions: undefined }),
      }))
      // Payload cũ không kèm lưới: tải lại để lưới khớp khung giờ mới
      if (applied && !payload.heatmapGrid) {
        void queryClient.invalidateQueries({ queryKey: eventQueryKey(shortCode) })
      }
    }

    // Chỉ có lịch của những người vừa lưu: thay lịch của họ trên lưới đang có, không tải lại cả lưới
    const onAvailabilityChanged = (payload: AvailabilityChangedPayload) => {
      const current = queryClient.getQueryData<EventDetail>(eventQueryKey(shortCode))
      if (!current || payload.shortCode.toUpperCase() !== shortCode.toUpperCase()) return
      const changes = freshChanges(current, payload.changes)
      if (changes.length === 0) return

      const known = new Set(current.participants.map((person) => person.username))
      patchEventCache(queryClient, shortCode, (event) => ({
        ...event,
        heatmapGrid: applyAvailabilityChanges(event.heatmapGrid, changes, event.dailyEndTime),
        participants: [
          ...event.participants,
          ...changes.filter((change) => !known.has(change.username)).map((change) => ({ username: change.username })),
        ],
        revision: Math.max(event.revision, payload.revision),
        snapshotRevision: event.snapshotRevision ?? event.revision,
        liveRevisions: {
          ...event.liveRevisions,
          ...Object.fromEntries(changes.map((change) => [change.username, change.revision])),
        },
      }))
      useEventActivity.getState().push(
        shortCode,
        changes.map((change) => ({ name: change.username, kind: known.has(change.username) ? 'updated' : 'joined' })),
      )
    }

    const onEventFinalized = (payload: EventFinalizedPayload) => {
      const applied = apply(payload, (event) => ({
        ...event,
        status: payload.status,
        finalSlots: payload.finalSlots,
        finalSchedule: payload.finalSchedule,
        meetingUrl: payload.meetingUrl === undefined ? event.meetingUrl : payload.meetingUrl,
      }))
      if (applied) {
        toast.info(t('realtime.finalized'), {
          description: t('realtime.finalizedDesc'),
          duration: 6000,
        })
        // Cả nhóm cùng thấy tuyết rơi khi lịch được chốt (chỉ khi theme Giáng sinh bật)
        celebrateWithSnow()
      }
    }

    const onMeetingUrlUpdated = (payload: MeetingUrlUpdatedPayload) => {
      apply(payload, (event) => ({ ...event, meetingUrl: payload.meetingUrl }))
    }

    connection.on('AvailabilityChanged', onAvailabilityChanged)
    connection.on('HeatmapUpdated', onHeatmapUpdated)
    connection.on('EventUpdated', onEventUpdated)
    connection.on('EventFinalized', onEventFinalized)
    connection.on('MeetingUrlUpdated', onMeetingUrlUpdated)
    // Vừa nối lại sau khi rớt: các bản tin trong lúc mất kết nối đã mất, tải lại event cho khớp
    const offResync = onEventHubResync(shortCode, () => {
      void queryClient.invalidateQueries({ queryKey: eventQueryKey(shortCode) })
    })
    return () => {
      offResync()
      connection.off('AvailabilityChanged', onAvailabilityChanged)
      connection.off('HeatmapUpdated', onHeatmapUpdated)
      connection.off('EventUpdated', onEventUpdated)
      connection.off('EventFinalized', onEventFinalized)
      connection.off('MeetingUrlUpdated', onMeetingUrlUpdated)
    }
  }, [connection, queryClient, shortCode])
}
