using Meetly.Repository.Enum;
using Microsoft.EntityFrameworkCore;

namespace Meetly.Repository.Security;

public sealed record AdminEventRow(
    Guid Id,
    string ShortCode,
    string Title,
    EventType EventType,
    EventGranularity Granularity,
    EventStatus Status,
    int Participants,
    DateTimeOffset CreatedAt,
    DateTimeOffset? UpdatedAt);

public sealed record AdminEventCounts(int Total, int Open, int Finalized, int CreatedLast24h, int CreatedLast7d, int Participants);

public interface IAdminEventRepository
{
    Task<(List<AdminEventRow> Rows, int Total)> ListAsync(string? search, EventStatus? status, int skip, int take, CancellationToken cancellationToken);
    Task<AdminEventCounts> CountAsync(DateTimeOffset now, CancellationToken cancellationToken);
    /// <summary>Xoá event cùng mọi dữ liệu con (cascade). Trả về false nếu không có event.</summary>
    Task<bool> DeleteAsync(string shortCode, CancellationToken cancellationToken);
}

public sealed class AdminEventRepository(AppDbContext db) : IAdminEventRepository
{
    public async Task<(List<AdminEventRow> Rows, int Total)> ListAsync(string? search, EventStatus? status, int skip, int take, CancellationToken cancellationToken)
    {
        var query = db.Events.AsNoTracking();
        if (status is not null) query = query.Where(x => x.Status == status);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            var code = term.ToUpperInvariant();
            query = query.Where(x => x.ShortCode == code || EF.Functions.ILike(x.Title, $"%{term}%"));
        }

        var total = await query.CountAsync(cancellationToken);
        var rows = await query
            .OrderByDescending(x => x.CreatedAt)
            .Skip(skip)
            .Take(take)
            .Select(x => new AdminEventRow(x.Id, x.ShortCode, x.Title, x.EventType, x.Granularity, x.Status,
                x.Participants.Count, x.CreatedAt, x.UpdatedAt))
            .ToListAsync(cancellationToken);
        return (rows, total);
    }

    public async Task<AdminEventCounts> CountAsync(DateTimeOffset now, CancellationToken cancellationToken)
    {
        var dayAgo = now.AddDays(-1);
        var weekAgo = now.AddDays(-7);
        var counts = await db.Events.AsNoTracking()
            .GroupBy(_ => 1)
            .Select(g => new
            {
                Total = g.Count(),
                Open = g.Count(x => x.Status == EventStatus.Open),
                Finalized = g.Count(x => x.Status == EventStatus.Finalized),
                Day = g.Count(x => x.CreatedAt >= dayAgo),
                Week = g.Count(x => x.CreatedAt >= weekAgo),
            })
            .SingleOrDefaultAsync(cancellationToken);
        var participants = await db.EventParticipants.CountAsync(cancellationToken);
        return counts is null
            ? new AdminEventCounts(0, 0, 0, 0, 0, participants)
            : new AdminEventCounts(counts.Total, counts.Open, counts.Finalized, counts.Day, counts.Week, participants);
    }

    public async Task<bool> DeleteAsync(string shortCode, CancellationToken cancellationToken) =>
        await db.Events.Where(x => x.ShortCode == shortCode).ExecuteDeleteAsync(cancellationToken) > 0;
}
