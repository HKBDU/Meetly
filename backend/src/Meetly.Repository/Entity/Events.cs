using Meetly.Repository.Abstraction;
using Meetly.Repository.Enum;

namespace Meetly.Repository.Entity;

public class Events : BaseEntity, IAuditableEntity
{
    public string Title { get; set; } = null!;
    public string URL { get; set; } = null!;
    public string ShortCode { get; set; } = null!;
    public EventType EventType { get; set; }
    public EventGranularity Granularity { get; set; } = EventGranularity.Hours;
    public string TimeZone { get; set; } = null!;
    public TimeOnly DailyStartTime { get; set; }
    public TimeOnly DailyEndTime { get; set; }
    public EventStatus Status { get; set; } = EventStatus.Open;
    public DateOnly? FinalDate { get; set; }
    public Enum.DayOfWeek? FinalDayOfWeek { get; set; }
    public TimeOnly? FinalStartTime { get; set; }
    public TimeOnly? FinalEndTime { get; set; }
    public string? MeetingUrl { get; set; }
    public long Revision { get; set; }

    public ICollection<EventAvailableDates> AvailableDates { get; set; } = [];
    public ICollection<EventEmails> Emails { get; set; } = [];
    public ICollection<EventParticipants> Participants { get; set; } = [];
    public ICollection<TimeSlots> TimeSlots { get; set; } = [];
    public ICollection<FinalSlots> FinalSlots { get; set; } = [];
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }

    public IEnumerable<FinalSlots> GetFinalSlots()
    {
        if (Status != EventStatus.Finalized) return [];
        if (FinalSlots.Count > 0) return FinalSlots.OrderBy(x => x.Order);
        // A previous API version can still write the legacy fields during rollout.
        if (FinalStartTime is null || FinalEndTime is null || (FinalDate is null && FinalDayOfWeek is null)) return [];
        return [new FinalSlots
        {
            Id = Id,
            EventId = Id,
            Order = 1,
            StartDate = FinalDate,
            EndDate = FinalDate,
            DayOfWeek = FinalDayOfWeek,
            StartTime = FinalStartTime,
            EndTime = FinalEndTime
        }];
    }
}
