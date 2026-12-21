using Meetly.Repository.Entity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;

namespace Meetly.Repository.Security;

public sealed record TrafficBucket(DateTimeOffset Bucket, short StatusClass, long Count, long TotalMs);
public sealed record RouteTotal(string Route, long Count, long Errors, long TotalMs, int MaxMs);
public sealed record TrafficShare(long Total, long NonPublic);
public sealed record IpTotal(string Ip, long Requests, long ClientErrors, long Unauthorized, long NotFound, long RateLimited, long Blocked, int DistinctCodes, DateTimeOffset LastSeen);

public interface ISecurityRepository
{
    /// <summary>Cộng dồn số liệu theo phút; gọi lại cho cùng phút (VD sau khi khởi động lại) thì cộng thêm, không lỗi trùng khoá.</summary>
    Task SaveMinutesAsync(IReadOnlyList<RequestStatsMinute> stats, IReadOnlyList<IpActivityMinute> activity, CancellationToken cancellationToken);

    Task<List<TrafficBucket>> TrafficAsync(DateTimeOffset from, int bucketMinutes, CancellationToken cancellationToken);
    Task<List<RouteTotal>> TopRoutesAsync(DateTimeOffset from, int take, CancellationToken cancellationToken);
    Task<List<IpTotal>> TopIpsAsync(DateTimeOffset from, string? search, int take, CancellationToken cancellationToken);
    /// <summary>Tổng request và phần đến từ IP nội bộ / proxy (10.x, 192.168.x, loopback...).</summary>
    Task<TrafficShare> NonPublicShareAsync(DateTimeOffset from, CancellationToken cancellationToken);

    Task<List<IpActivityMinute>> IpActivityAsync(string ip, DateTimeOffset from, CancellationToken cancellationToken);

    Task<List<IpRules>> ActiveRulesAsync(DateTimeOffset now, CancellationToken cancellationToken);
    Task<List<IpRules>> ListRulesAsync(DateTimeOffset now, CancellationToken cancellationToken);
    Task AddRuleAsync(IpRules rule, CancellationToken cancellationToken);
    Task<bool> DeleteRuleAsync(Guid id, CancellationToken cancellationToken);
    /// <summary>Gỡ mọi lệnh chặn còn hiệu lực đúng giá trị này (bỏ chặn một IP).</summary>
    Task<int> ExpireBlocksAsync(string value, DateTimeOffset now, CancellationToken cancellationToken);
    Task<int> CountAutoBlocksAsync(string ip, DateTimeOffset since, CancellationToken cancellationToken);

    Task AddIncidentAsync(SecurityIncidents incident, CancellationToken cancellationToken);
    Task<List<SecurityIncidents>> ListIncidentsAsync(bool onlyOpen, string? ip, int take, CancellationToken cancellationToken);
    Task<int> CountOpenIncidentsAsync(CancellationToken cancellationToken);
    Task<int> CountIncidentsSinceAsync(DateTimeOffset since, CancellationToken cancellationToken);
    Task<int> AcknowledgeAsync(Guid? id, DateTimeOffset now, CancellationToken cancellationToken);

    Task<string?> GetSettingsJsonAsync(CancellationToken cancellationToken);
    Task SaveSettingsJsonAsync(string json, DateTimeOffset now, CancellationToken cancellationToken);

    Task PurgeAsync(DateTimeOffset minutesBefore, DateTimeOffset incidentsBefore, DateTimeOffset rulesExpiredBefore, CancellationToken cancellationToken);
}

