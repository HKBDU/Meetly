using Meetly.API.Extensions;
using Meetly.API.Hubs;
using Meetly.API.Middleware;
using Meetly.API.Realtime;
using Meetly.API.Serialization;
using Meetly.Repository;
using Meetly.Repository.Availability;
using Meetly.Repository.EventScheduling;
using Meetly.Repository.Security;
using Meetly.Repository.Stats;
using Meetly.Repository.SuggestionSlots;
using Meetly.Service.Availability;
using Meetly.Service.Common;
using Meetly.Service.Email;
using Meetly.Service.EventScheduling;
using Meetly.Service.JwtService;
using Meetly.Service.Realtime;
using Meetly.Service.Security;
using Meetly.Service.Stats;
using Meetly.Service.SuggestionSlots;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.EntityFrameworkCore;
using StackExchange.Redis;

// `dotnet Meetly.API.dll hash-admin-password`: nhập mật khẩu admin từ stdin, in ra giá trị cho biến SiteAdmin__PasswordHash.
// Đọc từ stdin để mật khẩu không nằm trong lịch sử lệnh.
if (args is ["hash-admin-password", ..])
{
    Console.Error.Write("Admin password: ");
    var password = Console.ReadLine();
    if (string.IsNullOrWhiteSpace(password) || password.Length < 12)
    {
        Console.Error.WriteLine("Use at least 12 characters.");
        return 1;
    }
    Console.WriteLine(SiteAdminAuth.HashPassword(password));
    return 0;
}

var builder = WebApplication.CreateBuilder(args);

// Chặn body quá lớn ngay ở Kestrel (payload hợp lệ lớn nhất là lịch rảnh, vài chục KB)
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = InputLimits.MaxRequestBodyBytes);

builder.Services.AddControllers()
    .AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new TimeOnlyJsonConverter()));
var signalR = builder.Services.AddSignalR(options => options.MaximumReceiveMessageSize = 32 * 1024);
// Chạy nhiều instance thì cần backplane để broadcast tới client đang nối vào instance khác
var redisConnection = builder.Configuration.GetConnectionString("Redis");
if (!string.IsNullOrWhiteSpace(redisConnection))
    signalR.AddStackExchangeRedis(redisConnection, options => options.Configuration.ChannelPrefix = RedisChannel.Literal("meetly"));

// JSON heatmap lặp nhiều tên người nên nén rất tốt
builder.Services.AddResponseCompression(options =>
{
    options.EnableForHttps = true;
    options.Providers.Add<BrotliCompressionProvider>();
    options.Providers.Add<GzipCompressionProvider>();
});

var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
    ?? ["http://localhost:5173", "https://meetly-soon.vercel.app"];
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
    {
        policy.WithOrigins(allowedOrigins)
            .AllowAnyMethod()
            .AllowAnyHeader()
            .AllowCredentials();
    });
});

// Chỉ tin X-Forwarded-For khi thật sự chạy sau proxy, nếu không client tự giả IP để né rate limit
var useForwardedHeaders = builder.Configuration.GetValue<bool>("ForwardedHeaders:Enabled");
if (useForwardedHeaders)
{
    builder.Services.Configure<ForwardedHeadersOptions>(options =>
    {
        options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
        options.KnownNetworks.Clear();
        options.KnownProxies.Clear();
    });
}

builder.Services.AddMeetlyRateLimiting();
builder.Services.AddHttpContextAccessor();
builder.Services.Configure<AppOptions>(builder.Configuration.GetSection(AppOptions.SectionName));
builder.Services.Configure<BrevoOptions>(builder.Configuration.GetSection(BrevoOptions.SectionName));
builder.Services.AddHttpClient<IEmailService, BrevoEmailService>(client =>
    client.Timeout = TimeSpan.FromSeconds(15));

// Pool tái dùng instance DbContext giữa các request (AppDbContext không giữ state riêng)
builder.Services.AddDbContextPool<AppDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")
        ?? throw new InvalidOperationException("Connection string 'DefaultConnection' is missing.")));
builder.Services.AddHealthChecks().AddDbContextCheck<AppDbContext>();

builder.Services.AddSingleton<HeatmapBroadcaster>();
builder.Services.AddSingleton<BackgroundEmailQueue>();
builder.Services.AddSingleton<IEmailQueue>(provider => provider.GetRequiredService<BackgroundEmailQueue>());
builder.Services.AddHostedService(provider => provider.GetRequiredService<BackgroundEmailQueue>());

