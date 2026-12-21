using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using Meetly.Repository.Entity;
using Meetly.Repository.Enum;
using Meetly.Repository.Security;
using Meetly.Service.Common;
using Meetly.Service.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace Meetly.Api.Tests;

internal sealed class ManualClock(DateTimeOffset now) : TimeProvider
{
    public DateTimeOffset Now { get; set; } = now;
    public override DateTimeOffset GetUtcNow() => Now;
    public void Advance(TimeSpan by) => Now += by;
}

internal sealed class FakeSecurityRepository : ISecurityRepository
{
    public List<IpRules> Rules { get; } = [];
    public List<SecurityIncidents> Incidents { get; } = [];
    public string? SettingsJson { get; set; }

    public Task SaveMinutesAsync(IReadOnlyList<RequestStatsMinute> stats, IReadOnlyList<IpActivityMinute> activity, CancellationToken cancellationToken) => Task.CompletedTask;
    public Task<List<TrafficBucket>> TrafficAsync(DateTimeOffset from, int bucketMinutes, CancellationToken cancellationToken) => Task.FromResult(new List<TrafficBucket>());
    public Task<List<RouteTotal>> TopRoutesAsync(DateTimeOffset from, int take, CancellationToken cancellationToken) => Task.FromResult(new List<RouteTotal>());
    public Task<List<IpTotal>> TopIpsAsync(DateTimeOffset from, string? search, int take, CancellationToken cancellationToken) => Task.FromResult(new List<IpTotal>());
    public Task<List<IpActivityMinute>> IpActivityAsync(string ip, DateTimeOffset from, CancellationToken cancellationToken) => Task.FromResult(new List<IpActivityMinute>());
    public TrafficShare Share { get; set; } = new(0, 0);
    public Task<TrafficShare> NonPublicShareAsync(DateTimeOffset from, CancellationToken cancellationToken) => Task.FromResult(Share);
    public Task<List<IpRules>> ActiveRulesAsync(DateTimeOffset now, CancellationToken cancellationToken) =>
        Task.FromResult(Rules.Where(x => x.ExpiresAt == null || x.ExpiresAt > now).ToList());
    public Task<List<IpRules>> ListRulesAsync(DateTimeOffset now, CancellationToken cancellationToken) => ActiveRulesAsync(now, cancellationToken);
    public Task AddRuleAsync(IpRules rule, CancellationToken cancellationToken) { Rules.Add(rule); return Task.CompletedTask; }
    public Task<bool> DeleteRuleAsync(Guid id, CancellationToken cancellationToken) => Task.FromResult(Rules.RemoveAll(x => x.Id == id) > 0);
    public Task<int> ExpireBlocksAsync(string value, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var matches = Rules.Where(x => x.Kind == IpRuleKind.Block && x.Value == value && (x.ExpiresAt == null || x.ExpiresAt > now)).ToList();
        matches.ForEach(x => x.ExpiresAt = now);
        return Task.FromResult(matches.Count);
    }
    public Task<int> CountAutoBlocksAsync(string ip, DateTimeOffset since, CancellationToken cancellationToken) =>
        Task.FromResult(Rules.Count(x => x.Value == ip && x.Source == IpRuleSource.Auto && x.CreatedAt >= since));
    public Task AddIncidentAsync(SecurityIncidents incident, CancellationToken cancellationToken) { Incidents.Add(incident); return Task.CompletedTask; }
    public Task<List<SecurityIncidents>> ListIncidentsAsync(bool onlyOpen, string? ip, int take, CancellationToken cancellationToken) => Task.FromResult(Incidents.ToList());
    public Task<int> CountOpenIncidentsAsync(CancellationToken cancellationToken) => Task.FromResult(Incidents.Count(x => x.AcknowledgedAt == null));
    public Task<int> CountIncidentsSinceAsync(DateTimeOffset since, CancellationToken cancellationToken) => Task.FromResult(Incidents.Count);
    public Task<int> AcknowledgeAsync(Guid? id, DateTimeOffset now, CancellationToken cancellationToken) => Task.FromResult(0);
    public Task<string?> GetSettingsJsonAsync(CancellationToken cancellationToken) => Task.FromResult(SettingsJson);
    public Task SaveSettingsJsonAsync(string json, DateTimeOffset now, CancellationToken cancellationToken) { SettingsJson = json; return Task.CompletedTask; }
    public Task PurgeAsync(DateTimeOffset minutesBefore, DateTimeOffset incidentsBefore, DateTimeOffset rulesExpiredBefore, CancellationToken cancellationToken) => Task.CompletedTask;
}

internal sealed class CapturingDiscord : IDiscordNotifier
{
    public List<DiscordAlert> Alerts { get; } = [];
    public bool IsConfigured => true;
    public bool Enqueue(DiscordAlert alert) { Alerts.Add(alert); return true; }
}