public sealed class SecurityRepository(AppDbContext db) : ISecurityRepository
{
    public async Task SaveMinutesAsync(IReadOnlyList<RequestStatsMinute> stats, IReadOnlyList<IpActivityMinute> activity, CancellationToken cancellationToken)
    {
        if (stats.Count > 0)
        {
            await db.Database.ExecuteSqlRawAsync(
                """
                INSERT INTO "RequestStatsMinutes" ("Minute", "Route", "StatusClass", "Count", "TotalMs", "MaxMs")
                SELECT * FROM unnest(@minute, @route, @class, @count, @total, @max)
                ON CONFLICT ("Minute", "Route", "StatusClass") DO UPDATE SET
                    "Count" = "RequestStatsMinutes"."Count" + EXCLUDED."Count",
                    "TotalMs" = "RequestStatsMinutes"."TotalMs" + EXCLUDED."TotalMs",
                    "MaxMs" = GREATEST("RequestStatsMinutes"."MaxMs", EXCLUDED."MaxMs")
                """,
                [
                    Array("minute", NpgsqlDbType.TimestampTz, stats.Select(x => x.Minute.ToUniversalTime()).ToArray()),
                    Array("route", NpgsqlDbType.Text, stats.Select(x => x.Route).ToArray()),
                    Array("class", NpgsqlDbType.Smallint, stats.Select(x => x.StatusClass).ToArray()),
                    Array("count", NpgsqlDbType.Integer, stats.Select(x => x.Count).ToArray()),
                    Array("total", NpgsqlDbType.Bigint, stats.Select(x => x.TotalMs).ToArray()),
                    Array("max", NpgsqlDbType.Integer, stats.Select(x => x.MaxMs).ToArray()),
                ],
                cancellationToken);
        }

        if (activity.Count > 0)
        {
            await db.Database.ExecuteSqlRawAsync(
                """
                INSERT INTO "IpActivityMinutes" ("Minute", "Ip", "Requests", "ClientErrors", "Unauthorized", "NotFound", "RateLimited", "Blocked", "DistinctCodes")
                SELECT * FROM unnest(@minute, @ip, @requests, @client, @unauthorized, @notfound, @limited, @blocked, @codes)
                ON CONFLICT ("Minute", "Ip") DO UPDATE SET
                    "Requests" = "IpActivityMinutes"."Requests" + EXCLUDED."Requests",
                    "ClientErrors" = "IpActivityMinutes"."ClientErrors" + EXCLUDED."ClientErrors",
                    "Unauthorized" = "IpActivityMinutes"."Unauthorized" + EXCLUDED."Unauthorized",
                    "NotFound" = "IpActivityMinutes"."NotFound" + EXCLUDED."NotFound",
                    "RateLimited" = "IpActivityMinutes"."RateLimited" + EXCLUDED."RateLimited",
                    "Blocked" = "IpActivityMinutes"."Blocked" + EXCLUDED."Blocked",
                    "DistinctCodes" = GREATEST("IpActivityMinutes"."DistinctCodes", EXCLUDED."DistinctCodes")
                """,
                [
                    Array("minute", NpgsqlDbType.TimestampTz, activity.Select(x => x.Minute.ToUniversalTime()).ToArray()),
                    Array("ip", NpgsqlDbType.Text, activity.Select(x => x.Ip).ToArray()),
                    Array("requests", NpgsqlDbType.Integer, activity.Select(x => x.Requests).ToArray()),
                    Array("client", NpgsqlDbType.Integer, activity.Select(x => x.ClientErrors).ToArray()),
                    Array("unauthorized", NpgsqlDbType.Integer, activity.Select(x => x.Unauthorized).ToArray()),
                    Array("notfound", NpgsqlDbType.Integer, activity.Select(x => x.NotFound).ToArray()),
                    Array("limited", NpgsqlDbType.Integer, activity.Select(x => x.RateLimited).ToArray()),
                    Array("blocked", NpgsqlDbType.Integer, activity.Select(x => x.Blocked).ToArray()),
                    Array("codes", NpgsqlDbType.Integer, activity.Select(x => x.DistinctCodes).ToArray()),
                ],
                cancellationToken);
        }
    }

    private static NpgsqlParameter Array<T>(string name, NpgsqlDbType type, T[] values) =>
        new(name, NpgsqlDbType.Array | type) { Value = values };

    public Task<List<TrafficBucket>> TrafficAsync(DateTimeOffset from, int bucketMinutes, CancellationToken cancellationToken) =>
        db.Database.SqlQueryRaw<TrafficBucket>(
            """
            SELECT date_bin(make_interval(mins => @bucket), "Minute", TIMESTAMPTZ '2000-01-01') AS "Bucket",
                   "StatusClass", SUM("Count")::bigint AS "Count", SUM("TotalMs")::bigint AS "TotalMs"
            FROM "RequestStatsMinutes"
            WHERE "Minute" >= @from
            GROUP BY 1, 2
            ORDER BY 1
            """,
            new NpgsqlParameter("bucket", bucketMinutes),
            new NpgsqlParameter("from", from.ToUniversalTime()))
            .ToListAsync(cancellationToken);

