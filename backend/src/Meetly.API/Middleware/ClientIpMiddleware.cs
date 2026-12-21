using System.Net;

namespace Meetly.API.Middleware;

/// <summary>
/// Lấy IP thật của client từ một header do proxy tin cậy gắn (VD `CF-Connecting-IP` của Cloudflare đứng trước Render).
/// Render chỉ nối thêm vào X-Forwarded-For chứ không xoá giá trị client tự gửi, nên không dựa vào header đó được.
/// Chỉ bật (`ForwardedHeaders:ClientIpHeader`) khi mọi request bắt buộc đi qua proxy đó, nếu không client tự giả IP.
/// </summary>
public sealed class ClientIpMiddleware(RequestDelegate next, string header)
{
    public Task InvokeAsync(HttpContext context)
    {
        if (context.Request.Headers.TryGetValue(header, out var values))
        {
            var first = values.ToString().Split(',', 2)[0].Trim();
            if (IPAddress.TryParse(first, out var address)) context.Connection.RemoteIpAddress = address;
        }
        return next(context);
    }
}
