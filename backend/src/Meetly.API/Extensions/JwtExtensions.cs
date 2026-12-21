using System.Security.Claims;
using System.Text;
using Meetly.Service.JwtService;
using Meetly.Service.Security;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;

namespace Meetly.API.Extensions;

public static class JwtExtensions
{
    public const string AdminPolicy = "AdminPolicy";
    public const string UserPolicy = "UserPolicy";
    /// <summary>Trang quản trị hệ thống; chỉ nhận token ký bằng `SiteAdmin:JwtSecret`, không nhận token của event.</summary>
    public const string SiteAdminPolicy = "SiteAdminPolicy";

    public static void AddJwtService(this IServiceCollection services, IConfiguration configuration)
    {
        JwtOptions jwtOption = new JwtOptions();
        configuration.GetSection(nameof(JwtOptions)).Bind(jwtOption);
        var key = Encoding.UTF8.GetBytes(jwtOption.SecretKey);
        // HS256 cần khoá >= 256 bit; khoá ngắn dễ bị brute force offline
        if (key.Length < 32)
            throw new InvalidOperationException("JwtOptions:SecretKey must be at least 32 bytes.");

        services.AddAuthentication(options =>
            {
                options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
                options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
            })
            .AddJwtBearer(options =>
            {
                options.Events = new JwtBearerEvents
                {
                    OnMessageReceived = context =>
                    {
                        var accessToken = context.Request.Query["access_token"];
                        if (!string.IsNullOrEmpty(accessToken) &&
                            context.HttpContext.Request.Path.StartsWithSegments("/hubs/events"))
                            context.Token = accessToken;
                        return Task.CompletedTask;
                    }
                };
                options.TokenValidationParameters = new TokenValidationParameters()
                {
                    ValidateIssuer = true,
                    ValidateAudience = true,
                    ValidateLifetime = true,
                    ValidateIssuerSigningKey = true,
                    ValidIssuer = jwtOption.Issuer,
                    ValidAudience = jwtOption.Audience,
                    IssuerSigningKey = new SymmetricSecurityKey(key),
                    NameClaimType = ClaimTypes.NameIdentifier,
                    RoleClaimType = ClaimTypes.Role,
                };
            })
            .AddJwtBearer(SiteAdminOptions.Scheme, options =>
            {
                var siteAdmin = configuration.GetSection(SiteAdminOptions.SectionName).Get<SiteAdminOptions>() ?? new SiteAdminOptions();
                options.MapInboundClaims = false;
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidateAudience = true,
                    ValidateLifetime = true,
                    ValidateIssuerSigningKey = true,
                    ValidIssuer = SiteAdminOptions.Issuer,
                    ValidAudience = SiteAdminOptions.Audience,
                    IssuerSigningKey = siteAdmin.SigningKey(),
                    ClockSkew = TimeSpan.FromMinutes(1),
                    RoleClaimType = ClaimTypes.Role,
                };
            });
        services.AddAuthorization(options =>
        {
            options.AddPolicy(AdminPolicy, policy =>
                policy.RequireClaim("Admin"));
            options.AddPolicy(UserPolicy, policy =>
                policy.RequireClaim("User"));
            options.AddPolicy(SiteAdminPolicy, policy => policy
                .AddAuthenticationSchemes(SiteAdminOptions.Scheme)
                .RequireAuthenticatedUser()
                .RequireRole(SiteAdminOptions.Role));
        });
    }
}
