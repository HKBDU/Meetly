using Meetly.Repository.Entity;

namespace Meetly.Repository.Availability;

public interface IAvailabilityRepository
{
    Task<Events?> GetEventAsync(string shortCode, CancellationToken cancellationToken);

    Task<EventParticipants?> GetParticipantAsync(
        Guid eventId,
        Guid participantId,
        CancellationToken cancellationToken);

    /// <summary>Thay lịch của participant; trả null nếu event đóng hoặc ngày được chọn không còn hợp lệ.</summary>
    Task<long?> ReplaceAsync(
        Events eventEntity,
        EventParticipants participant,
        IReadOnlyCollection<TimeSlots> timeSlots,
        IReadOnlyCollection<DateOnly>? availableDays,
        string? email,
        CancellationToken cancellationToken);
}
