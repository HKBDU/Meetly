using Meetly.Repository.Abstraction;

namespace Meetly.Repository.Entity;

public class FinalSlots : BaseEntity, IAuditableEntity
{
    public Guid EventId { get; set; }
    public int Order { get; set; }
    public bool IsBackup { get; set; }
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public Enum.DayOfWeek? DayOfWeek { get; set; }
    public TimeOnly? StartTime { get; set; }
    public TimeOnly? EndTime { get; set; }
    public Events Event { get; set; } = null!;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
}