public class AnomalyDetectorTests
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 21, 8, 0, 0, TimeSpan.Zero);
    private static readonly SecuritySettings Settings = new();

    private static RequestSample Sample(int status, string route = "api/v1/events/{shortCode}", string? code = "ABC123",
        string ip = "203.0.113.7", int secondsAfter = 0, string path = "/api/v1/events/ABC123", bool blocked = false) =>
        new(T0.AddSeconds(secondsAfter), ip, "GET", route, path, code, status, 5, blocked);

    [Fact]
    public void FailedSignIns_TriggerBruteForce_AtTheThreshold()
    {
        var detector = new AnomalyDetector();
        const string route = "api/v1/events/{shortCode}/participants/access";

        for (var i = 0; i < Settings.AuthFailures - 1; i++)
            Assert.Empty(detector.Observe(Sample(401, route, secondsAfter: i), Settings));

        var detection = Assert.Single(detector.Observe(Sample(401, route, secondsAfter: 30), Settings));
        Assert.Equal(DetectionRules.AuthBruteForce, detection.Rule);
        Assert.Equal(IncidentSeverity.Critical, detection.Severity);
        Assert.True(detection.ShouldBlock);
    }

    [Fact]
    public void FailedSignIns_OutsideTheWindow_DoNotAddUp()
    {
        var detector = new AnomalyDetector();
        const string route = "api/v1/admin/auth/login";

        for (var i = 0; i < Settings.AuthFailures * 3; i++)
            Assert.Empty(detector.Observe(Sample(401, route, null, secondsAfter: i * 120), Settings));
    }

    [Fact]
    public void SameRule_IsNotReportedAgainDuringCooldown()
    {
        var detector = new AnomalyDetector();
        const string route = "api/v1/admin/auth/login";
        var fired = 0;
        for (var i = 0; i < 40; i++)
            fired += detector.Observe(Sample(401, route, null, secondsAfter: i), Settings).Count;

        Assert.Equal(1, fired);

        // Hết thời gian chờ, đợt dò mới lại được báo
        var later = Settings.AlertCooldownMinutes * 60 + 60;
        var again = Enumerable.Range(0, Settings.AuthFailures)
            .Sum(i => detector.Observe(Sample(401, route, null, secondsAfter: later + i), Settings).Count);
        Assert.Equal(1, again);
    }

    [Fact]
    public void ScannerPaths_AreFlaggedOnlyWhenNoRouteMatched()
    {
        var detector = new AnomalyDetector();

        Assert.Empty(detector.Observe(Sample(200, "api/v1/events/{shortCode}", path: "/api/v1/events/wp-admin"), Settings));
        var detection = Assert.Single(detector.Observe(Sample(404, RouteNames.Unmatched, null, path: "/.env"), Settings));
        Assert.Equal(DetectionRules.Scanner, detection.Rule);
    }

    [Theory]
    [InlineData("/.git/config", true)]
    [InlineData("/wp-login.php", true)]
    [InlineData("/index.php", true)]
    [InlineData("/vendor/phpunit/phpunit/src/Util/PHP/eval-stdin.php", true)]
    [InlineData("/favicon.ico", false)]
    [InlineData("/api/v1/stats", false)]
    public void ScannerPathList(string path, bool expected) =>
        Assert.Equal(expected, AnomalyDetector.IsScannerPath(path));

    [Fact]
    public void ManyUnknownCodes_AreReportedAsEnumeration()
    {
        var detector = new AnomalyDetector();
        var all = Enumerable.Range(0, Settings.NotFound)
            .SelectMany(i => detector.Observe(Sample(404, code: $"C{i:00000}", secondsAfter: i), Settings))
            .ToList();

        Assert.Contains(all, x => x.Rule == DetectionRules.CodeEnumeration);
    }

    [Fact]
    public void ManyDistinctCodes_AreReportedEvenWhenTheyExist()
    {
        var detector = new AnomalyDetector();
        var all = Enumerable.Range(0, Settings.DistinctCodes)
            .SelectMany(i => detector.Observe(Sample(200, code: $"D{i:00000}", secondsAfter: i), Settings))
            .ToList();

        Assert.Equal(DetectionRules.CodeEnumeration, Assert.Single(all).Rule);
    }

    [Fact]
    public void RepeatedRateLimits_AreReported()
    {
        var detector = new AnomalyDetector();
        var all = Enumerable.Range(0, Settings.RateLimited)
            .SelectMany(i => detector.Observe(Sample(429, code: null, secondsAfter: i), Settings))
            .ToList();

        Assert.Equal(DetectionRules.RateLimited, Assert.Single(all).Rule);
    }

    [Fact]
    public void ServerErrorSpike_IsASystemIncidentWithoutIp()
    {
        var detector = new AnomalyDetector();
        var all = Enumerable.Range(0, Settings.ServerErrorsPerMinute)
            .SelectMany(i => detector.Observe(Sample(500, ip: $"198.51.100.{i}", secondsAfter: i), Settings))
            .ToList();

        var detection = Assert.Single(all);
        Assert.Equal(DetectionRules.ServerErrors, detection.Rule);
        Assert.Null(detection.Ip);
        Assert.False(detection.ShouldBlock);
    }

    [Fact]
    public void Prune_ForgetsIdleIps()
    {
        var detector = new AnomalyDetector();
        detector.Observe(Sample(200), Settings);

        detector.Prune(T0.AddHours(3));

        Assert.Equal(0, detector.TrackedIps);
    }
}

