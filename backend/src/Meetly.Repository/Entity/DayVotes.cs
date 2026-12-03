using Meetly.Repository.Abstraction;

namespace Meetly.Repository.Entity;

public class DayVotes : IAuditableEntity
{
    public Guid ParticipantId { get; set; }
    public Guid EventId { get; set; }
    public DateOnly Date { get; set; }
    public EventParticipants Participant { get; set; } = null!;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
}
