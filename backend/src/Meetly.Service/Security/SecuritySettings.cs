using System.Text.Json.Serialization;

namespace Meetly.Service.Security;

[JsonConverter(typeof(JsonStringEnumConverter<SecurityMode>))]
public enum SecurityMode
{
    /// <summary>Chỉ ghi sự cố và báo Discord; không tự chặn IP (lệnh chặn tay vẫn có hiệu lực).</summary>
    Observe,
    /// <summary>Ghi sự cố, báo Discord và tự chặn IP vi phạm.</summary>
    Enforce
}

/// <summary>Ngưỡng phát hiện bất thường; admin sửa được trên trang quản trị, lưu trong DB.</summary>
public sealed record SecuritySettings
{
    public SecurityMode Mode { get; init; } = SecurityMode.Observe;

    /// <summary>Số lần sai mật khẩu (401 ở trang đăng nhập event hoặc admin) trong cửa sổ để coi là dò mật khẩu.</summary>
    public int AuthFailures { get; init; } = 8;
    public int AuthWindowMinutes { get; init; } = 10;

    /// <summary>Số lần 404 ở route có mã event trong cửa sổ để coi là dò mã event.</summary>
    public int NotFound { get; init; } = 20;
    public int NotFoundWindowMinutes { get; init; } = 5;

    /// <summary>Số mã event khác nhau một IP chạm tới trong cửa sổ.</summary>
    public int DistinctCodes { get; init; } = 30;
    public int DistinctCodesWindowMinutes { get; init; } = 10;

    /// <summary>Số lần bị rate limit (429) trong cửa sổ.</summary>
    public int RateLimited { get; init; } = 20;
    public int RateLimitedWindowMinutes { get; init; } = 5;

    /// <summary>Gọi đường dẫn của công cụ quét lỗ hổng (/.env, /wp-admin...) là vi phạm ngay.</summary>
    public bool DetectScanners { get; init; } = true;

    /// <summary>Số lỗi 5xx toàn hệ thống trong một phút để báo sự cố máy chủ.</summary>
    public int ServerErrorsPerMinute { get; init; } = 20;

    /// <summary>Không báo lại cùng một IP và luật trong khoảng này.</summary>
    public int AlertCooldownMinutes { get; init; } = 10;

    /// <summary>Thời gian chặn theo số lần đã bị tự chặn trong 7 ngày: lần 1, lần 2, lần 3 trở đi.</summary>
    public int[] BlockMinutes { get; init; } = [15, 60, 1440];

    /// <summary>Báo cả mức cảnh báo lên Discord; tắt thì chỉ báo sự cố nghiêm trọng và lệnh chặn.</summary>
    public bool NotifyWarnings { get; init; } = true;

    /// <summary>Gửi báo cáo tổng hợp hằng ngày lên Discord (8 giờ sáng giờ Việt Nam).</summary>
    public bool DailyDigest { get; init; } = true;

    /// <summary>Đưa mọi giá trị về khoảng hợp lý để admin nhập nhầm không làm hỏng việc phát hiện.</summary>
    public SecuritySettings Normalize() => this with
    {
        AuthFailures = Math.Clamp(AuthFailures, 3, 1000),
        AuthWindowMinutes = Math.Clamp(AuthWindowMinutes, 1, 120),
        NotFound = Math.Clamp(NotFound, 5, 5000),
        NotFoundWindowMinutes = Math.Clamp(NotFoundWindowMinutes, 1, 120),
        DistinctCodes = Math.Clamp(DistinctCodes, 5, 5000),
        DistinctCodesWindowMinutes = Math.Clamp(DistinctCodesWindowMinutes, 1, 120),
        RateLimited = Math.Clamp(RateLimited, 3, 5000),
        RateLimitedWindowMinutes = Math.Clamp(RateLimitedWindowMinutes, 1, 120),
        ServerErrorsPerMinute = Math.Clamp(ServerErrorsPerMinute, 1, 100000),
        AlertCooldownMinutes = Math.Clamp(AlertCooldownMinutes, 1, 1440),
        BlockMinutes = BlockMinutes is { Length: > 0 }
            ? BlockMinutes.Take(5).Select(x => Math.Clamp(x, 1, 60 * 24 * 30)).ToArray()
            : [15, 60, 1440],
    };
}

/// <summary>Cấu hình từ biến môi trường (`Security__DiscordWebhookUrl`, `Security__AdminUrl`).</summary>
public sealed class SecurityOptions
{
    public const string SectionName = "Security";

    /// <summary>Webhook Discord nhận cảnh báo; bỏ trống thì không gửi.</summary>
    public string? DiscordWebhookUrl { get; set; }

    /// <summary>Địa chỉ trang admin để gắn link trong tin Discord, VD https://meetly-soon.vercel.app/admin.</summary>
    public string? AdminUrl { get; set; }
}