public class IpBlocklistTests
{
    private static readonly ManualClock Clock = new(new DateTimeOffset(2026, 12, 21, 8, 0, 0, TimeSpan.Zero));

    [Theory]
    [InlineData("203.0.113.7", true)]
    [InlineData("2001:db8::1", true)]
    [InlineData("10.192.4.8", false)]
    [InlineData("172.20.0.1", false)]
    [InlineData("172.32.0.1", true)]
    [InlineData("192.168.1.1", false)]
    [InlineData("100.64.0.1", false)]
    [InlineData("127.0.0.1", false)]
    [InlineData("::1", false)]
    [InlineData("fd00::1", false)]
    [InlineData("fe80::1", false)]
    [InlineData("::ffff:10.0.0.1", false)]
    [InlineData("unknown", false)]
    public void IsPublic_SeparatesClientsFromProxies(string ip, bool expected)
    {
        Assert.Equal(expected, IpBlocklist.IsPublic(ip));
        // Mẫu regex dùng trong SQL phải khớp đúng các dải đó
        // IP được chuẩn hoá trước khi lưu (::ffff:10.0.0.1 thành 10.0.0.1)
        var stored = IPAddress.TryParse(ip, out var address) ? IpBlocklist.Normalize(address).ToString() : ip;
        Assert.Equal(!expected, stored == "unknown" || System.Text.RegularExpressions.Regex.IsMatch(stored, SecurityRepository.NonPublicPattern));
    }

    private static IpRules Rule(string value, IpRuleKind kind = IpRuleKind.Block, DateTimeOffset? expires = null) =>
        new() { Id = Guid.NewGuid(), Value = value, Kind = kind, Source = IpRuleSource.Manual, Reason = "test", CreatedAt = Clock.Now, ExpiresAt = expires };

    [Fact]
    public void BlocksSingleAddressesAndRanges()
    {
        var list = new IpBlocklist(Clock);
        list.Replace([Rule("203.0.113.7"), Rule("198.51.100.0/24"), Rule("2001:db8::/32")]);

        Assert.Equal(IpVerdict.Blocked, list.Check("203.0.113.7"));
        Assert.Equal(IpVerdict.Blocked, list.Check("198.51.100.200"));
        Assert.Equal(IpVerdict.Blocked, list.Check("2001:db8::1"));
        Assert.Equal(IpVerdict.None, list.Check("203.0.113.8"));
    }

    [Fact]
    public void AllowWinsOverBlock()
    {
        var list = new IpBlocklist(Clock);
        list.Replace([Rule("198.51.100.0/24"), Rule("198.51.100.5", IpRuleKind.Allow)]);

        Assert.Equal(IpVerdict.Allowed, list.Check("198.51.100.5"));
        Assert.Equal(IpVerdict.Blocked, list.Check("198.51.100.6"));
    }

    [Fact]
    public void ExpiredRulesStopApplying()
    {
        var list = new IpBlocklist(Clock);
        list.Add(Rule("203.0.113.7", expires: Clock.Now.AddMinutes(15)));
        Assert.Equal(IpVerdict.Blocked, list.Check("203.0.113.7"));

        var later = new IpBlocklist(new ManualClock(Clock.Now.AddMinutes(16)));
        later.Add(Rule("203.0.113.7", expires: Clock.Now.AddMinutes(15)));
        Assert.Equal(IpVerdict.None, later.Check("203.0.113.7"));
    }

    [Fact]
    public void Ipv4MappedAddressesMatchIpv4Rules()
    {
        var list = new IpBlocklist(Clock);
        list.Add(Rule("203.0.113.7"));

        Assert.Equal(IpVerdict.Blocked, list.Check(IPAddress.Parse("::ffff:203.0.113.7")));
    }

