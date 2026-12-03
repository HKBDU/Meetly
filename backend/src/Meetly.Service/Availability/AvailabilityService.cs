using System.Net.Mail;
using System.Security.Claims;
using Meetly.Repository.Availability;
using Meetly.Repository.Entity;
using Meetly.Repository.Enum;
using Meetly.Service.Common;
using Meetly.Service.EventScheduling;
using Meetly.Service.Realtime;

namespace Meetly.Service.Availability;

public sealed class AvailabilityService : IAvailabilityService
{
    private readonly IAvailabilityRepository _repository;
    private readonly IEventRealtimeNotifier _notifier;

    public AvailabilityService(IAvailabilityRepository repository, IEventRealtimeNotifier notifier)
    {
        _repository = repository;
        _notifier = notifier;
    }

    public async Task<long> UpdateAsync(
        string shortCode,
        ClaimsPrincipal user,
        SetAvailabilityRequest request,
        CancellationToken cancellationToken)
    {
        var participantClaim = user.FindFirst("participantId")?.Value
            ?? user.FindFirst(ClaimTypes.NameIdentifier)?.Value;

        if (!Guid.TryParse(participantClaim, out var participantId))
            throw new AvailabilityException(401, "Access token không chứa participantId hợp lệ.");

        shortCode = shortCode.Trim().ToUpperInvariant();
        var eventEntity = await _repository.GetEventAsync(shortCode, cancellationToken)
            ?? throw new AvailabilityException(404, "Không tìm thấy sự kiện.");

        var participant = await _repository.GetParticipantAsync(
                eventEntity.Id, participantId, cancellationToken)
            ?? throw new AvailabilityException(404, "Không tìm thấy người tham gia.");

        if (eventEntity.Status != EventStatus.Open)
            throw new AvailabilityException(409, "Sự kiện không còn mở để cập nhật lịch.");

        ValidateEmail(request.Email);

        var isDayEvent = eventEntity.Granularity == EventGranularity.Days;
        if ((isDayEvent && request.TimeSlots.Count > 0) || (!isDayEvent && request.AvailableDays is { Count: > 0 }))
            throw new AvailabilityException(422, "Lịch rảnh không đúng chế độ của sự kiện.");

        var availableDays = isDayEvent ? request.AvailableDays : null;
        if (availableDays is not null &&
            (availableDays.Count > InputLimits.MaxAvailableDates ||
             availableDays.Any(day => !eventEntity.AvailableDates.Any(x => x.SpecificDate == day))))
            throw new AvailabilityException(422, "Ngày rảnh không thuộc cấu hình của sự kiện.");

        var maxRanges = Math.Max(1, eventEntity.AvailableDates.Count) * InputLimits.MaxRangesPerDay;
        if (request.TimeSlots.Count > maxRanges)
            throw new AvailabilityException(422, $"Quá nhiều time slot (tối đa {maxRanges}).");

        var slots = request.TimeSlots.Select(slot =>
        {
            ValidateSlot(eventEntity, slot);

            return new TimeSlots
            {
                Id = Guid.NewGuid(),
                EventId = eventEntity.Id,
                ParticipantId = participant.Id,
                SpecificDate = slot.SpecificDate,
                DayOfWeek = slot.DayOfWeek is null
                    ? null
                    : (Meetly.Repository.Enum.DayOfWeek)(int)slot.DayOfWeek.Value,
                StartTime = slot.StartTime,
                EndTime = slot.EndTime,
                CreatedAt = DateTimeOffset.UtcNow
            };
        }).ToArray();

        var revision = await _repository.ReplaceAsync(
                eventEntity, participant, slots, availableDays?.Distinct().ToArray(), request.Email, cancellationToken)
            ?? throw new AvailabilityException(409, "Sự kiện đã thay đổi hoặc không còn mở để cập nhật lịch.");
        var timeSlots = slots
            .Select(x => new ParticipantTimeSlotResponse(
                x.SpecificDate,
                x.DayOfWeek is null ? null : (System.DayOfWeek)(int)x.DayOfWeek.Value,
                x.StartTime.ToString("HH:mm"),
                x.EndTime.ToString("HH:mm")))
            .ToList();
        await _notifier.NotifyAvailabilityChangedAsync(
            shortCode, new AvailabilityChange(participant.Username, revision, timeSlots, eventEntity.Granularity), cancellationToken);
        return revision;
    }

    private static void ValidateSlot(Events eventEntity, TimeSlotsRequest slot)
    {
        if (slot.StartTime >= slot.EndTime)
            throw new AvailabilityException(422, "Thời gian bắt đầu phải nhỏ hơn thời gian kết thúc.");

        if (!InputLimits.IsOnSlotBoundary(slot.StartTime) || !InputLimits.IsOnSlotBoundary(slot.EndTime))
            throw new AvailabilityException(422, $"Time slot phải theo bước {InputLimits.SlotMinutes} phút.");

        if (slot.StartTime < eventEntity.DailyStartTime ||
            slot.EndTime > eventEntity.DailyEndTime)
            throw new AvailabilityException(422, "Time slot nằm ngoài khung giờ của sự kiện.");

        var hasDate = slot.SpecificDate.HasValue;
        var hasDayOfWeek = slot.DayOfWeek.HasValue;

        if (hasDate == hasDayOfWeek)
            throw new AvailabilityException(422, "Time slot phải có đúng một ngày hoặc thứ trong tuần.");

        if (eventEntity.EventType == EventType.Dates)
        {
            if (!hasDate || !eventEntity.AvailableDates.Any(x => x.SpecificDate == slot.SpecificDate))
                throw new AvailabilityException(422, "Ngày không thuộc cấu hình của sự kiện.");
        }
        else if (eventEntity.EventType == EventType.Weekdays)
        {
            if (!hasDayOfWeek || !eventEntity.AvailableDates.Any(x =>
                    x.DayOfWeek.HasValue && (int)x.DayOfWeek.Value == (int)slot.DayOfWeek!.Value))
                throw new AvailabilityException(422, "Thứ không thuộc cấu hình của sự kiện.");
        }
    }

    private static void ValidateEmail(string? email)
    {
        if (string.IsNullOrWhiteSpace(email))
            return;

        if (email.Trim().Length > InputLimits.EmailMaxLength)
            throw new AvailabilityException(422, "Email quá dài.");

        try
        {
            _ = new MailAddress(email.Trim());
        }
        catch (FormatException)
        {
            throw new AvailabilityException(422, "Email không hợp lệ.");
        }
    }
}

public sealed class AvailabilityException : Exception
{
    public AvailabilityException(int statusCode, string message) : base(message)
    {
        StatusCode = statusCode;
    }

    public int StatusCode { get; }
}
