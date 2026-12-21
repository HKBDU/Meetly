namespace Meetly.Service.Security;

/// <summary>Thông tin tối thiểu của một request đã xử lý xong, để đếm và phát hiện bất thường.</summary>
public sealed record RequestSample(
    DateTimeOffset At,
    string Ip,
    string Method,
    /// <summary>Route dạng mẫu, VD "api/v1/events/{shortCode}"; "(unmatched)" khi không khớp route nào.</summary>
    string Route,
    string Path,
    string? ShortCode,
    int Status,
    int DurationMs,
    bool Blocked);

public static class RouteNames
{
    public const string Unmatched = "(unmatched)";
    public const string Blocked = "(blocked)";
}