    [Theory]
    [InlineData(" 203.0.113.7 ", "203.0.113.7")]
    [InlineData("203.0.113.7/32", "203.0.113.7")]
    [InlineData("::ffff:203.0.113.7", "203.0.113.7")]
    [InlineData("10.0.0.0/8", "10.0.0.0/8")]
    [InlineData("10.0.0.1/8", null)]
    [InlineData("not-an-ip", null)]
    [InlineData("", null)]
    public void Canonical(string input, string? expected) =>
        Assert.Equal(expected, IpBlocklist.Canonical(input));
}

public class SecurityResponseTests
{
    private static readonly ManualClock Clock = new(new DateTimeOffset(2026, 12, 21, 8, 0, 0, TimeSpan.Zero));

    private static (SecurityMonitor Monitor, FakeSecurityRepository Repository, IpBlocklist Blocklist, CapturingDiscord Discord, SecuritySettingsStore Store) Build()
    {
        var repository = new FakeSecurityRepository();
        var services = new ServiceCollection().AddSingleton<ISecurityRepository>(repository).BuildServiceProvider();
        var blocklist = new IpBlocklist(Clock);
        var discord = new CapturingDiscord();
        var store = new SecuritySettingsStore();
        var monitor = new SecurityMonitor(services.GetRequiredService<IServiceScopeFactory>(), blocklist, store, discord, Clock,
            NullLogger<SecurityMonitor>.Instance);
        return (monitor, repository, blocklist, discord, store);
    }

    private static readonly Detection Attack = new("203.0.113.7", DetectionRules.AuthBruteForce, IncidentSeverity.Critical, "8 failed sign-ins", true);

    [Fact]
    public async Task ObserveMode_RecordsAndAlertsWithoutBlocking()
    {
        var (monitor, repository, blocklist, discord, _) = Build();

        await monitor.HandleAsync(Attack, CancellationToken.None);

        Assert.Single(repository.Incidents);
        Assert.Null(repository.Incidents[0].BlockedMinutes);
        Assert.Empty(repository.Rules);
        Assert.Equal(IpVerdict.None, blocklist.Check("203.0.113.7"));
        Assert.Contains("observe", Assert.Single(discord.Alerts).Fields.Single(x => x.Name == "Action").Value);
    }

    [Fact]
    public async Task EnforceMode_NeverBlocksProxyAddresses()
    {
        var (monitor, repository, blocklist, discord, store) = Build();
        await store.SaveAsync(repository, new SecuritySettings { Mode = SecurityMode.Enforce }, Clock.Now, CancellationToken.None);

        await monitor.HandleAsync(Attack with { Ip = "10.192.4.8" }, CancellationToken.None);

        Assert.Empty(repository.Rules);
        Assert.Equal(IpVerdict.None, blocklist.Check("10.192.4.8"));
        Assert.Contains("private or proxy IP", Assert.Single(repository.Incidents).Detail);
        Assert.Single(discord.Alerts);
    }

    [Fact]
    public async Task EnforceMode_BlocksLongerForRepeatOffenders()
    {
        var (monitor, repository, blocklist, discord, store) = Build();
        await store.SaveAsync(repository, new SecuritySettings { Mode = SecurityMode.Enforce }, Clock.Now, CancellationToken.None);

        await monitor.HandleAsync(Attack, CancellationToken.None);
        Assert.Equal(IpVerdict.Blocked, blocklist.Check("203.0.113.7"));
        Assert.Equal(15, repository.Incidents[^1].BlockedMinutes);

        Clock.Advance(TimeSpan.FromMinutes(20));
        blocklist.Replace(await repository.ActiveRulesAsync(Clock.Now, CancellationToken.None));
        await monitor.HandleAsync(Attack, CancellationToken.None);
        Assert.Equal(60, repository.Incidents[^1].BlockedMinutes);
        Assert.Equal(2, discord.Alerts.Count);
        Assert.StartsWith("Blocked", discord.Alerts[^1].Title);
    }

    [Fact]
    public async Task EnforceMode_NeverBlocksAllowedIps()
    {
        var (monitor, repository, blocklist, _, store) = Build();
        await store.SaveAsync(repository, new SecuritySettings { Mode = SecurityMode.Enforce }, Clock.Now, CancellationToken.None);
        blocklist.Add(new IpRules { Id = Guid.NewGuid(), Value = "203.0.113.7", Kind = IpRuleKind.Allow, Source = IpRuleSource.Manual, Reason = "office", CreatedAt = Clock.Now });

        await monitor.HandleAsync(Attack, CancellationToken.None);

        Assert.DoesNotContain(repository.Rules, x => x.Kind == IpRuleKind.Block);
    }

