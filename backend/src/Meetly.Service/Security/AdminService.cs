using System.Net;
using System.Text;
using Meetly.Repository.Entity;
using Meetly.Repository.Enum;
using Meetly.Repository.Security;
using Meetly.Service.Common;
using Microsoft.Extensions.Options;

namespace Meetly.Service.Security;

public sealed class AdminException(int statusCode, string message) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
}

public sealed record TrafficTotals(long Requests, long Success, long ClientErrors, long ServerErrors, long Blocked, double AvgMs);
public sealed record TrafficPoint(DateTimeOffset At, long Success, long ClientErrors, long ServerErrors);
public sealed record RouteSummary(string Route, long Count, long Errors, double AvgMs, int MaxMs);
public sealed record IpSummary(string Ip, long Requests, long ClientErrors, long Unauthorized, long NotFound, long RateLimited, long Blocked, int DistinctCodes, DateTimeOffset LastSeen, string Status);
public sealed record IncidentDto(Guid Id, string? Ip, string Rule, string Severity, string Detail, int? BlockedMinutes, DateTimeOffset CreatedAt, DateTimeOffset? AcknowledgedAt);
public sealed record IpRuleDto(Guid Id, string Value, string Kind, string Source, string Reason, DateTimeOffset CreatedAt, DateTimeOffset? ExpiresAt);
public sealed record IpActivityPoint(DateTimeOffset At, long Requests, long ClientErrors, long Blocked);

public sealed record AdminOverview(
    string Mode,
    bool DiscordConfigured,
    int Hours,
    int BucketMinutes,
    TrafficTotals Totals,
    List<TrafficPoint> Traffic,
    List<RouteSummary> TopRoutes,
    List<IpSummary> TopIps,
    int ActiveBlocks,
    int OpenIncidents,
    int IncidentsInWindow,
    List<IncidentDto> RecentIncidents,
    AdminEventCounts Events,
    bool ProxySuspected)
{
    /// <summary>IP của admin đang xem, đúng như máy chủ nhìn thấy; dùng để kiểm tra cấu hình IP thật.</summary>
    public string? YourIp { get; init; }
}

public sealed record IpDetail(string Ip, string Status, IpSummary? Totals, List<IpActivityPoint> Activity, List<IncidentDto> Incidents, List<IpRuleDto> Rules);

public sealed record CreateIpRuleRequest(string Value, string Kind, string? Reason, int? Minutes);
public sealed record AdminSettingsResponse(SecuritySettings Settings, bool DiscordConfigured);
public sealed record AdminEventDto(string ShortCode, string Title, string Type, string Granularity, string Status, int Participants, DateTimeOffset CreatedAt, DateTimeOffset? UpdatedAt, string Url);
public sealed record AdminEventsPage(List<AdminEventDto> Items, int Total, string? NextCursor, string? PrevCursor, int PageSize);
public sealed record DeleteEventsRequest(List<string>? Codes);

public interface IAdminService
{
    Task<AdminOverview> OverviewAsync(int hours, CancellationToken cancellationToken);
    Task<List<RouteSummary>> RoutesAsync(int hours, CancellationToken cancellationToken);
    Task<List<IpSummary>> IpsAsync(int hours, string? search, CancellationToken cancellationToken);
    Task<IpDetail> IpDetailAsync(string ip, CancellationToken cancellationToken);
    Task<List<IpRuleDto>> RulesAsync(CancellationToken cancellationToken);
    /// <summary>`callerIp` để chặn nhầm chính mình thì báo lỗi thay vì tự khoá ngoài.</summary>
    Task<IpRuleDto> AddRuleAsync(CreateIpRuleRequest request, IPAddress? callerIp, CancellationToken cancellationToken);
    Task DeleteRuleAsync(Guid id, CancellationToken cancellationToken);
    Task<int> UnblockAsync(string ip, CancellationToken cancellationToken);
    Task<List<IncidentDto>> IncidentsAsync(bool onlyOpen, CancellationToken cancellationToken);
    Task<int> AcknowledgeAsync(Guid? id, CancellationToken cancellationToken);
    Task<AdminSettingsResponse> SettingsAsync(CancellationToken cancellationToken);
    Task<AdminSettingsResponse> SaveSettingsAsync(SecuritySettings settings, CancellationToken cancellationToken);
    bool SendTestAlert();
    Task<AdminEventsPage> EventsAsync(string? search, string? status, string? cursor, string? direction, int pageSize, CancellationToken cancellationToken);
    Task DeleteEventAsync(string shortCode, CancellationToken cancellationToken);
    Task<int> DeleteEventsAsync(IReadOnlyCollection<string> shortCodes, CancellationToken cancellationToken);
}

