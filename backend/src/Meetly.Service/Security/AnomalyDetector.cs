using Meetly.Repository.Entity;

namespace Meetly.Service.Security;

public static class DetectionRules
{
    public const string AuthBruteForce = "auth-bruteforce";
    public const string CodeEnumeration = "code-enumeration";
    public const string RateLimited = "rate-limited";
    public const string Scanner = "scanner";
    public const string ServerErrors = "server-errors";
}

/// <summary>Một luật vừa bị kích hoạt. `Ip` null với sự cố toàn hệ thống.</summary>
public sealed record Detection(string? Ip, string Rule, IncidentSeverity Severity, string Detail, bool ShouldBlock);

/// <summary>
/// Phát hiện bất thường theo cửa sổ trượt cho từng IP, hoàn toàn trong bộ nhớ.
/// Không an toàn đa luồng: chỉ một luồng (worker của SecurityMonitor) gọi.
/// </summary>
public sealed class AnomalyDetector
{
    /// <summary>Giới hạn số IP theo dõi cùng lúc để kẻ tấn công đổi IP liên tục không làm phình bộ nhớ.</summary>
    public const int MaxTrackedIps = 50_000;
    private static readonly TimeSpan IdleAfter = TimeSpan.FromHours(2);

    private static readonly string[] ScannerFragments =
    [
        "/.env", "/.git", "/.aws", "/.ssh", "/.ds_store", "/wp-", "/wordpress", "/xmlrpc.php", "/phpmyadmin", "/pma",
        "/cgi-bin", "/vendor/phpunit", "/actuator", "/server-status", "/boaform", "/hnap1", "/solr", "/owa",
        "/etc/passwd", "/console", "/telescope", "/_ignition", "/.vscode", "/config.php", "/shell", "/druid"
    ];

    private readonly Dictionary<string, IpState> _ips = new(StringComparer.Ordinal);
    private readonly Queue<DateTimeOffset> _serverErrors = new();
    private DateTimeOffset? _serverAlertAt;

    public int TrackedIps => _ips.Count;

    public IReadOnlyList<Detection> Observe(RequestSample sample, SecuritySettings settings)
    {
        var detections = new List<Detection>(1);
        var now = sample.At;
        var cooldown = TimeSpan.FromMinutes(settings.AlertCooldownMinutes);

        if (sample.Status >= 500)
        {
            _serverErrors.Enqueue(now);
            Trim(_serverErrors, now - TimeSpan.FromMinutes(1));
            if (_serverErrors.Count >= settings.ServerErrorsPerMinute && (_serverAlertAt is null || now - _serverAlertAt >= cooldown))
            {
                _serverAlertAt = now;
                detections.Add(new Detection(null, DetectionRules.ServerErrors, IncidentSeverity.Critical,
                    $"{_serverErrors.Count} server errors (5xx) in the last minute", false));
            }
        }

        // Request đã bị chặn thì không cần đếm thêm cho luật nào
        if (sample.Blocked) return detections;

        if (!_ips.TryGetValue(sample.Ip, out var state))
        {
            if (_ips.Count >= MaxTrackedIps) Prune(now, force: true);
            state = new IpState();
            _ips[sample.Ip] = state;
        }
        state.LastSeen = now;

        if (settings.DetectScanners && sample.Route == RouteNames.Unmatched && IsScannerPath(sample.Path))
            Fire(state, detections, sample.Ip, DetectionRules.Scanner, IncidentSeverity.Critical,
                $"Probed {Truncate(sample.Path, 120)}", now, cooldown);

        if (sample.Status == 401 && IsLoginRoute(sample.Route))
        {
            var count = Hit(state.AuthFailures, now, settings.AuthWindowMinutes);
            if (count >= settings.AuthFailures)
                Fire(state, detections, sample.Ip, DetectionRules.AuthBruteForce, IncidentSeverity.Critical,
                    $"{count} failed sign-ins in {settings.AuthWindowMinutes} min (last: {sample.ShortCode ?? sample.Route})", now, cooldown);
        }

        if (sample.ShortCode is not null)
        {
            state.Codes[sample.ShortCode] = now;
            var since = now - TimeSpan.FromMinutes(settings.DistinctCodesWindowMinutes);
            if (state.Codes.Count >= settings.DistinctCodes)
            {
                foreach (var stale in state.Codes.Where(x => x.Value < since).Select(x => x.Key).ToList())
                    state.Codes.Remove(stale);
                if (state.Codes.Count >= settings.DistinctCodes)
                    Fire(state, detections, sample.Ip, DetectionRules.CodeEnumeration, IncidentSeverity.Warning,
                        $"Touched {state.Codes.Count} different event codes in {settings.DistinctCodesWindowMinutes} min", now, cooldown);
            }

            if (sample.Status == 404)
            {
                var count = Hit(state.NotFound, now, settings.NotFoundWindowMinutes);
                if (count >= settings.NotFound)
                    Fire(state, detections, sample.Ip, DetectionRules.CodeEnumeration, IncidentSeverity.Warning,
                        $"{count} unknown event codes (404) in {settings.NotFoundWindowMinutes} min", now, cooldown);
            }
        }

        if (sample.Status == 429)
        {
            var count = Hit(state.RateLimited, now, settings.RateLimitedWindowMinutes);
            if (count >= settings.RateLimited)
                Fire(state, detections, sample.Ip, DetectionRules.RateLimited, IncidentSeverity.Warning,
                    $"Rate limited {count} times in {settings.RateLimitedWindowMinutes} min", now, cooldown);
        }

        return detections;
    }