    [Fact]
    public async Task WarningsAreNotSentWhenTurnedOff()
    {
        var (monitor, repository, _, discord, store) = Build();
        await store.SaveAsync(repository, new SecuritySettings { NotifyWarnings = false }, Clock.Now, CancellationToken.None);

        await monitor.HandleAsync(Attack with { Severity = IncidentSeverity.Warning, Rule = DetectionRules.RateLimited }, CancellationToken.None);

        Assert.Single(repository.Incidents);
        Assert.Empty(discord.Alerts);
    }

    [Fact]
    public void Settings_AreClampedToSaneValues()
    {
        var settings = new SecuritySettings { AuthFailures = 0, BlockMinutes = [], ServerErrorsPerMinute = -5 }.Normalize();

        Assert.Equal(3, settings.AuthFailures);
        Assert.Equal([15, 60, 1440], settings.BlockMinutes);
        Assert.Equal(1, settings.ServerErrorsPerMinute);
    }

    private static AdminService Admin(FakeSecurityRepository repository, IpBlocklist blocklist, SecurityMonitor monitor) =>
        AdminWith(new FakeAdminEvents(), repository, blocklist, monitor);

    private static AdminService AdminWith(IAdminEventRepository events, FakeSecurityRepository repository, IpBlocklist blocklist, SecurityMonitor monitor) =>
        new(repository, events, blocklist, new SecuritySettingsStore(), new CapturingDiscord(), monitor,
            Options.Create(new AppOptions()), Clock);

    [Fact]
    public async Task Events_PageSizeOutsideTheMenu_FallsBackTo20()
    {
        var (monitor, repository, blocklist, _, _) = Build();
        var service = AdminWith(new FakeAdminEvents(), repository, blocklist, monitor);

        var page = await service.EventsAsync(null, null, null, null, 7, CancellationToken.None);

        Assert.Equal(20, page.PageSize);
    }

    [Fact]
    public async Task Events_KeysetPaging_WalksForwardAndBack()
    {
        var (monitor, repository, blocklist, _, _) = Build();
        var fake = new FakeAdminEvents();
        for (var i = 0; i < 25; i++) // E00 cũ nhất ... E24 mới nhất
            fake.Store.Add(new AdminEventRow(Guid.NewGuid(), $"E{i:00}", $"Event {i}",
                EventType.Dates, EventGranularity.Hours, EventStatus.Open, i, Clock.Now.AddMinutes(i), null));
        var service = AdminWith(fake, repository, blocklist, monitor);

        var pg1 = await service.EventsAsync(null, null, null, null, 10, CancellationToken.None);
        Assert.Equal("E24", pg1.Items[0].ShortCode);
        Assert.Equal("E15", pg1.Items[^1].ShortCode);
        Assert.NotNull(pg1.NextCursor);
        Assert.Null(pg1.PrevCursor);

        var pg2 = await service.EventsAsync(null, null, pg1.NextCursor, "next", 10, CancellationToken.None);
        Assert.Equal("E14", pg2.Items[0].ShortCode);
        Assert.Equal("E05", pg2.Items[^1].ShortCode);
        Assert.NotNull(pg2.NextCursor);
        Assert.NotNull(pg2.PrevCursor);

        var pg3 = await service.EventsAsync(null, null, pg2.NextCursor, "next", 10, CancellationToken.None);
        Assert.Equal(new[] { "E04", "E03", "E02", "E01", "E00" }, pg3.Items.Select(x => x.ShortCode));
        Assert.Null(pg3.NextCursor);
        Assert.NotNull(pg3.PrevCursor);

        // Quay lại từ trang 3: phải ra đúng trang 2
        var back2 = await service.EventsAsync(null, null, pg3.PrevCursor, "prev", 10, CancellationToken.None);
        Assert.Equal("E14", back2.Items[0].ShortCode);
        Assert.Equal("E05", back2.Items[^1].ShortCode);

        var back1 = await service.EventsAsync(null, null, back2.PrevCursor, "prev", 10, CancellationToken.None);
        Assert.Equal("E24", back1.Items[0].ShortCode);
        Assert.Null(back1.PrevCursor);
    }

    [Fact]
    public async Task DeleteEvents_RemovesEverySelected_Normalized()
    {
        var (monitor, repository, blocklist, _, _) = Build();
        var fake = new FakeAdminEvents();
        foreach (var code in new[] { "AAA111", "BBB222", "CCC333" })
            fake.Store.Add(new AdminEventRow(Guid.NewGuid(), code, code, EventType.Dates, EventGranularity.Hours, EventStatus.Open, 0, Clock.Now, null));
        var service = AdminWith(fake, repository, blocklist, monitor);

        var deleted = await service.DeleteEventsAsync(new[] { "aaa111", " bbb222 ", "ZZZ999" }, CancellationToken.None);

        Assert.Equal(2, deleted);
        Assert.Single(fake.Store);
        Assert.Equal("CCC333", fake.Store[0].ShortCode);
    }

