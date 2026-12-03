using Meetly.Repository.Enum;
using Meetly.Service.EventScheduling;

namespace Meetly.Service.Realtime;

/// <summary>
/// Lịch rảnh mới của một người (thay hẳn lịch cũ của người đó). Người mới vào event là một thay đổi
/// với lịch rỗng. `Revision` là revision của lần ghi này, để client bỏ bản đến trễ.
/// </summary>
public sealed record AvailabilityChange(
    string Username,
    long Revision,
    IReadOnlyList<ParticipantTimeSlotResponse> TimeSlots,
    EventGranularity Granularity);

public interface IEventRealtimeNotifier
{
    /// <summary>Đưa thay đổi vào hàng đợi realtime sau khi transaction đã commit.</summary>
    Task NotifyAvailabilityChangedAsync(string shortCode, AvailabilityChange change, CancellationToken cancellationToken);
    Task NotifyEventUpdatedAsync(string shortCode, long revision, CancellationToken cancellationToken);
    Task NotifyEventFinalizedAsync(string shortCode, FinalizeEventResponse response, CancellationToken cancellationToken);
    Task NotifyMeetingUrlUpdatedAsync(string shortCode, MeetingUrlResponse response, CancellationToken cancellationToken);
}