    /// <summary>Bỏ các IP lâu không hoạt động. `force` khi đầy: bỏ nửa số IP cũ nhất.</summary>
    public void Prune(DateTimeOffset now, bool force = false)
    {
        foreach (var ip in _ips.Where(x => now - x.Value.LastSeen > IdleAfter).Select(x => x.Key).ToList())
            _ips.Remove(ip);
        if (!force || _ips.Count < MaxTrackedIps) return;
        foreach (var ip in _ips.OrderBy(x => x.Value.LastSeen).Take(_ips.Count / 2).Select(x => x.Key).ToList())
            _ips.Remove(ip);
    }

    /// <summary>Quên trạng thái của một IP (VD admin vừa bỏ chặn hoặc cho qua).</summary>
    public void Forget(string ip) => _ips.Remove(ip);

    public static bool IsScannerPath(string path)
    {
        var lower = path.ToLowerInvariant();
        return lower.EndsWith(".php", StringComparison.Ordinal)
            || lower.EndsWith(".asp", StringComparison.Ordinal)
            || lower.EndsWith(".aspx", StringComparison.Ordinal)
            || ScannerFragments.Any(fragment => lower.Contains(fragment, StringComparison.Ordinal));
    }

    public static bool IsLoginRoute(string route) =>
        route.EndsWith("/participants/access", StringComparison.OrdinalIgnoreCase)
        || route.EndsWith("admin/auth/login", StringComparison.OrdinalIgnoreCase);

    private static int Hit(Queue<DateTimeOffset> queue, DateTimeOffset now, int windowMinutes)
    {
        queue.Enqueue(now);
        Trim(queue, now - TimeSpan.FromMinutes(windowMinutes));
        return queue.Count;
    }

    private static void Trim(Queue<DateTimeOffset> queue, DateTimeOffset since)
    {
        while (queue.Count > 0 && queue.Peek() < since) queue.Dequeue();
    }

    private static void Fire(IpState state, List<Detection> detections, string ip, string rule, IncidentSeverity severity,
        string detail, DateTimeOffset now, TimeSpan cooldown)
    {
        if (state.FiredAt.TryGetValue(rule, out var last) && now - last < cooldown) return;
        if (detections.Any(x => x.Rule == rule)) return;
        state.FiredAt[rule] = now;
        detections.Add(new Detection(ip, rule, severity, detail, true));
    }

    private static string Truncate(string value, int max) => value.Length <= max ? value : value[..max] + "…";

    private sealed class IpState
    {
        public DateTimeOffset LastSeen;
        public readonly Queue<DateTimeOffset> AuthFailures = new();
        public readonly Queue<DateTimeOffset> NotFound = new();
        public readonly Queue<DateTimeOffset> RateLimited = new();
        public readonly Dictionary<string, DateTimeOffset> Codes = new(StringComparer.Ordinal);
        public readonly Dictionary<string, DateTimeOffset> FiredAt = new(StringComparer.Ordinal);
    }
}