builder.Services.AddJwtService(builder.Configuration);

// Bảo mật: đếm request, phát hiện bất thường, chặn IP, báo Discord, trang quản trị
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.Configure<SiteAdminOptions>(builder.Configuration.GetSection(SiteAdminOptions.SectionName));
builder.Services.Configure<SecurityOptions>(builder.Configuration.GetSection(SecurityOptions.SectionName));
builder.Services.PostConfigure<SecurityOptions>(options =>
{
    if (!string.IsNullOrWhiteSpace(options.AdminUrl)) return;
    var frontend = builder.Configuration.GetSection(AppOptions.SectionName).Get<AppOptions>()?.FrontendBaseUrl;
    if (!string.IsNullOrWhiteSpace(frontend)) options.AdminUrl = $"{frontend.TrimEnd('/')}/admin";
});
builder.Services.AddHttpClient(DiscordNotifier.HttpClientName, client => client.Timeout = TimeSpan.FromSeconds(10));
builder.Services.AddSingleton<IpBlocklist>();
builder.Services.AddSingleton<SecuritySettingsStore>();
builder.Services.AddSingleton<DiscordNotifier>();
builder.Services.AddSingleton<IDiscordNotifier>(provider => provider.GetRequiredService<DiscordNotifier>());
builder.Services.AddHostedService(provider => provider.GetRequiredService<DiscordNotifier>());
builder.Services.AddSingleton<SecurityMonitor>();
builder.Services.AddSingleton<IRequestRecorder>(provider => provider.GetRequiredService<SecurityMonitor>());
builder.Services.AddHostedService(provider => provider.GetRequiredService<SecurityMonitor>());
builder.Services.AddSingleton<ISiteAdminAuth, SiteAdminAuth>();
builder.Services.AddScoped<ISecurityRepository, SecurityRepository>();
builder.Services.AddScoped<IAdminEventRepository, AdminEventRepository>();
builder.Services.AddScoped<IAdminService, AdminService>();

if (builder.Environment.IsDevelopment())
{
    builder.Services.AddEndpointsApiExplorer();
    builder.Services.AddSwaggerServices();
}

builder.Services.AddScoped<IAvailabilityRepository, AvailabilityRepository>();
builder.Services.AddScoped<IAvailabilityService, AvailabilityService>();
builder.Services.AddScoped<IEventRepository, EventRepository>();
builder.Services.AddScoped<IEventService, EventService>();
builder.Services.AddScoped<IJwtService, JwtService>();
builder.Services.AddScoped<IEventRealtimeNotifier, EventRealtimeNotifier>();
builder.Services.AddScoped<ISuggestionRepository, SuggestionRepository>();
builder.Services.AddScoped<ISuggestionService, SuggestionService>();
builder.Services.AddMemoryCache();
builder.Services.AddScoped<IStatsRepository, StatsRepository>();
builder.Services.AddScoped<IStatsService, StatsService>();

var app = builder.Build();

if (useForwardedHeaders)
    app.UseForwardedHeaders();

// Sau Cloudflare (Render): IP thật nằm ở header do proxy gắn, X-Forwarded-For thì client giả được
var clientIpHeader = app.Configuration["ForwardedHeaders:ClientIpHeader"];
if (!string.IsNullOrWhiteSpace(clientIpHeader))
    app.UseMiddleware<ClientIpMiddleware>(clientIpHeader.Trim());

// Ngay sau khi có IP thật: chặn IP trong danh sách đen và đo mọi request (kể cả request bị rate limit hay lỗi)
app.UseMiddleware<SecurityMiddleware>();

app.UseResponseCompression();
app.UseMiddleware<ExceptionHandlingMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
else
{
    app.UseHsts();
}

app.UseHttpsRedirection();

app.Use(async (context, next) =>
{
    var headers = context.Response.Headers;
    headers.XContentTypeOptions = "nosniff";
    headers.XFrameOptions = "DENY";
    headers["Referrer-Policy"] = "no-referrer";
    await next();
});

app.UseCors("AllowFrontend");
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapHub<EventHub>("/hubs/events");
app.MapHealthChecks("/health").DisableRateLimiting();
// Cho dịch vụ ping giữ máy chủ thức (cron-job.org, UptimeRobot): trả 200 ngay, không chạy check DB
app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false }).DisableRateLimiting();

app.MapGet("/", () => Results.Ok(new
{
    message = "Meetly API is running"
}));

app.Run();
return 0;

public partial class Program;
