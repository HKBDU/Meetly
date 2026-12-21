using System.Diagnostics;
using System.Text.Json;
using Meetly.Contract.DTOs.Common;
using Meetly.Service.Security;

namespace Meetly.API.Middleware;

/// <summary>
/// Đứng đầu pipeline: IP đang bị chặn nhận 403 ngay (kể cả SignalR), mọi request còn lại được
/// đo thời gian và đẩy cho <see cref="IRequestRecorder"/> để đếm và phát hiện bất thường.
/// IP lấy từ `RemoteIpAddress`, nên phải bật `ForwardedHeaders:Enabled` khi chạy sau proxy (Render).
/// </summary>
public sealed class SecurityMiddleware(RequestDelegate next, IpBlocklist blocklist, IRequestRecorder recorder, TimeProvider clock)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public async Task InvokeAsync(HttpContext context)
    {
        var path = context.Request.Path.Value ?? "/";
        // Dịch vụ ping giữ máy chủ thức gọi liên tục; không cần đếm
        if (path.StartsWith("/health", StringComparison.OrdinalIgnoreCase))
        {
            await next(context);
            return;
        }

        var address = context.Connection.RemoteIpAddress;
        var ip = address is null ? "unknown" : IpBlocklist.Normalize(address).ToString();

        if (blocklist.Check(address) == IpVerdict.Blocked)
        {
            recorder.Record(new RequestSample(clock.GetUtcNow(), ip, context.Request.Method, RouteNames.Blocked, path, null, 403, 0, true));
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            context.Response.ContentType = "application/json";
            context.Response.Headers.CacheControl = "no-store";
            await JsonSerializer.SerializeAsync(context.Response.Body,
                ApiResponse<object?>.Failure(StatusCodes.Status403Forbidden, "Access denied."), JsonOptions, context.RequestAborted);
            return;
        }

        var started = Stopwatch.GetTimestamp();
        try
        {
            await next(context);
        }
        finally
        {
            var route = (context.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText?.TrimStart('/') ?? RouteNames.Unmatched;
            // Kết nối SignalR sống hàng giờ; thời gian của nó không phải độ trễ
            var hub = path.StartsWith("/hubs/", StringComparison.OrdinalIgnoreCase);
            var duration = hub ? 0 : (int)Math.Min(Stopwatch.GetElapsedTime(started).TotalMilliseconds, int.MaxValue);
            var shortCode = context.Request.RouteValues.TryGetValue("shortCode", out var code) ? code?.ToString() : null;
            if (shortCode is { Length: > 0 and <= 12 }) shortCode = shortCode.ToUpperInvariant();
            else shortCode = null;

            recorder.Record(new RequestSample(clock.GetUtcNow(), ip, context.Request.Method, route.Length == 0 ? "/" : route,
                path.Length > 200 ? path[..200] : path, shortCode, context.Response.StatusCode, duration, false));
        }
    }
}
