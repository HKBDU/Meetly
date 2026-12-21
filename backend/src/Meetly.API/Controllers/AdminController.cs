using Meetly.API.Extensions;
using Meetly.Contract.DTOs.Common;
using Meetly.Service.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meetly.API.Controllers;

public sealed record AdminLoginRequest(string? Password);
public sealed record AcknowledgeResult(int Updated);

/// <summary>Trang quản trị: lưu lượng, IP, sự cố bảo mật, cài đặt và quản lý event. Chỉ token SiteAdmin dùng được.</summary>
[ApiController]
[Route("api/v1/admin")]
[Authorize(Policy = JwtExtensions.SiteAdminPolicy)]
public sealed class AdminController(IAdminService service, ISiteAdminAuth auth) : ControllerBase
{
    public override OkObjectResult Ok(object? value)
    {
        Response.Headers.CacheControl = "no-store";
        return base.Ok(value);
    }

    private OkObjectResult Done<T>(T value, string message = "OK") => Ok(ApiResponse<T>.Success(200, message, value));

    [AllowAnonymous]
    [HttpPost("auth/login")]
    [EnableRateLimiting(RateLimitingExtensions.AdminLoginPolicy)]
    public IActionResult Login([FromBody] AdminLoginRequest request) =>
        Done(auth.Login(request.Password), "Signed in");

    [HttpGet("auth/me")]
    public IActionResult Me() => Done(new { role = SiteAdminOptions.Role, ip = CallerIp() });

    private string? CallerIp() =>
        HttpContext.Connection.RemoteIpAddress is { } address ? IpBlocklist.Normalize(address).ToString() : null;

    [HttpGet("overview")]
    public async Task<IActionResult> Overview([FromQuery] int hours = 24, CancellationToken ct = default) =>
        Done(await service.OverviewAsync(hours, ct) with { YourIp = CallerIp() });

    [HttpGet("routes")]
    public async Task<IActionResult> Routes([FromQuery] int hours = 24, CancellationToken ct = default) =>
        Done(await service.RoutesAsync(hours, ct));

    [HttpGet("ips")]
    public async Task<IActionResult> Ips([FromQuery] int hours = 24, [FromQuery] string? q = null, CancellationToken ct = default) =>
        Done(await service.IpsAsync(hours, q, ct));

    [HttpGet("ips/{ip}")]
    public async Task<IActionResult> Ip(string ip, CancellationToken ct) =>
        Done(await service.IpDetailAsync(ip, ct));

    [HttpPost("ips/{ip}/unblock")]
    public async Task<IActionResult> Unblock(string ip, CancellationToken ct) =>
        Done(new AcknowledgeResult(await service.UnblockAsync(ip, ct)), "Unblocked");

    [HttpGet("ip-rules")]
    public async Task<IActionResult> Rules(CancellationToken ct) =>
        Done(await service.RulesAsync(ct));

    [HttpPost("ip-rules")]
    public async Task<IActionResult> AddRule([FromBody] CreateIpRuleRequest request, CancellationToken ct) =>
        Done(await service.AddRuleAsync(request, HttpContext.Connection.RemoteIpAddress, ct), "Rule added");

    [HttpDelete("ip-rules/{id:guid}")]
    public async Task<IActionResult> DeleteRule(Guid id, CancellationToken ct)
    {
        await service.DeleteRuleAsync(id, ct);
        return Done<object?>(null, "Rule removed");
    }

    [HttpGet("incidents")]
    public async Task<IActionResult> Incidents([FromQuery] bool open = false, CancellationToken ct = default) =>
        Done(await service.IncidentsAsync(open, ct));

    [HttpPost("incidents/{id:guid}/ack")]
    public async Task<IActionResult> Acknowledge(Guid id, CancellationToken ct) =>
        Done(new AcknowledgeResult(await service.AcknowledgeAsync(id, ct)));

    [HttpPost("incidents/ack-all")]
    public async Task<IActionResult> AcknowledgeAll(CancellationToken ct) =>
        Done(new AcknowledgeResult(await service.AcknowledgeAsync(null, ct)));

    [HttpGet("settings")]
    public async Task<IActionResult> Settings(CancellationToken ct) =>
        Done(await service.SettingsAsync(ct));

    [HttpPut("settings")]
    public async Task<IActionResult> SaveSettings([FromBody] SecuritySettings settings, CancellationToken ct) =>
        Done(await service.SaveSettingsAsync(settings, ct), "Settings saved");

    [HttpPost("discord/test")]
    public IActionResult TestDiscord() =>
        service.SendTestAlert()
            ? Done<object?>(null, "Test alert queued")
            : StatusCode(409, ApiResponse<object?>.Failure(409, "Discord webhook is not configured."));

    [HttpGet("events")]
    public async Task<IActionResult> Events([FromQuery] string? q = null, [FromQuery] string? status = null,
        [FromQuery] string? cursor = null, [FromQuery] string? dir = null, [FromQuery] int pageSize = 20, CancellationToken ct = default) =>
        Done(await service.EventsAsync(q, status, cursor, dir, pageSize, ct));

    [HttpPost("events/delete")]
    public async Task<IActionResult> DeleteEvents([FromBody] DeleteEventsRequest request, CancellationToken ct = default) =>
        Done(new { deleted = await service.DeleteEventsAsync(request?.Codes ?? [], ct) }, "Events deleted");

    [HttpDelete("events/{shortCode}")]
    public async Task<IActionResult> DeleteEvent(string shortCode, CancellationToken ct)
    {
        await service.DeleteEventAsync(shortCode, ct);
        return Done<object?>(null, "Event deleted");
    }
}