    [Fact]
    public async Task DeleteEvents_RejectsEmptySelection()
    {
        var (monitor, repository, blocklist, _, _) = Build();
        var service = Admin(repository, blocklist, monitor);
        var error = await Assert.ThrowsAsync<AdminException>(() => service.DeleteEventsAsync([], CancellationToken.None));
        Assert.Equal(422, error.StatusCode);
    }

    [Theory]
    [InlineData("10.0.0.0/8", "block", "This range is too broad.")]
    [InlineData("nonsense", "block", "Enter an IP address or CIDR range.")]
    [InlineData("203.0.113.7", "maybe", "Kind must be 'block' or 'allow'.")]
    [InlineData("198.51.100.9", "block", "This would block your own IP address.")]
    [InlineData("10.192.4.8", "block", "This is a private or proxy address. Blocking it would block everyone behind the proxy.")]
    public async Task AddRule_RejectsUnsafeInput(string value, string kind, string message)
    {
        var (monitor, repository, blocklist, _, _) = Build();
        var service = Admin(repository, blocklist, monitor);

        var error = await Assert.ThrowsAsync<AdminException>(() =>
            service.AddRuleAsync(new CreateIpRuleRequest(value, kind, null, 60), IPAddress.Parse("198.51.100.9"), CancellationToken.None));

        Assert.Equal(422, error.StatusCode);
        Assert.Equal(message, error.Message);
        Assert.Empty(repository.Rules);
    }

    [Fact]
    public async Task AddRule_TakesEffectImmediately_AndUnblockLiftsIt()
    {
        var (monitor, repository, blocklist, _, _) = Build();
        var service = Admin(repository, blocklist, monitor);

        var rule = await service.AddRuleAsync(new CreateIpRuleRequest("203.0.113.7", "block", "spam", null), null, CancellationToken.None);
        Assert.Equal("manual", rule.Source);
        Assert.Null(rule.ExpiresAt);
        Assert.Equal(IpVerdict.Blocked, blocklist.Check("203.0.113.7"));

        Assert.Equal(1, await service.UnblockAsync("203.0.113.7", CancellationToken.None));
        Assert.Equal(IpVerdict.None, blocklist.Check("203.0.113.7"));
    }

    [Fact]
    public void FillTraffic_AddsEmptyBucketsBetweenData()
    {
        var from = new DateTimeOffset(2026, 12, 21, 8, 0, 0, TimeSpan.Zero);
        var points = AdminService.FillTraffic(
            [new TrafficBucket(from.AddMinutes(15), 2, 10, 50), new TrafficBucket(from.AddMinutes(15), 4, 3, 9)],
            from, from.AddMinutes(45), 15);

        Assert.Equal(4, points.Count);
        Assert.Equal(0, points[0].Success);
        Assert.Equal(10, points[1].Success);
        Assert.Equal(3, points[1].ClientErrors);
    }

    private sealed class FakeAdminEvents : IAdminEventRepository
    {
        public List<AdminEventRow> Store { get; } = [];
        public List<IReadOnlyCollection<string>> DeletedBatches { get; } = [];

        private IEnumerable<AdminEventRow> Filtered(string? search, Repository.Enum.EventStatus? status)
        {
            var q = Store.AsEnumerable();
            if (status is not null) q = q.Where(x => x.Status == status);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = search.Trim();
                q = q.Where(x => x.ShortCode == term.ToUpperInvariant() || x.Title.Contains(term, StringComparison.OrdinalIgnoreCase));
            }
            return q;
        }

        private static int Compare(AdminEventRow a, EventKeyset b) =>
            a.CreatedAt != b.CreatedAt ? a.CreatedAt.CompareTo(b.CreatedAt) : a.Id.CompareTo(b.Id);

        public Task<int> CountFilteredAsync(string? search, Repository.Enum.EventStatus? status, CancellationToken cancellationToken) =>
            Task.FromResult(Filtered(search, status).Count());

        public Task<List<AdminEventRow>> PageAsync(string? search, Repository.Enum.EventStatus? status, EventKeyset? cursor, bool forward, int take, CancellationToken cancellationToken)
        {
            var q = Filtered(search, status);
            var rows = forward
                ? q.Where(x => cursor is null || Compare(x, cursor) < 0).OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id)
                : q.Where(x => cursor is not null && Compare(x, cursor) > 0).OrderBy(x => x.CreatedAt).ThenBy(x => x.Id);
            return Task.FromResult(rows.Take(take).ToList());
        }

        public Task<AdminEventCounts> CountAsync(DateTimeOffset now, CancellationToken cancellationToken) =>
            Task.FromResult(new AdminEventCounts(Store.Count, 0, 0, 0, 0, 0));

        public Task<int> DeleteAsync(IReadOnlyCollection<string> shortCodes, CancellationToken cancellationToken)
        {
            DeletedBatches.Add(shortCodes);
            return Task.FromResult(Store.RemoveAll(x => shortCodes.Contains(x.ShortCode)));
        }
    }
}

