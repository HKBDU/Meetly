using Microsoft.EntityFrameworkCore;

namespace Meetly.Repository.Stats;

public sealed record StatsCounts(int Events, int Participants, int Hours);

public interface IStatsRepository
{
    /// <summary>Tổng số event, lượt tham gia và số giờ rảnh mọi người đã tô; chỉ đếm, không đọc dữ liệu cá nhân.</summary>
    Task<StatsCounts> CountAsync(CancellationToken cancellationToken);
}

public sealed class StatsRepository(AppDbContext db) : IStatsRepository
{
    public async Task<StatsCounts> CountAsync(CancellationToken cancellationToken)
    {
        // DbContext không chạy song song được nên đếm lần lượt
        var events = await db.Events.CountAsync(cancellationToken);
        var participants = await db.EventParticipants.CountAsync(cancellationToken);
        // time - time trong Postgres ra interval; cộng hết rồi đổi ra giờ. CK_TimeSlots_Time bảo đảm EndTime > StartTime
        var seconds = await db.Database
            .SqlQueryRaw<double>("""SELECT COALESCE(SUM(EXTRACT(EPOCH FROM ("EndTime" - "StartTime"))), 0)::float8 AS "Value" FROM "TimeSlots" """)
            .SingleAsync(cancellationToken);
        return new StatsCounts(events, participants, (int)Math.Round(seconds / 3600));
    }
}