public sealed class AdminService(
    ISecurityRepository repository,
    IAdminEventRepository events,
    IpBlocklist blocklist,
    SecuritySettingsStore settingsStore,
    IDiscordNotifier discord,
    SecurityMonitor monitor,
    IOptions<AppOptions> appOptions,
    TimeProvider clock) : IAdminService
{
    public static readonly int[] AllowedHours = [1, 6, 24, 72, 168, 336];
    /// <summary>Dải quá rộng dễ chặn nhầm cả nhà mạng; buộc chặn từng dải nhỏ.</summary>
    public const int MinIpv4Prefix = 16;
    public const int MinIpv6Prefix = 32;

    public static int NormalizeHours(int hours) => AllowedHours.Contains(hours) ? hours : 24;

    public static int BucketFor(int hours) => hours switch
    {
        <= 1 => 1,
        <= 6 => 5,
        <= 24 => 15,
        <= 72 => 60,
        _ => 180,
    };

    public async Task<AdminOverview> OverviewAsync(int hours, CancellationToken cancellationToken)
    {
        hours = NormalizeHours(hours);
        var now = clock.GetUtcNow();
        var from = now.AddHours(-hours);
        var bucket = BucketFor(hours);

        var buckets = await repository.TrafficAsync(from, bucket, cancellationToken);
        var routes = await repository.TopRoutesAsync(from, 200, cancellationToken);
        var ips = await repository.TopIpsAsync(from, null, 10, cancellationToken);
        var incidents = await repository.ListIncidentsAsync(false, null, 8, cancellationToken);
        var openIncidents = await repository.CountOpenIncidentsAsync(cancellationToken);
        var incidentsInWindow = await repository.CountIncidentsSinceAsync(from, cancellationToken);
        var activeBlocks = (await repository.ActiveRulesAsync(now, cancellationToken)).Count(x => x.Kind == IpRuleKind.Block);
        var eventCounts = await events.CountAsync(now, cancellationToken);
        var share = await repository.NonPublicShareAsync(from, cancellationToken);

        var requests = buckets.Sum(x => x.Count);
        var totals = new TrafficTotals(
            requests,
            buckets.Where(x => x.StatusClass < 4).Sum(x => x.Count),
            buckets.Where(x => x.StatusClass == 4).Sum(x => x.Count),
            buckets.Where(x => x.StatusClass >= 5).Sum(x => x.Count),
            routes.Where(x => x.Route == RouteNames.Blocked).Sum(x => x.Count),
            requests == 0 ? 0 : Math.Round(buckets.Sum(x => (double)x.TotalMs) / requests, 1));

        return new AdminOverview(
            settingsStore.Current.Mode.ToString(),
            discord.IsConfigured,
            hours,
            bucket,
            totals,
            FillTraffic(buckets, from, now, bucket),
            routes.Where(x => x.Route != RouteNames.Blocked).Take(10).Select(ToRoute).ToList(),
            ips.Select(ToIp).ToList(),
            activeBlocks,
            openIncidents,
            incidentsInWindow,
            incidents.Select(ToIncident).ToList(),
            eventCounts,
            // Đa số request đến từ IP nội bộ: máy chủ đang thấy IP của proxy chứ không phải của người dùng
            share.Total >= 20 && share.NonPublic * 2 > share.Total);
    }

    /// <summary>Đủ mọi mốc thời gian (kể cả mốc không có request) để biểu đồ không bị hở.</summary>
    public static List<TrafficPoint> FillTraffic(IReadOnlyList<TrafficBucket> buckets, DateTimeOffset from, DateTimeOffset to, int bucketMinutes)
    {
        var size = TimeSpan.FromMinutes(bucketMinutes);
        var origin = new DateTimeOffset(2000, 1, 1, 0, 0, 0, TimeSpan.Zero);
        var start = origin + TimeSpan.FromTicks((from - origin).Ticks / size.Ticks * size.Ticks);
        var byBucket = buckets.GroupBy(x => x.Bucket.ToUniversalTime()).ToDictionary(x => x.Key, x => x.ToList());
        var points = new List<TrafficPoint>();
        for (var at = start; at <= to; at += size)
        {
            byBucket.TryGetValue(at, out var rows);
            points.Add(new TrafficPoint(at,
                rows?.Where(x => x.StatusClass < 4).Sum(x => x.Count) ?? 0,
                rows?.Where(x => x.StatusClass == 4).Sum(x => x.Count) ?? 0,
                rows?.Where(x => x.StatusClass >= 5).Sum(x => x.Count) ?? 0));
        }
        return points;
    }

    public async Task<List<RouteSummary>> RoutesAsync(int hours, CancellationToken cancellationToken) =>
        (await repository.TopRoutesAsync(clock.GetUtcNow().AddHours(-NormalizeHours(hours)), 100, cancellationToken))
            .Select(ToRoute).ToList();

    public async Task<List<IpSummary>> IpsAsync(int hours, string? search, CancellationToken cancellationToken)
    {
        if (search is { Length: > 45 }) throw new AdminException(422, "Search is too long.");
        return (await repository.TopIpsAsync(clock.GetUtcNow().AddHours(-NormalizeHours(hours)), search, 100, cancellationToken))
            .Select(ToIp).ToList();
    }

    public async Task<IpDetail> IpDetailAsync(string ip, CancellationToken cancellationToken)
    {
        var canonical = IpBlocklist.Canonical(ip);
        if (canonical is null || canonical.Contains('/')) throw new AdminException(422, "Invalid IP address.");

        var now = clock.GetUtcNow();
        var from = now.AddHours(-24);
        var minutes = await repository.IpActivityAsync(canonical, from, cancellationToken);
        var totals = (await repository.TopIpsAsync(now.AddDays(-14), canonical, 50, cancellationToken))
            .FirstOrDefault(x => x.Ip == canonical);
        var incidents = await repository.ListIncidentsAsync(false, canonical, 50, cancellationToken);
        var address = IPAddress.Parse(canonical);
        var rules = (await repository.ListRulesAsync(now, cancellationToken))
            .Where(rule => IpBlocklist.TryParseNetwork(rule.Value, out var network)
                && network.BaseAddress.AddressFamily == address.AddressFamily && network.Contains(address))
            .Select(ToRule).ToList();

        var size = TimeSpan.FromMinutes(15);
        var activity = minutes
            .GroupBy(x => new DateTimeOffset(x.Minute.UtcTicks / size.Ticks * size.Ticks, TimeSpan.Zero))
            .Select(g => new IpActivityPoint(g.Key, g.Sum(x => (long)x.Requests), g.Sum(x => (long)x.ClientErrors), g.Sum(x => (long)x.Blocked)))
            .ToList();

        return new IpDetail(canonical, StatusOf(canonical), totals is null ? null : ToIp(totals), activity,
            incidents.Select(ToIncident).ToList(), rules);
    }

    public async Task<List<IpRuleDto>> RulesAsync(CancellationToken cancellationToken) =>
        (await repository.ListRulesAsync(clock.GetUtcNow(), cancellationToken)).Select(ToRule).ToList();

    public async Task<IpRuleDto> AddRuleAsync(CreateIpRuleRequest request, IPAddress? callerIp, CancellationToken cancellationToken)
    {
        var kind = request.Kind?.Trim().ToLowerInvariant() switch
        {
            "block" => IpRuleKind.Block,
            "allow" => IpRuleKind.Allow,
            _ => throw new AdminException(422, "Kind must be 'block' or 'allow'."),
        };
        var value = IpBlocklist.Canonical(request.Value) ?? throw new AdminException(422, "Enter an IP address or CIDR range.");
        IpBlocklist.TryParseNetwork(value, out var network);
        var minPrefix = network.BaseAddress.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork ? MinIpv4Prefix : MinIpv6Prefix;
        if (network.PrefixLength < minPrefix) throw new AdminException(422, "This range is too broad.");
        if (kind == IpRuleKind.Block && !IpBlocklist.IsPublic(network.BaseAddress))
            throw new AdminException(422, "This is a private or proxy address. Blocking it would block everyone behind the proxy.");
        if (request.Minutes is < 1 or > 60 * 24 * 365) throw new AdminException(422, "Duration is out of range.");
        if (kind == IpRuleKind.Block && callerIp is not null)
        {
            var caller = IpBlocklist.Normalize(callerIp);
            if (caller.AddressFamily == network.BaseAddress.AddressFamily && network.Contains(caller))
                throw new AdminException(422, "This would block your own IP address.");
        }

        var reason = string.IsNullOrWhiteSpace(request.Reason) ? (kind == IpRuleKind.Block ? "Blocked by admin" : "Allowed by admin") : request.Reason.Trim();
        var now = clock.GetUtcNow();
        var rule = new IpRules
        {
            Id = Guid.NewGuid(),
            Value = value,
            Kind = kind,
            Source = IpRuleSource.Manual,
            Reason = reason.Length > 200 ? reason[..200] : reason,
            CreatedAt = now,
            ExpiresAt = request.Minutes is { } minutes ? now.AddMinutes(minutes) : null,
        };
        await repository.AddRuleAsync(rule, cancellationToken);
        blocklist.Add(rule);
        if (kind == IpRuleKind.Allow) monitor.Forget(value);
        return ToRule(rule);
    }

    public async Task DeleteRuleAsync(Guid id, CancellationToken cancellationToken)
    {
        if (!await repository.DeleteRuleAsync(id, cancellationToken)) throw new AdminException(404, "Rule not found.");
        blocklist.Replace(await repository.ActiveRulesAsync(clock.GetUtcNow(), cancellationToken));
    }

    public async Task<int> UnblockAsync(string ip, CancellationToken cancellationToken)
    {
        var value = IpBlocklist.Canonical(ip) ?? throw new AdminException(422, "Invalid IP address.");
        var count = await repository.ExpireBlocksAsync(value, clock.GetUtcNow(), cancellationToken);
        blocklist.Replace(await repository.ActiveRulesAsync(clock.GetUtcNow(), cancellationToken));
        monitor.Forget(value);
        return count;
    }

    public async Task<List<IncidentDto>> IncidentsAsync(bool onlyOpen, CancellationToken cancellationToken) =>
        (await repository.ListIncidentsAsync(onlyOpen, null, 200, cancellationToken)).Select(ToIncident).ToList();

    public Task<int> AcknowledgeAsync(Guid? id, CancellationToken cancellationToken) =>
        repository.AcknowledgeAsync(id, clock.GetUtcNow(), cancellationToken);

    public async Task<AdminSettingsResponse> SettingsAsync(CancellationToken cancellationToken)
    {
        await settingsStore.LoadAsync(repository, cancellationToken);
        return new AdminSettingsResponse(settingsStore.Current, discord.IsConfigured);
    }

    public async Task<AdminSettingsResponse> SaveSettingsAsync(SecuritySettings settings, CancellationToken cancellationToken) =>
        new(await settingsStore.SaveAsync(repository, settings, clock.GetUtcNow(), cancellationToken), discord.IsConfigured);

    public bool SendTestAlert() => discord.Enqueue(new DiscordAlert(
        "Test alert",
        "Discord alerts for Meetly are working.",
        IncidentSeverity.Info,
        [new DiscordField("Mode", settingsStore.Current.Mode.ToString())]));

    /// <summary>Số item mỗi trang cho phép người dùng chọn.</summary>
    public static readonly int[] AllowedPageSizes = [10, 20, 50, 100];
    public const int MaxBulkDelete = 200;

    public async Task<AdminEventsPage> EventsAsync(string? search, string? status, string? cursor, string? direction, int pageSize, CancellationToken cancellationToken)
    {
        if (search is { Length: > 100 }) throw new AdminException(422, "Search is too long.");
        var filter = ParseStatus(status);
        pageSize = AllowedPageSizes.Contains(pageSize) ? pageSize : 20;
        var forward = !string.Equals(direction, "prev", StringComparison.OrdinalIgnoreCase);
        var key = DecodeCursor(cursor);

        // Lấy dư 1 dòng để biết còn trang nữa không
        var fetched = await events.PageAsync(search, filter, key, forward, pageSize + 1, cancellationToken);
        var total = await events.CountFilteredAsync(search, filter, cancellationToken);

        List<AdminEventRow> rows;
        string? nextCursor, prevCursor;
        if (forward)
        {
            var hasNext = fetched.Count > pageSize;
            rows = fetched.Take(pageSize).ToList();
            nextCursor = hasNext && rows.Count > 0 ? EncodeCursor(rows[^1]) : null;
            // Có con trỏ nghĩa là đã đi từ một trang trước đó, nên chắc chắn có trang trước
            prevCursor = key is not null && rows.Count > 0 ? EncodeCursor(rows[0]) : null;
        }
        else
        {
            // fetched đang tăng dần (các dòng mới hơn con trỏ); lấy trang gần con trỏ nhất rồi lật về giảm dần
            var hasPrev = fetched.Count > pageSize;
            rows = fetched.Take(pageSize).ToList();
            rows.Reverse();
            prevCursor = hasPrev && rows.Count > 0 ? EncodeCursor(rows[0]) : null;
            nextCursor = rows.Count > 0 ? EncodeCursor(rows[^1]) : null;
        }

        var items = rows.Select(row => new AdminEventDto(
            row.ShortCode,
            row.Title,
            row.EventType == EventType.Weekdays ? "weekdays" : "dates",
            row.Granularity == EventGranularity.Days ? "days" : "hours",
            row.Status.ToString().ToLowerInvariant(),
            row.Participants,
            row.CreatedAt,
            row.UpdatedAt,
            appOptions.Value.EventUrl(row.ShortCode))).ToList();
        return new AdminEventsPage(items, total, nextCursor, prevCursor, pageSize);
    }

    private static EventStatus? ParseStatus(string? status) => status?.ToLowerInvariant() switch
    {
        null or "" or "all" => null,
        "open" => EventStatus.Open,
        "finalized" => EventStatus.Finalized,
        "closed" => EventStatus.Closed,
        _ => throw new AdminException(422, "Unknown status."),
    };

    private static string EncodeCursor(AdminEventRow row)
    {
        var raw = Encoding.UTF8.GetBytes($"{row.CreatedAt.UtcTicks}:{row.Id}");
        return Convert.ToBase64String(raw).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    }

    private static EventKeyset? DecodeCursor(string? cursor)
    {
        if (string.IsNullOrWhiteSpace(cursor)) return null;
        try
        {
            var s = cursor.Replace('-', '+').Replace('_', '/');
            s = s.PadRight(s.Length + (4 - s.Length % 4) % 4, '=');
            var text = Encoding.UTF8.GetString(Convert.FromBase64String(s));
            var parts = text.Split(':', 2);
            if (parts.Length != 2 || !long.TryParse(parts[0], out var ticks) || !Guid.TryParse(parts[1], out var id)) return null;
            return new EventKeyset(new DateTimeOffset(ticks, TimeSpan.Zero), id);
        }
        catch
        {
            // Con trỏ hỏng: coi như về trang đầu thay vì lỗi
            return null;
        }
    }

    public async Task DeleteEventAsync(string shortCode, CancellationToken cancellationToken)
    {
        var code = shortCode?.Trim().ToUpperInvariant() ?? string.Empty;
        if (code.Length is 0 or > 6) throw new AdminException(422, "Invalid event code.");
        if (await events.DeleteAsync([code], cancellationToken) == 0) throw new AdminException(404, "Event not found.");
    }

    public async Task<int> DeleteEventsAsync(IReadOnlyCollection<string> shortCodes, CancellationToken cancellationToken)
    {
        var codes = (shortCodes ?? [])
            .Select(code => code?.Trim().ToUpperInvariant())
            .Where(code => !string.IsNullOrEmpty(code) && code!.Length <= 6)
            .Distinct(StringComparer.Ordinal)
            .ToList();
        if (codes.Count == 0) throw new AdminException(422, "No events selected.");
        if (codes.Count > MaxBulkDelete) throw new AdminException(422, "Too many events at once.");
        return await events.DeleteAsync(codes!, cancellationToken);
    }

    private string StatusOf(string ip) => blocklist.Check(ip) switch
    {
        IpVerdict.Blocked => "blocked",
        IpVerdict.Allowed => "allowed",
        _ => "none",
    };

    private static RouteSummary ToRoute(RouteTotal x) =>
        new(x.Route, x.Count, x.Errors, x.Count == 0 ? 0 : Math.Round((double)x.TotalMs / x.Count, 1), x.MaxMs);

    private IpSummary ToIp(IpTotal x) =>
        new(x.Ip, x.Requests, x.ClientErrors, x.Unauthorized, x.NotFound, x.RateLimited, x.Blocked, x.DistinctCodes, x.LastSeen, StatusOf(x.Ip));

    private static IncidentDto ToIncident(SecurityIncidents x) =>
        new(x.Id, x.Ip, x.Rule, x.Severity.ToString().ToLowerInvariant(), x.Detail, x.BlockedMinutes, x.CreatedAt, x.AcknowledgedAt);

    private static IpRuleDto ToRule(IpRules x) =>
        new(x.Id, x.Value, x.Kind == IpRuleKind.Block ? "block" : "allow", x.Source == IpRuleSource.Auto ? "auto" : "manual", x.Reason, x.CreatedAt, x.ExpiresAt);
}