public class DiscordNotifierTests
{
    [Theory]
    [InlineData("https://discord.com/api/webhooks/123/abc", true)]
    [InlineData("https://discordapp.com/api/webhooks/123/abc", true)]
    [InlineData("http://discord.com/api/webhooks/123/abc", false)]
    [InlineData("https://evil.example/api/webhooks/123/abc", false)]
    [InlineData("https://discord.com/channels/1/2", false)]
    [InlineData(null, false)]
    public void OnlyRealDiscordWebhooksAreAccepted(string? url, bool expected) =>
        Assert.Equal(expected, DiscordNotifier.IsValidWebhook(url));

    [Fact]
    public void Payload_DisablesMentions_AndLinksToTheAdminPage()
    {
        var notifier = new DiscordNotifier(new NoHttp(), Options.Create(new SecurityOptions { AdminUrl = "https://meetly.test/admin/" }),
            NullLogger<DiscordNotifier>.Instance);
        var alert = SecurityMonitor.AlertFor(
            new Detection("203.0.113.7", DetectionRules.Scanner, IncidentSeverity.Critical, "Probed /.env @everyone", true), 15, SecurityMode.Enforce);

        var json = JsonSerializer.Serialize(notifier.BuildPayload([alert]));
        using var document = JsonDocument.Parse(json);
        var embed = document.RootElement.GetProperty("embeds")[0];

        Assert.Equal(0, document.RootElement.GetProperty("allowed_mentions").GetProperty("parse").GetArrayLength());
        Assert.Equal("https://meetly.test/admin/ips/203.0.113.7", embed.GetProperty("url").GetString());
        Assert.Equal(DiscordNotifier.ColorBlocked, embed.GetProperty("color").GetInt32());
        Assert.Contains("15 min", json);
    }

    private sealed class NoHttp : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => throw new InvalidOperationException();
    }
}

public class AdminApiTests
{
    private const string Password = "correct horse battery staple";
    private const string AdminSecret = "site-admin-test-secret-0123456789abcdef";
    private const string EventSecret = "a-long-enough-test-secret-key-1234567890";