    public Task<List<RouteTotal>> TopRoutesAsync(DateTimeOffset from, int take, CancellationToken cancellationToken) =>
        db.Database.SqlQueryRaw<RouteTotal>(
            """
            SELECT "Route", SUM("Count")::bigint AS "Count",
                   SUM(CASE WHEN "StatusClass" >= 4 THEN "Count" ELSE 0 END)::bigint AS "Errors",
                   SUM("TotalMs")::bigint AS "TotalMs", MAX("MaxMs") AS "MaxMs"
            FROM "RequestStatsMinutes"
            WHERE "Minute" >= @from
            GROUP BY "Route"
            ORDER BY 2 DESC
            LIMIT @take
            """,
            new NpgsqlParameter("from", from.ToUniversalTime()),
            new NpgsqlParameter("take", take))
            .ToListAsync(cancellationToken);

    public Task<List<IpTotal>> TopIpsAsync(DateTimeOffset from, string? search, int take, CancellationToken cancellationToken) =>
        db.Database.SqlQueryRaw<IpTotal>(
            """
            SELECT "Ip", SUM("Requests")::bigint AS "Requests", SUM("ClientErrors")::bigint AS "ClientErrors",
                   SUM("Unauthorized")::bigint AS "Unauthorized", SUM("NotFound")::bigint AS "NotFound",
                   SUM("RateLimited")::bigint AS "RateLimited", SUM("Blocked")::bigint AS "Blocked",
                   MAX("DistinctCodes") AS "DistinctCodes", MAX("Minute") AS "LastSeen"
            FROM "IpActivityMinutes"
            WHERE "Minute" >= @from AND (@search = '' OR "Ip" LIKE @search || '%')
            GROUP BY "Ip"
            ORDER BY (SUM("ClientErrors") + SUM("Blocked")) DESC, 2 DESC
            LIMIT @take
            """,
            new NpgsqlParameter("from", from.ToUniversalTime()),
            new NpgsqlParameter("search", search?.Trim() ?? string.Empty),
            new NpgsqlParameter("take", take))
            .ToListAsync(cancellationToken);

    public async Task<TrafficShare> NonPublicShareAsync(DateTimeOffset from, CancellationToken cancellationToken) =>
        (await db.Database.SqlQueryRaw<TrafficShare>(
            """
            SELECT COALESCE(SUM("Requests"), 0)::bigint AS "Total",
                   COALESCE(SUM("Requests") FILTER (WHERE "Ip" = 'unknown' OR "Ip" ~ @pattern), 0)::bigint AS "NonPublic"
            FROM "IpActivityMinutes"
            WHERE "Minute" >= @from
            """,
            new NpgsqlParameter("pattern", NonPublicPattern),
            new NpgsqlParameter("from", from.ToUniversalTime()))
            .ToListAsync(cancellationToken)).Single();

    /// <summary>Cùng các dải với `IpBlocklist.IsPublic`: 0/8, 10/8, 100.64/10, 127/8, 169.254/16, 172.16/12, 192.168/16, ::, ::1, fc00::/7, fe80::/10.</summary>
    public const string NonPublicPattern =
        @"^(0\.|10\.|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.|127\.|169\.254\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.|::1?$|f[cd][0-9a-f]{0,2}:|fe[89ab][0-9a-f]?:)";

    public Task<List<IpActivityMinute>> IpActivityAsync(string ip, DateTimeOffset from, CancellationToken cancellationToken) =>
        db.IpActivityMinutes.AsNoTracking()
            .Where(x => x.Ip == ip && x.Minute >= from)
            .OrderBy(x => x.Minute)
            .ToListAsync(cancellationToken);

    public Task<List<IpRules>> ActiveRulesAsync(DateTimeOffset now, CancellationToken cancellationToken) =>
        db.IpRules.AsNoTracking()
            .Where(x => x.ExpiresAt == null || x.ExpiresAt > now)
            .ToListAsync(cancellationToken);

    public Task<List<IpRules>> ListRulesAsync(DateTimeOffset now, CancellationToken cancellationToken) =>
        db.IpRules.AsNoTracking()
            .Where(x => x.ExpiresAt == null || x.ExpiresAt > now)
            .OrderByDescending(x => x.CreatedAt)
            .ToListAsync(cancellationToken);

