using Meetly.Repository.Enum;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;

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

/// <summary>Vị trí để phân trang theo con trỏ: một dòng được xác định bởi (CreatedAt, Id).</summary>
public sealed record EventKeyset(DateTimeOffset CreatedAt, Guid Id);

public interface IAdminEventRepository
{
    /// <summary>Tổng số event khớp bộ lọc (để hiện "N sự kiện").</summary>
    Task<int> CountFilteredAsync(string? search, EventStatus? status, CancellationToken cancellationToken);

    /// <summary>
    /// Một trang theo con trỏ. Thứ tự chuẩn là CreatedAt giảm dần, Id giảm dần.
    /// `forward` = true: lấy các dòng cũ hơn con trỏ (trang sau), trả theo thứ tự chuẩn.
    /// `forward` = false: lấy các dòng mới hơn con trỏ (trang trước), trả theo thứ tự tăng dần (service lật lại).
    /// Lấy dư 1 dòng (`take` = pageSize + 1) để biết còn trang nữa hay không.
    /// </summary>
    Task<List<AdminEventRow>> PageAsync(string? search, EventStatus? status, EventKeyset? cursor, bool forward, int take, CancellationToken cancellationToken);

    Task<AdminEventCounts> CountAsync(DateTimeOffset now, CancellationToken cancellationToken);

    /// <summary>Xoá các event theo shortCode cùng mọi dữ liệu con (cascade). Trả về số dòng đã xoá.</summary>
    Task<int> DeleteAsync(IReadOnlyCollection<string> shortCodes, CancellationToken cancellationToken);
}

public sealed class AdminEventRepository(AppDbContext db) : IAdminEventRepository
{
    // SqlQueryRaw map theo tên cột; enum lưu dạng smallint nên ép ::int rồi cast ở C#
    private sealed record EventRaw(Guid Id, string ShortCode, string Title, int EventType, int Granularity,
        int Status, int Participants, DateTimeOffset CreatedAt, DateTimeOffset? UpdatedAt);

    public Task<int> CountFilteredAsync(string? search, EventStatus? status, CancellationToken cancellationToken) =>
        Filtered(search, status).CountAsync(cancellationToken);

    public async Task<List<AdminEventRow>> PageAsync(string? search, EventStatus? status, EventKeyset? cursor, bool forward, int take, CancellationToken cancellationToken)
    {
        var where = new List<string>();
        var parameters = new List<NpgsqlParameter> { new("take", take) };

        if (status is not null)
        {
            where.Add("e.\"Status\" = @status");
            parameters.Add(new NpgsqlParameter("status", NpgsqlDbType.Smallint) { Value = (short)status.Value });
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            where.Add("(e.\"ShortCode\" = @code OR e.\"Title\" ILIKE @like)");
            parameters.Add(new NpgsqlParameter("code", term.ToUpperInvariant()));
            parameters.Add(new NpgsqlParameter("like", $"%{term}%"));
        }

        if (cursor is not null)
        {
            // So sánh bộ (row-value) của Postgres: dùng đúng thứ tự uuid như ORDER BY nên không sót/trùng dòng
            where.Add(forward ? "(e.\"CreatedAt\", e.\"Id\") < (@cat, @cid)" : "(e.\"CreatedAt\", e.\"Id\") > (@cat, @cid)");
            parameters.Add(new NpgsqlParameter("cat", NpgsqlDbType.TimestampTz) { Value = cursor.CreatedAt.ToUniversalTime() });
            parameters.Add(new NpgsqlParameter("cid", NpgsqlDbType.Uuid) { Value = cursor.Id });
        }

        var whereSql = where.Count > 0 ? "WHERE " + string.Join(" AND ", where) : string.Empty;
        var direction = forward ? "DESC" : "ASC"; // chỉ là chuỗi cố định, không phải input người dùng

        var sql = $"""
            SELECT e."Id", e."ShortCode", e."Title", e."EventType"::int AS "EventType",
                   e."Granularity"::int AS "Granularity", e."Status"::int AS "Status",
                   (SELECT COUNT(*) FROM "EventParticipants" p WHERE p."EventId" = e."Id")::int AS "Participants",
                   e."CreatedAt", e."UpdatedAt"
            FROM "Events" e
            {whereSql}
            ORDER BY e."CreatedAt" {direction}, e."Id" {direction}
            LIMIT @take
            """;

        var rows = await db.Database.SqlQueryRaw<EventRaw>(sql, parameters.ToArray()).ToListAsync(cancellationToken);
        return rows.Select(r => new AdminEventRow(r.Id, r.ShortCode, r.Title, (EventType)r.EventType,
            (EventGranularity)r.Granularity, (EventStatus)r.Status, r.Participants, r.CreatedAt, r.UpdatedAt)).ToList();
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

    public async Task<int> DeleteAsync(IReadOnlyCollection<string> shortCodes, CancellationToken cancellationToken) =>
        shortCodes.Count == 0
            ? 0
            : await db.Events.Where(x => shortCodes.Contains(x.ShortCode)).ExecuteDeleteAsync(cancellationToken);

    private IQueryable<Meetly.Repository.Entity.Events> Filtered(string? search, EventStatus? status)
    {
        var query = db.Events.AsNoTracking();
        if (status is not null) query = query.Where(x => x.Status == status);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            var code = term.ToUpperInvariant();
            query = query.Where(x => x.ShortCode == code || EF.Functions.ILike(x.Title, $"%{term}%"));
        }
        return query;
    }
}