    private sealed class FixedIp(string ip) : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((context, nextMiddleware) =>
            {
                context.Connection.RemoteIpAddress = IPAddress.Parse(ip);
                return nextMiddleware(context);
            });
            next(app);
        };
    }

    private static WebApplicationFactory<Program> Factory(bool configured = true, string ip = "192.0.2.10", Action<IServiceProvider>? setup = null,
        string? clientIpHeader = null) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Production");
            builder.UseSetting("ConnectionStrings:DefaultConnection", "Host=127.0.0.1;Port=1;Database=none;Username=none;Password=none;Timeout=1");
            builder.UseSetting("JwtOptions:Issuer", "issuer");
            builder.UseSetting("JwtOptions:Audience", "audience");
            builder.UseSetting("JwtOptions:SecretKey", EventSecret);
            builder.UseSetting("JwtOptions:ExpirationMinutes", "60");
            if (configured)
            {
                builder.UseSetting("SiteAdmin:PasswordHash", SiteAdminAuth.HashPassword(Password));
                builder.UseSetting("SiteAdmin:JwtSecret", AdminSecret);
            }
            if (clientIpHeader is not null) builder.UseSetting("ForwardedHeaders:ClientIpHeader", clientIpHeader);
            builder.ConfigureServices(services => services.AddSingleton<IStartupFilter>(new FixedIp(ip)));
        });

    [Fact]
    public async Task AdminEndpoints_RequireASignIn()
    {
        await using var factory = Factory();
        var response = await factory.CreateClient().GetAsync("/api/v1/admin/auth/me");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task EventTokens_CannotOpenTheAdminPage()
    {
        await using var factory = Factory();
        var eventToken = new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(
            "issuer", "audience",
            [new Claim("Admin", "true"), new Claim(ClaimTypes.Role, SiteAdminOptions.Role)],
            expires: DateTime.UtcNow.AddMinutes(5),
            signingCredentials: new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(EventSecret)), SecurityAlgorithms.HmacSha256)));
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", eventToken);

        var response = await client.GetAsync("/api/v1/admin/auth/me");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task SignIn_WithTheRightPassword_OpensTheAdminApi()
    {
        await using var factory = Factory();
        var client = factory.CreateClient();

        var wrong = await client.PostAsJsonAsync("/api/v1/admin/auth/login", new { password = "nope" });
        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);

        var login = await client.PostAsJsonAsync("/api/v1/admin/auth/login", new { password = Password });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        using var body = JsonDocument.Parse(await login.Content.ReadAsStringAsync());
        var token = body.RootElement.GetProperty("value").GetProperty("accessToken").GetString();

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var me = await client.GetAsync("/api/v1/admin/auth/me");
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        Assert.Equal("no-store", me.Headers.CacheControl?.ToString());

        // Token admin không dùng được như token event
        var participant = await client.GetAsync("/api/v1/events/ABC123/participants/me");
        Assert.Equal(HttpStatusCode.Unauthorized, participant.StatusCode);
    }

    [Fact]
    public async Task SignIn_IsDisabledUntilConfigured()
    {
        await using var factory = Factory(configured: false);

        var response = await factory.CreateClient().PostAsJsonAsync("/api/v1/admin/auth/login", new { password = Password });

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
    }

    [Fact]
    public async Task SignIn_IsRateLimited()
    {
        await using var factory = Factory();
        var client = factory.CreateClient();

        HttpStatusCode last = 0;
        for (var i = 0; i < 6; i++)
            last = (await client.PostAsJsonAsync("/api/v1/admin/auth/login", new { password = "nope" })).StatusCode;

        Assert.Equal(HttpStatusCode.TooManyRequests, last);
    }

    [Fact]
    public async Task AdminConsole_IsNotLockedOutByTheGlobalRateLimit()
    {
        // Trần chung là 300/phút: admin phải vượt qua được để xem lúc đang bị tấn công
        await using var factory = Factory();
        var client = factory.CreateClient();
        var login = await client.PostAsJsonAsync("/api/v1/admin/auth/login", new { password = Password });
        using var body = JsonDocument.Parse(await login.Content.ReadAsStringAsync());
        var token = body.RootElement.GetProperty("value").GetProperty("accessToken").GetString();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);

        HttpStatusCode last = 0;
        for (var i = 0; i < 320; i++)
            last = (await client.GetAsync("/api/v1/admin/auth/me")).StatusCode;

        Assert.Equal(HttpStatusCode.OK, last);
    }

    [Fact]
    public async Task ClientIpHeader_ReplacesTheProxyAddress()
    {
        // Máy chủ thấy IP của proxy Render (10.x); IP thật nằm ở header Cloudflare gắn
        await using var factory = Factory(ip: "10.192.4.8", clientIpHeader: "CF-Connecting-IP");
        factory.Services.GetRequiredService<IpBlocklist>().Add(new IpRules
        {
            Id = Guid.NewGuid(),
            Value = "203.0.113.7",
            Kind = IpRuleKind.Block,
            Source = IpRuleSource.Manual,
            Reason = "test",
            CreatedAt = DateTimeOffset.UtcNow,
        });
        var client = factory.CreateClient();

        using var attacker = new HttpRequestMessage(HttpMethod.Get, "/api/v1/admin/auth/me");
        attacker.Headers.Add("CF-Connecting-IP", "203.0.113.7");
        Assert.Equal(HttpStatusCode.Forbidden, (await client.SendAsync(attacker)).StatusCode);

        using var someoneElse = new HttpRequestMessage(HttpMethod.Get, "/api/v1/admin/auth/me");
        someoneElse.Headers.Add("CF-Connecting-IP", "198.51.100.20");
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(someoneElse)).StatusCode);

        using var garbage = new HttpRequestMessage(HttpMethod.Get, "/api/v1/admin/auth/me");
        garbage.Headers.Add("CF-Connecting-IP", "not-an-ip");
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(garbage)).StatusCode);
    }

    [Fact]
    public async Task BlockedIps_GetForbiddenBeforeAnythingElse()
    {
        await using var factory = Factory(ip: "203.0.113.7");
        factory.Services.GetRequiredService<IpBlocklist>().Add(new IpRules
        {
            Id = Guid.NewGuid(),
            Value = "203.0.113.0/24",
            Kind = IpRuleKind.Block,
            Source = IpRuleSource.Manual,
            Reason = "test",
            CreatedAt = DateTimeOffset.UtcNow,
        });

        var response = await factory.CreateClient().GetAsync("/api/v1/stats");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(403, body.RootElement.GetProperty("code").GetInt32());
    }

    [Fact]
    public async Task HealthChecks_AreNeverBlocked()
    {
        await using var factory = Factory(ip: "203.0.113.7");
        factory.Services.GetRequiredService<IpBlocklist>().Add(new IpRules
        {
            Id = Guid.NewGuid(),
            Value = "203.0.113.7",
            Kind = IpRuleKind.Block,
            Source = IpRuleSource.Manual,
            Reason = "test",
            CreatedAt = DateTimeOffset.UtcNow,
        });

        var response = await factory.CreateClient().GetAsync("/health/live");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }
}
