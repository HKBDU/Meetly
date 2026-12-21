using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Channels;
using Meetly.Repository.Entity;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Meetly.Service.Security;

public sealed record DiscordField(string Name, string Value, bool Inline = true);

public sealed record DiscordAlert(
    string Title,
    string Description,
    IncidentSeverity Severity,
    IReadOnlyList<DiscordField> Fields,
    /// <summary>Đường dẫn tương đối trong trang admin, VD "ips/1.2.3.4"; null thì trỏ về trang tổng quan.</summary>
    string? AdminPath = null,
    /// <summary>Tin đánh dấu vàng/xanh thay cho màu theo mức độ (VD tin "đã chặn", báo cáo ngày).</summary>
    int? Color = null);

public interface IDiscordNotifier
{
    bool IsConfigured { get; }
    /// <summary>Xếp tin để gửi nền; false nếu chưa cấu hình webhook hoặc hàng đợi đầy.</summary>
    bool Enqueue(DiscordAlert alert);
}

/// <summary>Gửi tin Discord qua webhook, ở luồng nền để request không phải chờ Discord.</summary>
public sealed class DiscordNotifier(
    IHttpClientFactory httpClientFactory,
    IOptions<SecurityOptions> options,
    ILogger<DiscordNotifier> logger) : BackgroundService, IDiscordNotifier
{
    public const string HttpClientName = "discord";
    public const int ColorInfo = 0x5B8DEF;
    public const int ColorWarning = 0xF5A524;
    public const int ColorCritical = 0xE5484D;
    public const int ColorBlocked = 0x8E4EC6;

    /// <summary>Webhook cho ~30 tin/phút; giữ khoảng cách để không bị Discord trả 429.</summary>
    private static readonly TimeSpan MinGap = TimeSpan.FromSeconds(2.2);
    /// <summary>Nhiều tin dồn cùng lúc (bị tấn công từ nhiều IP) thì gộp thành một tin tổng hợp.</summary>
    private const int BatchAbove = 3;
    private const int MaxRetries = 3;

    private readonly Channel<DiscordAlert> _channel = Channel.CreateBounded<DiscordAlert>(
        new BoundedChannelOptions(500) { FullMode = BoundedChannelFullMode.DropWrite, SingleReader = true });

    public bool IsConfigured => IsValidWebhook(options.Value.DiscordWebhookUrl);

    public bool Enqueue(DiscordAlert alert)
    {
        if (!IsConfigured) return false;
        if (_channel.Writer.TryWrite(alert)) return true;
        logger.LogWarning("Discord queue is full, dropping alert {Title}", alert.Title);
        return false;
    }

    /// <summary>Chỉ nhận webhook chính chủ của Discord, để không ai cấu hình nhầm gửi dữ liệu ra nơi khác.</summary>
    public static bool IsValidWebhook(string? url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var uri)
        && uri.Scheme == Uri.UriSchemeHttps
        && (uri.Host is "discord.com" or "discordapp.com" or "canary.discord.com" or "ptb.discord.com")
        && uri.AbsolutePath.StartsWith("/api/webhooks/", StringComparison.Ordinal);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var batch = new List<DiscordAlert>();
        try
        {
            while (await _channel.Reader.WaitToReadAsync(stoppingToken))
            {
                batch.Clear();
                while (batch.Count < 25 && _channel.Reader.TryRead(out var alert)) batch.Add(alert);

                var payload = batch.Count > BatchAbove ? BuildDigest(batch) : null;
                if (payload is not null)
                    await SendAsync(payload, stoppingToken);
                else
                    foreach (var alert in batch)
                    {
                        await SendAsync(BuildPayload([alert]), stoppingToken);
                        await Task.Delay(MinGap, stoppingToken);
                    }

                await Task.Delay(MinGap, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    public object BuildPayload(IReadOnlyList<DiscordAlert> alerts) => new
    {
        username = "Meetly Security",
        allowed_mentions = new { parse = Array.Empty<string>() },
        embeds = alerts.Select(alert => new
        {
            title = Clip(alert.Title, 256),
            description = Clip(alert.Description, 2000),
            url = AdminLink(alert.AdminPath),
            color = alert.Color ?? ColorFor(alert.Severity),
            timestamp = DateTimeOffset.UtcNow.ToString("O"),
            fields = alert.Fields.Take(25).Select(field => new
            {
                name = Clip(field.Name, 256),
                value = Clip(string.IsNullOrWhiteSpace(field.Value) ? "-" : field.Value, 1024),
                inline = field.Inline
            })
        })
    };

    private object BuildDigest(IReadOnlyList<DiscordAlert> alerts)
    {
        var worst = alerts.Max(x => x.Severity);
        var lines = alerts.Take(20).Select(alert => $"• **{alert.Title}**: {Clip(alert.Description, 150)}");
        var more = alerts.Count > 20 ? $"\n…and {alerts.Count - 20} more" : string.Empty;
        return BuildPayload([new DiscordAlert(
            $"{alerts.Count} security alerts at once",
            string.Join('\n', lines) + more,
            worst,
            [],
            "incidents")]);
    }

    private string? AdminLink(string? path)
    {
        var baseUrl = options.Value.AdminUrl?.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(baseUrl) || !Uri.TryCreate(baseUrl, UriKind.Absolute, out _)) return null;
        return path is null ? baseUrl : $"{baseUrl}/{path.TrimStart('/')}";
    }

    private async Task SendAsync(object payload, CancellationToken cancellationToken)
    {
        var url = options.Value.DiscordWebhookUrl;
        if (!IsValidWebhook(url)) return;
        var client = httpClientFactory.CreateClient(HttpClientName);

        for (var attempt = 0; attempt <= MaxRetries; attempt++)
        {
            try
            {
                using var response = await client.PostAsJsonAsync(url, payload, cancellationToken);
                if (response.IsSuccessStatusCode) return;
                if (response.StatusCode == HttpStatusCode.TooManyRequests && attempt < MaxRetries)
                {
                    await Task.Delay(await RetryAfterAsync(response, cancellationToken), cancellationToken);
                    continue;
                }
                if ((int)response.StatusCode >= 500 && attempt < MaxRetries)
                {
                    await Task.Delay(TimeSpan.FromSeconds(2 << attempt), cancellationToken);
                    continue;
                }
                // Không ghi URL webhook vào log: nó là bí mật
                logger.LogWarning("Discord webhook rejected an alert with status {Status}", (int)response.StatusCode);
                return;
            }
            catch (HttpRequestException exception) when (attempt < MaxRetries)
            {
                logger.LogWarning("Sending Discord alert failed (attempt {Attempt}): {Message}", attempt + 1, exception.Message);
                await Task.Delay(TimeSpan.FromSeconds(2 << attempt), cancellationToken);
            }
            catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested && attempt < MaxRetries)
            {
                await Task.Delay(TimeSpan.FromSeconds(2 << attempt), cancellationToken);
            }
        }
        logger.LogWarning("Giving up sending a Discord alert");
    }

    private static async Task<TimeSpan> RetryAfterAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        if (response.Headers.RetryAfter?.Delta is { } delta) return Cap(delta);
        try
        {
            using var body = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
            if (body.RootElement.TryGetProperty("retry_after", out var seconds) && seconds.TryGetDouble(out var value))
                return Cap(TimeSpan.FromSeconds(value));
        }
        catch (JsonException)
        {
        }
        return TimeSpan.FromSeconds(5);

        static TimeSpan Cap(TimeSpan value) => value < TimeSpan.FromSeconds(1) ? TimeSpan.FromSeconds(1) : value > TimeSpan.FromMinutes(1) ? TimeSpan.FromMinutes(1) : value;
    }

    private static int ColorFor(IncidentSeverity severity) => severity switch
    {
        IncidentSeverity.Critical => ColorCritical,
        IncidentSeverity.Warning => ColorWarning,
        _ => ColorInfo
    };

    private static string Clip(string value, int max) => value.Length <= max ? value : value[..(max - 1)] + "…";
}