    public async Task AddRuleAsync(IpRules rule, CancellationToken cancellationToken)
    {
        db.IpRules.Add(rule);
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task<bool> DeleteRuleAsync(Guid id, CancellationToken cancellationToken) =>
        await db.IpRules.Where(x => x.Id == id).ExecuteDeleteAsync(cancellationToken) > 0;

    public Task<int> ExpireBlocksAsync(string value, DateTimeOffset now, CancellationToken cancellationToken) =>
        db.IpRules
            .Where(x => x.Kind == IpRuleKind.Block && x.Value == value && (x.ExpiresAt == null || x.ExpiresAt > now))
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.ExpiresAt, now), cancellationToken);

    public Task<int> CountAutoBlocksAsync(string ip, DateTimeOffset since, CancellationToken cancellationToken) =>
        db.IpRules.CountAsync(x => x.Value == ip && x.Kind == IpRuleKind.Block && x.Source == IpRuleSource.Auto && x.CreatedAt >= since, cancellationToken);

    public async Task AddIncidentAsync(SecurityIncidents incident, CancellationToken cancellationToken)
    {
        db.SecurityIncidents.Add(incident);
        await db.SaveChangesAsync(cancellationToken);
    }

    public Task<List<SecurityIncidents>> ListIncidentsAsync(bool onlyOpen, string? ip, int take, CancellationToken cancellationToken)
    {
        var query = db.SecurityIncidents.AsNoTracking();
        if (onlyOpen) query = query.Where(x => x.AcknowledgedAt == null);
        if (!string.IsNullOrWhiteSpace(ip)) query = query.Where(x => x.Ip == ip);
        return query.OrderByDescending(x => x.CreatedAt).Take(take).ToListAsync(cancellationToken);
    }

    public Task<int> CountOpenIncidentsAsync(CancellationToken cancellationToken) =>
        db.SecurityIncidents.CountAsync(x => x.AcknowledgedAt == null, cancellationToken);

    public Task<int> CountIncidentsSinceAsync(DateTimeOffset since, CancellationToken cancellationToken) =>
        db.SecurityIncidents.CountAsync(x => x.CreatedAt >= since, cancellationToken);

    public Task<int> AcknowledgeAsync(Guid? id, DateTimeOffset now, CancellationToken cancellationToken) =>
        db.SecurityIncidents
            .Where(x => x.AcknowledgedAt == null && (id == null || x.Id == id))
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.AcknowledgedAt, now), cancellationToken);

    public Task<string?> GetSettingsJsonAsync(CancellationToken cancellationToken) =>
        db.SecuritySettings.AsNoTracking().Where(x => x.Id == 1).Select(x => x.Json).SingleOrDefaultAsync(cancellationToken);

    public Task SaveSettingsJsonAsync(string json, DateTimeOffset now, CancellationToken cancellationToken) =>
        db.Database.ExecuteSqlRawAsync(
            """
            INSERT INTO "SecuritySettings" ("Id", "Json", "UpdatedAt") VALUES (1, @json::jsonb, @now)
            ON CONFLICT ("Id") DO UPDATE SET "Json" = EXCLUDED."Json", "UpdatedAt" = EXCLUDED."UpdatedAt"
            """,
            [new NpgsqlParameter("json", json), new NpgsqlParameter("now", now.ToUniversalTime())],
            cancellationToken);

    public async Task PurgeAsync(DateTimeOffset minutesBefore, DateTimeOffset incidentsBefore, DateTimeOffset rulesExpiredBefore, CancellationToken cancellationToken)
    {
        await db.RequestStatsMinutes.Where(x => x.Minute < minutesBefore).ExecuteDeleteAsync(cancellationToken);
        await db.IpActivityMinutes.Where(x => x.Minute < minutesBefore).ExecuteDeleteAsync(cancellationToken);
        await db.SecurityIncidents.Where(x => x.CreatedAt < incidentsBefore).ExecuteDeleteAsync(cancellationToken);
        await db.IpRules.Where(x => x.ExpiresAt != null && x.ExpiresAt < rulesExpiredBefore).ExecuteDeleteAsync(cancellationToken);
    }
}
