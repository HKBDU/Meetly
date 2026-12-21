using System.Threading.Channels;
using Meetly.Repository.Entity;
using Meetly.Repository.Security;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Meetly.Service.Security;

public interface IRequestRecorder
{
    /// <summary>Ghi nhận một request đã xong. Không chặn request: chỉ đẩy vào hàng đợi trong bộ nhớ.</summary>
    void Record(RequestSample sample);
}

/// <summary>
/// Worker nền của phần bảo mật:
/// - Đếm request theo phút (theo route và theo IP) rồi ghi xuống DB mỗi 30 giây.
/// - Chạy <see cref="AnomalyDetector"/>; luật bị kích hoạt thì ghi sự cố, tự chặn IP (chế độ Enforce) và báo Discord.
/// - Nạp lại danh sách chặn và cài đặt từ DB, dọn dữ liệu cũ, gửi báo cáo ngày.
/// Đếm trong bộ nhớ nên mất tối đa 30 giây số liệu nếu process tắt đột ngột.
/// </summary>
public sealed class SecurityMonitor(
    IServiceScopeFactory scopeFactory,
    IpBlocklist blocklist,
    SecuritySettingsStore settingsStore,
    IDiscordNotifier discord,
    TimeProvider clock,
    ILogger<SecurityMonitor> logger) : BackgroundService, IRequestRecorder
{
    public static readonly TimeSpan FlushEvery = TimeSpan.FromSeconds(30);
    public static readonly TimeSpan RefreshEvery = TimeSpan.FromSeconds(60);
    public static readonly TimeSpan KeepMinutes = TimeSpan.FromDays(14);
    public static readonly TimeSpan KeepIncidents = TimeSpan.FromDays(90);
    public const int MaxRouteLength = 120;

    private readonly Channel<RequestSample> _samples = Channel.CreateBounded<RequestSample>(
        new BoundedChannelOptions(20_000) { FullMode = BoundedChannelFullMode.DropWrite, SingleReader = true });
    private readonly Channel<Detection> _detections = Channel.CreateBounded<Detection>(
        new BoundedChannelOptions(1_000) { FullMode = BoundedChannelFullMode.DropWrite, SingleReader = true });

    private readonly AnomalyDetector _detector = new();
    private readonly object _gate = new();
    private Dictionary<(DateTimeOffset Minute, string Route, short Class), RouteCounter> _routes = [];
    private Dictionary<(DateTimeOffset Minute, string Ip), IpCounter> _ips = [];
    private DateOnly? _digestSentFor;
    private long _dropped;

    public void Record(RequestSample sample)
    {
        if (!_samples.Writer.TryWrite(sample)) Interlocked.Increment(ref _dropped);
    }

    /// <summary>Quên trạng thái phát hiện của IP sau khi admin bỏ chặn, để IP không bị chặn lại ngay vì số đếm cũ.</summary>
    public void Forget(string ip) => _forget.Writer.TryWrite(ip);
    private readonly Channel<string> _forget = Channel.CreateUnbounded<string>();

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await RefreshAsync(stoppingToken);
        await Task.WhenAll(
            ProcessSamplesAsync(stoppingToken),
            RespondAsync(stoppingToken),
            MaintainAsync(stoppingToken));
    }

    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        await base.StopAsync(cancellationToken);
        // Ghi nốt số liệu chưa lưu trước khi tắt
        try { await FlushAsync(cancellationToken); }
        catch (Exception exception) { logger.LogWarning(exception, "Final security metrics flush failed"); }
    }

    private async Task ProcessSamplesAsync(CancellationToken stoppingToken)
    {
        try
        {
            await foreach (var sample in _samples.Reader.ReadAllAsync(stoppingToken))
            {
                while (_forget.Reader.TryRead(out var ip)) _detector.Forget(ip);
                Aggregate(sample);
                if (!sample.Blocked && blocklist.Check(sample.Ip) == IpVerdict.Allowed) continue;
                foreach (var detection in _detector.Observe(sample, settingsStore.Current))
                    _detections.Writer.TryWrite(detection);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    private void Aggregate(RequestSample sample)
    {
        var at = sample.At.ToUniversalTime();
        var minute = new DateTimeOffset(at.Year, at.Month, at.Day, at.Hour, at.Minute, 0, TimeSpan.Zero);
        var route = sample.Blocked ? RouteNames.Blocked : $"{sample.Method} {sample.Route}";
        if (route.Length > MaxRouteLength) route = route[..MaxRouteLength];
        var statusClass = (short)Math.Clamp(sample.Status / 100, 1, 5);

        lock (_gate)
        {
            var routeKey = (minute, route, statusClass);
            if (!_routes.TryGetValue(routeKey, out var routeCounter)) _routes[routeKey] = routeCounter = new RouteCounter();
            routeCounter.Count++;
            routeCounter.TotalMs += sample.DurationMs;
            routeCounter.MaxMs = Math.Max(routeCounter.MaxMs, sample.DurationMs);

            var ipKey = (minute, sample.Ip);
            if (!_ips.TryGetValue(ipKey, out var ip)) _ips[ipKey] = ip = new IpCounter();
            ip.Requests++;
            if (sample.Blocked) ip.Blocked++;
            else if (sample.Status is >= 400 and < 500) ip.ClientErrors++;
            if (sample.Status == 401) ip.Unauthorized++;
            if (sample.Status == 404) ip.NotFound++;
            if (sample.Status == 429) ip.RateLimited++;
            if (sample.ShortCode is not null && ip.Codes.Count < 1000) ip.Codes.Add(sample.ShortCode);
        }
    }

    private async Task RespondAsync(CancellationToken stoppingToken)
    {
        try
        {
            await foreach (var detection in _detections.Reader.ReadAllAsync(stoppingToken))
            {
                try { await HandleAsync(detection, stoppingToken); }
                catch (Exception exception) when (exception is not OperationCanceledException)
                {
                    logger.LogError(exception, "Handling security detection {Rule} for {Ip} failed", detection.Rule, detection.Ip);
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    /// <summary>Ghi sự cố, tự chặn khi ở chế độ Enforce (thời gian tăng dần theo số lần tái phạm), rồi báo Discord.</summary>
    public async Task HandleAsync(Detection detection, CancellationToken cancellationToken)
    {
        var settings = settingsStore.Current;
        var now = clock.GetUtcNow();
        using var scope = scopeFactory.CreateScope();
        var repository = scope.ServiceProvider.GetRequiredService<ISecurityRepository>();

        int? blockedMinutes = null;
        if (detection is { ShouldBlock: true, Ip: { } proxyIp } && settings.Mode == SecurityMode.Enforce && !IpBlocklist.IsPublic(proxyIp))
            detection = detection with { Detail = $"{detection.Detail} (not blocked: private or proxy IP, check the client IP setting)" };
        else if (detection is { ShouldBlock: true, Ip: { } ip } && settings.Mode == SecurityMode.Enforce && blocklist.Check(ip) == IpVerdict.None)
        {
            var previous = await repository.CountAutoBlocksAsync(ip, now.AddDays(-7), cancellationToken);
            blockedMinutes = settings.BlockMinutes[Math.Min(previous, settings.BlockMinutes.Length - 1)];
            var rule = new IpRules
            {
                Id = Guid.NewGuid(),
                Value = ip,
                Kind = IpRuleKind.Block,
                Source = IpRuleSource.Auto,
                Reason = $"{detection.Rule}: {detection.Detail}"[..Math.Min(200, detection.Rule.Length + 2 + detection.Detail.Length)],
                CreatedAt = now,
                ExpiresAt = now.AddMinutes(blockedMinutes.Value),
            };
            await repository.AddRuleAsync(rule, cancellationToken);
            blocklist.Add(rule);
        }

        await repository.AddIncidentAsync(new SecurityIncidents
        {
            Id = Guid.NewGuid(),
            Ip = detection.Ip,
            Rule = detection.Rule,
            Severity = detection.Severity,
            Detail = detection.Detail.Length > 500 ? detection.Detail[..500] : detection.Detail,
            BlockedMinutes = blockedMinutes,
            CreatedAt = now,
        }, cancellationToken);

        if (blockedMinutes is null && detection.Severity < IncidentSeverity.Critical && !settings.NotifyWarnings) return;
        discord.Enqueue(AlertFor(detection, blockedMinutes, settings.Mode));
    }

    public static DiscordAlert AlertFor(Detection detection, int? blockedMinutes, SecurityMode mode)
    {
        var fields = new List<DiscordField>();
        if (detection.Ip is not null) fields.Add(new DiscordField("IP", $"`{detection.Ip}`"));
        fields.Add(new DiscordField("Rule", detection.Rule));
        fields.Add(new DiscordField("Action", blockedMinutes is { } minutes
            ? $"Blocked for {FormatMinutes(minutes)}"
            : mode == SecurityMode.Observe && detection.ShouldBlock ? "Alert only (observe mode)" : "Alert only"));

        var title = (blockedMinutes, detection.Ip) switch
        {
            (not null, _) => $"Blocked {detection.Ip}",
            (null, null) => "Server problem",
            _ => detection.Severity == IncidentSeverity.Critical ? $"Attack suspected from {detection.Ip}" : $"Unusual traffic from {detection.Ip}",
        };
        return new DiscordAlert(title, detection.Detail, detection.Severity, fields,
            detection.Ip is null ? "incidents" : $"ips/{Uri.EscapeDataString(detection.Ip)}",
            blockedMinutes is null ? null : DiscordNotifier.ColorBlocked);
    }

    public static string FormatMinutes(int minutes) => minutes switch
    {
        < 60 => $"{minutes} min",
        < 1440 when minutes % 60 == 0 => $"{minutes / 60} h",
        < 1440 => $"{minutes / 60} h {minutes % 60} min",
        _ when minutes % 1440 == 0 => $"{minutes / 1440} day(s)",
        _ => $"{minutes / 60} h",
    };

    private async Task MaintainAsync(CancellationToken stoppingToken)
    {
        var nextRefresh = clock.GetUtcNow() + RefreshEvery;
        var nextPurge = clock.GetUtcNow() + TimeSpan.FromMinutes(5);
        using var timer = new PeriodicTimer(FlushEvery, clock);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                var now = clock.GetUtcNow();
                await TryAsync("flush", () => FlushAsync(stoppingToken));
                if (now >= nextRefresh)
                {
                    nextRefresh = now + RefreshEvery;
                    _detector.Prune(now);
                    await RefreshAsync(stoppingToken);
                }
                if (now >= nextPurge)
                {
                    nextPurge = now + TimeSpan.FromHours(6);
                    await TryAsync("purge", () => PurgeAsync(now, stoppingToken));
                }
                await TryAsync("digest", () => MaybeSendDigestAsync(now, stoppingToken));
                var dropped = Interlocked.Exchange(ref _dropped, 0);
                if (dropped > 0) logger.LogWarning("Security monitor dropped {Count} request samples (queue full)", dropped);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    private async Task TryAsync(string what, Func<Task> action)
    {
        try { await action(); }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger.LogWarning(exception, "Security monitor {Step} failed", what);
        }
    }

    public async Task FlushAsync(CancellationToken cancellationToken)
    {
        Dictionary<(DateTimeOffset Minute, string Route, short Class), RouteCounter> routes;
        Dictionary<(DateTimeOffset Minute, string Ip), IpCounter> ips;
        lock (_gate)
        {
            if (_routes.Count == 0 && _ips.Count == 0) return;
            (routes, _routes) = (_routes, []);
            (ips, _ips) = (_ips, []);
        }

        var stats = routes.Select(x => new RequestStatsMinute
        {
            Minute = x.Key.Minute,
            Route = x.Key.Route,
            StatusClass = x.Key.Class,
            Count = x.Value.Count,
            TotalMs = x.Value.TotalMs,
            MaxMs = x.Value.MaxMs,
        }).ToList();
        var activity = ips.Select(x => new IpActivityMinute
        {
            Minute = x.Key.Minute,
            Ip = x.Key.Ip,
            Requests = x.Value.Requests,
            ClientErrors = x.Value.ClientErrors,
            Unauthorized = x.Value.Unauthorized,
            NotFound = x.Value.NotFound,
            RateLimited = x.Value.RateLimited,
            Blocked = x.Value.Blocked,
            DistinctCodes = x.Value.Codes.Count,
        }).ToList();

        using var scope = scopeFactory.CreateScope();
        await scope.ServiceProvider.GetRequiredService<ISecurityRepository>().SaveMinutesAsync(stats, activity, cancellationToken);
    }

    public async Task RefreshAsync(CancellationToken cancellationToken)
    {
        try
        {
            using var scope = scopeFactory.CreateScope();
            var repository = scope.ServiceProvider.GetRequiredService<ISecurityRepository>();
            await settingsStore.LoadAsync(repository, cancellationToken);
            blocklist.Replace(await repository.ActiveRulesAsync(clock.GetUtcNow(), cancellationToken));
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            // DB tạm lỗi: giữ danh sách chặn đang có trong bộ nhớ
            logger.LogWarning(exception, "Reloading IP rules and security settings failed");
        }
    }

    private async Task PurgeAsync(DateTimeOffset now, CancellationToken cancellationToken)
    {
        using var scope = scopeFactory.CreateScope();
        await scope.ServiceProvider.GetRequiredService<ISecurityRepository>()
            .PurgeAsync(now - KeepMinutes, now - KeepIncidents, now.AddDays(-7), cancellationToken);
    }

    /// <summary>Báo cáo 24 giờ qua lúc 01:00 UTC (08:00 giờ Việt Nam), mỗi ngày một lần.</summary>
    private async Task MaybeSendDigestAsync(DateTimeOffset now, CancellationToken cancellationToken)
    {
        var today = DateOnly.FromDateTime(now.UtcDateTime);
        if (now.UtcDateTime.Hour != 1 || _digestSentFor == today) return;
        _digestSentFor = today;
        if (!settingsStore.Current.DailyDigest || !discord.IsConfigured) return;

        using var scope = scopeFactory.CreateScope();
        var overview = await scope.ServiceProvider.GetRequiredService<IAdminService>().OverviewAsync(24, cancellationToken);
        discord.Enqueue(DigestAlert(overview));
    }

    public static DiscordAlert DigestAlert(AdminOverview overview)
    {
        var topIps = overview.TopIps.Take(5).Select(x => $"`{x.Ip}` {x.Requests:N0} req, {x.ClientErrors:N0} errors").ToList();
        return new DiscordAlert(
            "Daily report (last 24 h)",
            $"Mode: **{overview.Mode}**",
            IncidentSeverity.Info,
            [
                new DiscordField("Requests", overview.Totals.Requests.ToString("N0")),
                new DiscordField("Client errors (4xx)", overview.Totals.ClientErrors.ToString("N0")),
                new DiscordField("Server errors (5xx)", overview.Totals.ServerErrors.ToString("N0")),
                new DiscordField("Blocked requests", overview.Totals.Blocked.ToString("N0")),
                new DiscordField("New incidents", overview.IncidentsInWindow.ToString("N0")),
                new DiscordField("Blocked IPs now", overview.ActiveBlocks.ToString("N0")),
                new DiscordField("Events created", overview.Events.CreatedLast24h.ToString("N0")),
                new DiscordField("Top IPs", topIps.Count == 0 ? "-" : string.Join('\n', topIps), false),
            ],
            null,
            DiscordNotifier.ColorInfo);
    }

    private sealed class RouteCounter
    {
        public int Count;
        public long TotalMs;
        public int MaxMs;
    }

    private sealed class IpCounter
    {
        public int Requests;
        public int ClientErrors;
        public int Unauthorized;
        public int NotFound;
        public int RateLimited;
        public int Blocked;
        public readonly HashSet<string> Codes = new(StringComparer.Ordinal);
    }
}
